import { Injectable, signal } from '@angular/core';

/**
 * The control screen's light and dark themes.
 *
 * A display preference, so it lives in this browser's `localStorage` and nowhere else: it is
 * about the glare on the DM's laptop, not about the game. The first run follows the system
 * setting; after that the DM's choice sticks.
 *
 * `/present` never uses this. The TV is always dark — it is read across a dim room, and a pale
 * screen would flood the table with light — so it pins its own document to the dark tokens.
 */

export type Theme = 'light' | 'dark';

export const THEME_KEY = 'chaos-maps.theme';

/** The stored choice if there is a valid one, otherwise the system's preference. */
export function readTheme(stored: string | null, prefersDark: boolean): Theme {
  if (stored === 'light' || stored === 'dark') return stored;
  return prefersDark ? 'dark' : 'light';
}

/** Put a theme on a document. Both screens use this; only the control screen chooses. */
export function applyTheme(theme: Theme, doc: Document | undefined = globalThis.document): void {
  if (doc?.documentElement) doc.documentElement.dataset['theme'] = theme;
}

function storedTheme(): string | null {
  try {
    return globalThis.localStorage?.getItem(THEME_KEY) ?? null;
  } catch {
    return null; // Site data blocked: fall back to the system setting.
  }
}

function systemPrefersDark(): boolean {
  return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
}

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly theme = signal<Theme>(readTheme(storedTheme(), systemPrefersDark()));

  /** Apply the current choice. Called by the control screen when it starts. */
  start(): void {
    applyTheme(this.theme());
  }

  toggle(): void {
    const next: Theme = this.theme() === 'dark' ? 'light' : 'dark';
    this.theme.set(next);
    applyTheme(next);
    try {
      globalThis.localStorage?.setItem(THEME_KEY, next);
    } catch {
      // Not remembered, but still applied for this visit.
    }
  }
}
