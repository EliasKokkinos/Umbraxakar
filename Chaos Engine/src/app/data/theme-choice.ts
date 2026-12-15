/**
 * Which theme the DM screen opens in. Pure, no Angular, so it can be tested.
 *
 * A display preference: it lives in the DM browser's `localStorage` and nowhere else, never
 * in `GameState`, `tableView` or undo. The Engine is played in a dim room, so it opens dark
 * until the DM picks light. The TV never reads it: the table is always night.
 */

export type Theme = 'light' | 'dark';

export const THEME_KEY = 'chaos-engine.dm.theme';

/** The stored choice if there is a valid one, otherwise dark. */
export function readTheme(stored: string | null): Theme {
  return stored === 'light' ? 'light' : 'dark';
}
