/**
 * The view: how a map sits on a screen. Quarter turns and framing.
 *
 * Nothing here may import Angular. Like the rest of `grid/`, it is pure functions over plain
 * data, so the TV and the laptop compute exactly the same placement from the same inputs.
 *
 * Two rules carry the whole design:
 *
 * - **A turn moves the art and the grid together.** It is applied to the one element that
 *   holds both the media and the SVG, so it never touches a `GridSpec`. Grid lengths stay in
 *   source pixels, and a preset aligned upright is still aligned turned.
 * - **A frame is held in source pixels, not screen pixels.** The centre is a point on the map
 *   and the zoom is relative to "the whole map fits". That is what lets the same frame mean
 *   the same thing on a 224px monitor, the laptop's preview and a 4K TV, and survive a turn.
 *
 * This is separate from `GridSpec.angle`, which is the grid's small skew against the art.
 */

import { Vec } from './grid-geometry';

export type Turn = 0 | 90 | 180 | 270;

export const TURNS: readonly Turn[] = [0, 90, 180, 270];

export interface Size {
  width: number;
  height: number;
}

/** Any value to a quarter turn. Untrusted input lands on the nearest one, or upright. */
export function normaliseTurn(value: unknown): Turn {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  const quarters = Math.round(value / 90);
  return ((((quarters % 4) + 4) % 4) * 90) as Turn;
}

/** Turn by a number of quarters: +1 is a quarter clockwise, -1 a quarter anticlockwise. */
export function turnBy(turn: Turn, quarters: number): Turn {
  return normaliseTurn(turn + quarters * 90);
}

/** A quarter or three-quarter turn, which swaps the map's width and height on screen. */
export function isSideways(turn: Turn): boolean {
  return turn === 90 || turn === 270;
}

/** The map's size as it appears on screen once turned. */
export function turnedSize(natural: Size, turn: Turn): Size {
  return isSideways(turn) ? { width: natural.height, height: natural.width } : { ...natural };
}

function usable(s: Size): boolean {
  return s.width > 0 && s.height > 0 && Number.isFinite(s.width) && Number.isFinite(s.height);
}

/** Screen pixels per source pixel when the whole map fits the box. 0 until both are known. */
export function fitScale(natural: Size, box: Size, turn: Turn): number {
  if (!usable(natural) || !usable(box)) return 0;
  const t = turnedSize(natural, turn);
  return Math.min(box.width / t.width, box.height / t.height);
}

/** Screen pixels per source pixel when the map covers the whole box. */
export function fillScale(natural: Size, box: Size, turn: Turn): number {
  if (!usable(natural) || !usable(box)) return 0;
  const t = turnedSize(natural, turn);
  return Math.max(box.width / t.width, box.height / t.height);
}

/** How much of the box the map covers at whole-map fit, 0..1. */
export function coverage(natural: Size, box: Size, turn: Turn): number {
  const s = fitScale(natural, box, turn);
  if (s <= 0) return 0;
  const t = turnedSize(natural, turn);
  return (t.width * s * t.height * s) / (box.width * box.height);
}

/**
 * A quarter turn worth suggesting, or null.
 *
 * A tall map on a wide TV fills about a third of the screen upright and nine tenths turned.
 * The suggestion is a hint the DM confirms, never applied on its own, in the same spirit as
 * the filename hints.
 */
export function suggestTurn(natural: Size, box: Size, turn: Turn): Turn | null {
  const now = coverage(natural, box, turn);
  const next = turnBy(turn, 1);
  const then = coverage(natural, box, next);
  return now > 0 && then >= now * 1.25 ? next : null;
}

// ---- framing ------------------------------------------------------------------------------

export type ViewFrame =
  | { mode: 'whole' }
  | { mode: 'fill' }
  | { mode: 'custom'; cx: number; cy: number; zoom: number };

export type FrameMode = ViewFrame['mode'];

export const WHOLE_MAP: ViewFrame = { mode: 'whole' };
export const FILL_SCREEN: ViewFrame = { mode: 'fill' };

/** Zoom is relative to the whole map fitting: 1 is the whole map, 8 is a close inspection. */
export const FRAME_LIMITS = { zoom: { min: 1, max: 8 } } as const;

/** A frame with its centre and zoom worked out for a particular box. */
export interface ResolvedFrame {
  /** Centre of the view, in source pixels. */
  cx: number;
  cy: number;
  /** Relative to whole-map fit. */
  zoom: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Keep the centre on the map and the zoom inside its limits. */
export function clampFrame(frame: ResolvedFrame, natural: Size): ResolvedFrame {
  const zoom = clamp(
    Number.isFinite(frame.zoom) ? frame.zoom : 1,
    FRAME_LIMITS.zoom.min,
    FRAME_LIMITS.zoom.max,
  );
  const cx = Number.isFinite(frame.cx) ? frame.cx : natural.width / 2;
  const cy = Number.isFinite(frame.cy) ? frame.cy : natural.height / 2;
  if (!usable(natural)) return { cx, cy, zoom };
  return { cx: clamp(cx, 0, natural.width), cy: clamp(cy, 0, natural.height), zoom };
}

/**
 * Work out where a frame looks for this box.
 *
 * "Fill" is resolved by each screen against its own box rather than sent as a number, so it
 * still fills a TV whose shape differs from the preview's.
 */
export function resolveFrame(frame: ViewFrame, natural: Size, box: Size, turn: Turn): ResolvedFrame {
  const centre = { cx: natural.width / 2, cy: natural.height / 2 };
  switch (frame.mode) {
    case 'whole':
      return { ...centre, zoom: 1 };
    case 'fill': {
      const fit = fitScale(natural, box, turn);
      const zoom = fit > 0 ? fillScale(natural, box, turn) / fit : 1;
      return clampFrame({ ...centre, zoom }, natural);
    }
    case 'custom':
      return clampFrame(frame, natural);
  }
}

/** A frame held as its own centre and zoom, as the DM leaves it after dragging. */
export function customFrame(frame: ResolvedFrame): ViewFrame {
  return { mode: 'custom', cx: frame.cx, cy: frame.cy, zoom: frame.zoom };
}

/** A frame arriving from another window or from storage is untrusted. */
export function normaliseFrame(value: unknown): ViewFrame {
  if (!value || typeof value !== 'object') return WHOLE_MAP;
  const v = value as Partial<{ mode: unknown; cx: unknown; cy: unknown; zoom: unknown }>;
  if (v.mode === 'fill') return FILL_SCREEN;
  if (v.mode !== 'custom') return WHOLE_MAP;
  const { cx, cy, zoom } = v;
  if (typeof cx !== 'number' || typeof cy !== 'number' || typeof zoom !== 'number') {
    return WHOLE_MAP;
  }
  if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(zoom)) return WHOLE_MAP;
  return {
    mode: 'custom',
    cx,
    cy,
    zoom: clamp(zoom, FRAME_LIMITS.zoom.min, FRAME_LIMITS.zoom.max),
  };
}

export function sameFrame(a: ViewFrame, b: ViewFrame): boolean {
  if (a.mode !== b.mode) return false;
  if (a.mode === 'custom' && b.mode === 'custom') {
    return a.cx === b.cx && a.cy === b.cy && a.zoom === b.zoom;
  }
  return true;
}

/** Rotate a screen vector by a quarter turn, exactly. Clockwise on screen, y pointing down. */
export function turnVector(p: Vec, turn: Turn): Vec {
  switch (turn) {
    case 90:
      return { x: -p.y, y: p.x };
    case 180:
      return { x: -p.x, y: -p.y };
    case 270:
      return { x: p.y, y: -p.x };
    default:
      return { x: p.x, y: p.y };
  }
}

/** The turn that undoes this one. */
export function inverseTurn(turn: Turn): Turn {
  return normaliseTurn(-turn);
}

/**
 * Where the map element goes for a frame.
 *
 * The element is the map at whole-map size (unturned), centred in the box. It is moved by
 * `pan`, then turned, then scaled by `zoom`, which puts source point (cx, cy) at the centre
 * of the box: pan = -Rot(turn) * zoom * fit * (centre - mapCentre).
 */
export function framePlacement(
  frame: ResolvedFrame,
  natural: Size,
  fit: number,
  turn: Turn,
): { pan: Vec; zoom: number } {
  const s = fit * frame.zoom;
  const v = { x: (frame.cx - natural.width / 2) * s, y: (frame.cy - natural.height / 2) * s };
  const r = turnVector(v, turn);
  return { pan: { x: r.x === 0 ? 0 : -r.x, y: r.y === 0 ? 0 : -r.y }, zoom: frame.zoom };
}

/**
 * Drag the view by a screen distance. The map follows the pointer, whatever the turn.
 *
 * The screen delta is turned back into the map's own frame and divided by the scale, so a
 * drag to the right on a quarter-turned map moves the view along the map's height.
 */
export function panFrame(
  frame: ResolvedFrame,
  delta: Vec,
  fit: number,
  turn: Turn,
  natural: Size,
): ResolvedFrame {
  const s = fit * frame.zoom;
  if (s <= 0) return frame;
  const local = turnVector(delta, inverseTurn(turn));
  return clampFrame({ cx: frame.cx - local.x / s, cy: frame.cy - local.y / s, zoom: frame.zoom }, natural);
}

/** Zoom about the centre of the view. */
export function zoomFrame(frame: ResolvedFrame, factor: number, natural: Size): ResolvedFrame {
  return clampFrame({ ...frame, zoom: frame.zoom * factor }, natural);
}

/** A short description for the control screen. */
export function describeFrame(frame: ViewFrame): string {
  switch (frame.mode) {
    case 'whole':
      return 'whole map';
    case 'fill':
      return 'filling the screen';
    case 'custom':
      return `framed, ${frame.zoom.toFixed(1)}×`;
  }
}
