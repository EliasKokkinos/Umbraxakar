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
 * kind of media, and deliberately not the name, the path or the size. `presentMap` is the
 * only way a map reaches the TV, and `sync.spec.ts` asserts it stays that way.
 */

import { GridSpec, normaliseSpec } from '../grid/grid';
import { MapKind, MapMeta } from './map-source';

export const SYNC_CHANNEL = 'chaos-maps';

/** Everything the TV is told about a map. No name, no path, no size. */
export interface PresentMap {
  kind: MapKind;
  file: File;
}

export type ControlMessage =
  | { type: 'show'; map: PresentMap | null }
  | { type: 'grid'; spec: GridSpec }
  | { type: 'blackout'; on: boolean };

export type PresentMessage = { type: 'hello' };

/**
 * Reduce a map to what the TV may see.
 *
 * Anything new that the presentation screen needs goes through here, and gets a line in
 * the leak test.
 */
export function presentMap(meta: MapMeta, file: File): PresentMap {
  return { kind: meta.kind, file };
}

/** A spec arriving from another window is untrusted input like any other. */
export function readGrid(spec: unknown): GridSpec {
  return normaliseSpec((spec ?? {}) as Partial<GridSpec>);
}

function channel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  try {
    return new BroadcastChannel(SYNC_CHANNEL);
  } catch {
    return null;
  }
}

/** The control window's end: publishes, and answers a TV window that has just opened. */
export class ControlSync {
  private readonly bus = channel();

  constructor(private readonly onHello: () => void) {
    if (!this.bus) return;
    this.bus.onmessage = (event: MessageEvent<PresentMessage>) => {
      if (event.data?.type === 'hello') this.onHello();
    };
  }

  post(message: ControlMessage): void {
    this.bus?.postMessage(message);
  }

  close(): void {
    this.bus?.close();
  }
}

/** The TV's end: announces itself, then listens. It never posts anything else. */
export class PresentSync {
  private readonly bus = channel();

  constructor(private readonly onMessage: (message: ControlMessage) => void) {
    if (!this.bus) return;
    this.bus.onmessage = (event: MessageEvent<ControlMessage>) => {
      const data = event.data;
      // A `hello` is another TV window announcing itself; it is not ours to act on.
      if (data && data.type !== undefined && (data as unknown as PresentMessage).type !== 'hello') {
        this.onMessage(data);
      }
    };
    this.bus.postMessage({ type: 'hello' } satisfies PresentMessage);
  }

  close(): void {
    this.bus?.close();
  }
}
