/**
 * Which theme the Codex opens in. Pure, no Angular, so it can be tested.
 *
 * A display preference: it lives in this browser's `localStorage` and nowhere else, never in
 * the payload. The first visit follows the system setting; after the toggle is used, the
 * choice sticks for that browser.
 */

export type Theme = 'light' | 'dark';

export const THEME_KEY = 'codex.theme';

/** The stored choice if there is a valid one, otherwise the system's preference. */
export function readTheme(stored: string | null, prefersDark: boolean): Theme {
  if (stored === 'light' || stored === 'dark') return stored;
  return prefersDark ? 'dark' : 'light';
}
