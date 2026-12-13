/**
 * What is prepared, what is on the TV, and how the two differ.
 *
 * Pure: no Angular, no DOM. The control screen holds two scenes — the one the DM is working
 * on out of sight, and the one the table is looking at — and nothing reaches the TV until the
 * DM sends. These functions decide what "the same" means and how the hold keys behave, so the
 * rules can be tested without a browser.
 */

import { GridSpec } from '../grid/grid';
import { Turn, ViewFrame, sameFrame } from '../grid/view';

/** Above whatever map is on the TV: nothing, the hold card, or true black. */
export type HoldMode = 'off' | 'hold' | 'black';

export const HOLD_MODES: readonly HoldMode[] = ['off', 'hold', 'black'];

/** How a new map arrives on the TV. Reduced motion turns a fade into a cut on the TV itself. */
export type Transition = 'fade' | 'cut';

/** A scene reduced to what can be compared. `mapId` is the opened source, never its name. */
export interface SceneSpec {
  mapId: number | null;
  grid: GridSpec;
  turn: Turn;
  frame: ViewFrame;
}

export type SceneChange = 'map' | 'grid' | 'turn' | 'frame';

export function sameGrid(a: GridSpec, b: GridSpec): boolean {
  return (Object.keys(a) as (keyof GridSpec)[]).every((key) => a[key] === b[key]);
}

/**
 * What sending would change on the TV.
 *
 * A different map is one change, not four: everything else comes with it. An empty list
 * means the prepared scene is already what the table sees.
 */
export function sceneChanges(prepared: SceneSpec, onAir: SceneSpec | null): SceneChange[] {
  if (!onAir) return prepared.mapId === null ? [] : ['map'];
  if (prepared.mapId !== onAir.mapId) return ['map'];
  const out: SceneChange[] = [];
  if (!sameGrid(prepared.grid, onAir.grid)) out.push('grid');
  if (prepared.turn !== onAir.turn) out.push('turn');
  if (!sameFrame(prepared.frame, onAir.frame)) out.push('frame');
  return out;
}

const CHANGE_WORDS: Record<SceneChange, string> = {
  map: 'map',
  grid: 'grid',
  turn: 'turn',
  frame: 'framing',
};

/** One line for the send bar. */
export function describeChanges(changes: readonly SceneChange[], anythingPrepared: boolean): string {
  if (!anythingPrepared) return 'Nothing is prepared.';
  if (changes.length === 0) return 'The TV already shows this.';
  if (changes.includes('map')) return 'A different map is prepared and not yet sent.';
  return `Not sent yet: ${changes.map((c) => CHANGE_WORDS[c]).join(', ')}.`;
}

/**
 * Pressing H or B.
 *
 * The same key again lifts it; the other key switches straight across, so blackout to hold
 * is one press rather than two.
 */
export function pressHold(current: HoldMode, pressed: Exclude<HoldMode, 'off'>): HoldMode {
  return current === pressed ? 'off' : pressed;
}

/** A hold mode arriving from another window. Anything unreadable holds rather than shows. */
export function readHold(value: unknown): HoldMode {
  return HOLD_MODES.includes(value as HoldMode) ? (value as HoldMode) : 'hold';
}

export function readTransition(value: unknown): Transition {
  return value === 'cut' ? 'cut' : 'fade';
}
