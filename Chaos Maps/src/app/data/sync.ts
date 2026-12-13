/**
 * Keeping the TV in step with the laptop.
 *
 * The same shape as the Chaos Engine's table sync, and a boundary for the same reason:
 * `/control` is the only writer and `/present` renders what it is handed. The TV never
 * reads a directory, never opens a dialog and never has state of its own to lose.
 *
 * The boundary here is narrower than it first looks. A map's *filename* is a spoiler —
 * `CULTIST_LAIR_NIGHT_50grid.m4v` tells the table what is behind the door before the
 * scene starts, and the TV has no use for it. So the handoff carries the bytes and the
 * kind of media, and deliberately not the name, the path or the size. Even the bytes go
 * as a bare `Blob` cut from the `File`, because a `File` carries its own `name` with it.
 * `presentMap` is the only way a map reaches the TV, and `sync.spec.ts` asserts it stays
 * that way.
 *
 * Nothing reaches the TV until the DM sends: the control screen posts a whole `scene` on
 * Send, never a stream of edits.
 *
 * Over the scene the DM can lay an **overlay**: a handout, or a portrait of someone the
 * party has just met. An overlay carries its image as a nameless `Blob` too, and a name or
 * an epithet only when the DM chose to show it for that send. `presentHandout` and
 * `presentPortrait` are the only ways one is built.
 *
 * The TV talks back only about itself: that it is there, how big it is, and that it is
 * going. It never asks for anything.
 */

import { GridSpec, normaliseSpec } from '../grid/grid';
import { Size, Turn, ViewFrame, normaliseFrame, normaliseTurn } from '../grid/view';
import { MapKind, MapMeta } from './map-source';
import { HoldMode, Transition, readTransition } from './scene';

export const SYNC_CHANNEL = 'chaos-maps';

/** Everything the TV is told about a map. No name, no path, no size. */
export interface PresentMap {
  /** The opening this came from, so the TV keeps a map it already has. Meaningless otherwise. */
  id: number;
  kind: MapKind;
  /** The map's bytes as a nameless `Blob` over the same data. Never the `File` itself. */
  bytes: Blob;
}

/** A scene as the TV receives it. */
export interface PresentScene {
  map: PresentMap | null;
  grid: GridSpec;
  turn: Turn;
  frame: ViewFrame;
  transition: Transition;
}

export type PortraitLayout = 'full' | 'beside';

/** A handout as the TV receives it: the image, turned and fitted. No title. */
export interface PresentHandout {
  kind: 'handout';
  image: Blob;
  turn: Turn;
  frame: ViewFrame;
}

/** A portrait as the TV receives it. `name` and `line` are null unless the DM chose to show them. */
export interface PresentPortrait {
  kind: 'portrait';
  image: Blob;
  layout: PortraitLayout;
  name: string | null;
  line: string | null;
}

export type PresentOverlay = PresentHandout | PresentPortrait;

export type ControlMessage =
  | { type: 'scene'; scene: PresentScene }
  /** `line` is the DM's hold-screen line for the session, shown under the campaign mark. */
  | { type: 'hold'; mode: HoldMode; line: string }
  /** An overlay over the scene, or null to clear it. */
  | { type: 'overlay'; overlay: PresentOverlay | null }
  /** Sent when a control window starts, so a TV that is already open announces itself. */
  | { type: 'ping' };

export type PresentMessage =
  | { type: 'hello'; size: Size }
  | { type: 'alive'; size: Size }
  | { type: 'bye' };

/** How often the TV says it is still there, and how long the laptop waits before doubting it. */
export const ALIVE_EVERY_MS = 4000;
export const ALIVE_TIMEOUT_MS = 10000;

/**
 * Reduce a map to what the TV may see.
 *
 * `slice` makes a `Blob` over the same bytes — no copy, even for a 200 MB video — that has
 * no `name`. Anything new that the presentation screen needs goes through here, and gets a
 * line in the leak test.
 */
export function presentMap(meta: MapMeta, file: File, id: number): PresentMap {
  return { id, kind: meta.kind, bytes: file.slice(0, file.size, file.type) };
}

/** The only way a scene is put together for the TV. */
export function presentScene(
  source: { id: number; meta: MapMeta; file: File } | null,
  view: { grid: GridSpec; turn: Turn; frame: ViewFrame },
  transition: Transition,
): PresentScene {
  return {
    map: source ? presentMap(source.meta, source.file, source.id) : null,
    grid: normaliseSpec(view.grid),
    turn: view.turn,
    frame: view.frame,
    transition,
  };
}

/** A nameless `Blob` over the same bytes as an image `File` or `Blob`. */
function nameless(image: Blob): Blob {
  return image.slice(0, image.size, image.type);
}

/** The only way a handout is put together for the TV. Its title stays on the laptop. */
export function presentHandout(image: Blob, view: { turn: Turn; fit: 'whole' | 'fill' }): PresentHandout {
  return {
    kind: 'handout',
    image: nameless(image),
    turn: normaliseTurn(view.turn),
    frame: view.fit === 'fill' ? { mode: 'fill' } : { mode: 'whole' },
  };
}

/**
 * The only way a portrait is put together for the TV.
 *
 * `shown` is the DM's choice for this one send, and it defaults to nothing: a name on the
 * TV is a reveal, so it has to be asked for every time. The wording is whatever the DM
 * typed, never pulled from the cast record behind their back.
 */
export function presentPortrait(
  image: Blob,
  layout: PortraitLayout,
  shown: { name?: string; line?: string } | null = null,
): PresentPortrait {
  const clean = (text: string | undefined, max: number) => {
    const t = (text ?? '').trim().slice(0, max);
    return t ? t : null;
  };
  return {
    kind: 'portrait',
    image: nameless(image),
    layout: layout === 'beside' ? 'beside' : 'full',
    name: clean(shown?.name, 120),
    line: clean(shown?.line, 160),
  };
}

/** An overlay arriving from another window, made safe. Null clears or rejects. */
export function readOverlay(value: unknown): PresentOverlay | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (!(v['image'] instanceof Blob) || !v['image'].type.startsWith('image/')) return null;
  if (v['kind'] === 'handout') {
    return { kind: 'handout', image: v['image'], turn: normaliseTurn(v['turn']), frame: normaliseFrame(v['frame']) };
  }
  if (v['kind'] === 'portrait') {
    const str = (x: unknown, max: number) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, max) : null);
    return {
      kind: 'portrait',
      image: v['image'],
      layout: v['layout'] === 'beside' ? 'beside' : 'full',
      name: str(v['name'], 120),
      line: str(v['line'], 160),
    };
  }
  return null;
}

/** The hold-screen line, clamped. */
export function readHoldLine(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 140) : '';
}

/** A spec arriving from another window is untrusted input like any other. */
export function readGrid(spec: unknown): GridSpec {
  return normaliseSpec((spec ?? {}) as Partial<GridSpec>);
}

const KINDS: readonly MapKind[] = ['image', 'video'];

function readMap(value: unknown): PresentMap | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<{ id: unknown; kind: unknown; bytes: unknown }>;
  if (typeof v.id !== 'number' || !Number.isFinite(v.id)) return null;
  if (!KINDS.includes(v.kind as MapKind)) return null;
  if (!(v.bytes instanceof Blob)) return null;
  return { id: v.id, kind: v.kind as MapKind, bytes: v.bytes };
}

/** A scene arriving from another window, made safe to render. Null if it is not one. */
export function readScene(value: unknown): PresentScene | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<Record<keyof PresentScene, unknown>>;
  return {
    map: readMap(v.map),
    grid: readGrid(v.grid),
    turn: normaliseTurn(v.turn),
    frame: normaliseFrame(v.frame),
    transition: readTransition(v.transition),
  };
}

const MAX_SCREEN = 16384;

/** A TV's reported size, or null if it is not a plausible screen. */
export function readTvSize(value: unknown): Size | null {
  if (!value || typeof value !== 'object') return null;
  const { width, height } = value as Partial<Record<keyof Size, unknown>>;
  const ok = (n: unknown): n is number =>
    typeof n === 'number' && Number.isFinite(n) && n >= 1 && n <= MAX_SCREEN;
  return ok(width) && ok(height) ? { width: Math.round(width), height: Math.round(height) } : null;
}

const PRESENT_TYPES = new Set(['hello', 'alive', 'bye']);
const CONTROL_TYPES = new Set(['scene', 'hold', 'overlay', 'ping']);

function channel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  try {
    return new BroadcastChannel(SYNC_CHANNEL);
  } catch {
    return null;
  }
}

/** The control window's end: publishes, and hears the TV announce itself. */
export class ControlSync {
  private readonly bus = channel();

  constructor(private readonly onPresent: (message: PresentMessage) => void) {
    if (!this.bus) return;
    this.bus.onmessage = (event: MessageEvent<unknown>) => {
      const data = event.data as { type?: unknown } | null;
      // Another control window's messages are not ours to act on.
      if (data && PRESENT_TYPES.has(data.type as string)) this.onPresent(data as PresentMessage);
    };
    this.post({ type: 'ping' });
  }

  post(message: ControlMessage): void {
    this.bus?.postMessage(message);
  }

  close(): void {
    this.bus?.close();
  }
}

/** The TV's end: listens, and says only that it is there and how big it is. */
export class PresentSync {
  private readonly bus = channel();

  constructor(private readonly onMessage: (message: ControlMessage) => void) {
    if (!this.bus) return;
    this.bus.onmessage = (event: MessageEvent<unknown>) => {
      const data = event.data as { type?: unknown } | null;
      // Another TV window's announcements are not ours to act on.
      if (data && CONTROL_TYPES.has(data.type as string)) this.onMessage(data as ControlMessage);
    };
  }

  hello(size: Size): void {
    this.bus?.postMessage({ type: 'hello', size } satisfies PresentMessage);
  }

  alive(size: Size): void {
    this.bus?.postMessage({ type: 'alive', size } satisfies PresentMessage);
  }

  bye(): void {
    this.bus?.postMessage({ type: 'bye' } satisfies PresentMessage);
  }

  close(): void {
    this.bus?.close();
  }
}
