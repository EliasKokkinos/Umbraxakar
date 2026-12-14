// The TV picture turned on its screen: pure geometry, no Angular.
// docs/round-table-and-treasury-plan.md §4.

/** How far the picture is turned clockwise, in degrees. */
export type Turn = 0 | 90 | 180 | 270;
export const TURNS: readonly Turn[] = [0, 90, 180, 270];

export type Orientation = 'landscape' | 'portrait';
/** A view's layout: Auto follows the screen's shape after turning. */
export type Layout = 'auto' | Orientation;
export const LAYOUTS: readonly Layout[] = ['auto', 'landscape', 'portrait'];

/** A layout drawn on a screen of the other shape keeps this proportion, with bars beside it. */
const LETTERBOX = 16 / 9;

export const isTurn = (v: number): v is Turn => TURNS.includes(v as Turn);
export const isLayout = (v: unknown): v is Layout => LAYOUTS.includes(v as Layout);

/** The screen's shape once the picture is turned: a quarter turn swaps its width and height. */
export function turnedSize(width: number, height: number, turn: Turn): { width: number; height: number } {
  return turn === 90 || turn === 270 ? { width: height, height: width } : { width, height };
}

export function shapeOf(width: number, height: number): Orientation {
  return height > width ? 'portrait' : 'landscape';
}

/** The layout a view takes: its own choice, or on Auto the turned screen's shape. */
export function resolveOrientation(layout: Layout, width: number, height: number, turn: Turn): Orientation {
  if (layout !== 'auto') return layout;
  const s = turnedSize(width, height, turn);
  return shapeOf(s.width, s.height);
}

export interface ScreenFrame {
  /** The picture's own size, before turning, in CSS pixels. */
  width: number;
  height: number;
  /** For an element fixed at the top left with `transform-origin: 0 0`. */
  transform: string;
  orientation: Orientation;
  /** True when the layout does not match the screen's shape and stands between bars. */
  letterboxed: boolean;
}

/**
 * Where the picture goes on a `width` × `height` window: turned by `turn` and laid out as
 * `orientation`. A layout of the other shape than the turned screen keeps 16:9 and is centred.
 */
export function screenFrame(width: number, height: number, turn: Turn, orientation: Orientation): ScreenFrame {
  const box = turnedSize(width, height, turn);
  let w = box.width;
  let h = box.height;
  const letterboxed = shapeOf(box.width, box.height) !== orientation && box.width !== box.height;
  if (letterboxed && orientation === 'landscape') h = Math.min(h, w / LETTERBOX);
  if (letterboxed && orientation === 'portrait') w = Math.min(w, h / LETTERBOX);
  const ox = (box.width - w) / 2;
  const oy = (box.height - h) / 2;
  // Turning about the top left sends the picture off screen; this brings it back.
  const place = { 0: [0, 0], 90: [width, 0], 180: [width, height], 270: [0, height] }[turn];
  const px = (n: number) => `${Math.round(n * 100) / 100}px`;
  const transform = `translate(${px(place[0])}, ${px(place[1])}) rotate(${turn}deg) translate(${px(ox)}, ${px(oy)})`;
  return { width: w, height: h, transform, orientation, letterboxed };
}

/**
 * Where a pointer falls on an element of the turned picture, as shares of the element's own
 * width and height (0 to 1 from its own top left). `rect` is the element's box on screen,
 * which a quarter turn has turned on its side.
 */
export function localFraction(
  rect: { left: number; top: number; width: number; height: number },
  clientX: number,
  clientY: number,
  turn: Turn,
): { x: number; y: number } {
  const w = rect.width || 1;
  const h = rect.height || 1;
  const right = rect.left + rect.width;
  const bottom = rect.top + rect.height;
  switch (turn) {
    case 90:
      return { x: (clientY - rect.top) / h, y: (right - clientX) / w };
    case 180:
      return { x: (right - clientX) / w, y: (bottom - clientY) / h };
    case 270:
      return { x: (bottom - clientY) / h, y: (clientX - rect.left) / w };
    default:
      return { x: (clientX - rect.left) / w, y: (clientY - rect.top) / h };
  }
}

/** The turn's name, for the Screen control. */
export const TURN_NAMES: Record<Turn, string> = {
  0: 'Upright',
  90: 'A quarter right',
  180: 'Upside down',
  270: 'A quarter left',
};
