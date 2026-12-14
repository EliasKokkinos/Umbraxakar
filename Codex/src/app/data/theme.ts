import { Injectable, signal } from '@angular/core';
import { THEME_KEY, readTheme, type Theme } from './theme-choice';

/**
 * The light and dark themes, remembered per browser.
 *
 * Until the app boots, `styles.scss` follows `prefers-color-scheme`, so a first visit never
 * flashes the wrong theme. Once a choice is stored it is put on `<html data-theme>`, which
 * the stylesheet prefers over the system setting.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly theme = signal<Theme>(readTheme(stored(), prefersDark()));

  constructor() {
    apply(this.theme());
  }

  toggle(): void {
    const next: Theme = this.theme() === 'dark' ? 'light' : 'dark';
    this.theme.set(next);
    apply(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Site data blocked: the choice lasts until the page is closed.
    }
  }
}

function apply(theme: Theme): void {
  document.documentElement.dataset['theme'] = theme;
}

function stored(): string | null {
  try {
    return globalThis.localStorage?.getItem(THEME_KEY) ?? null;
  } catch {
    return null;
  }
}

function prefersDark(): boolean {
  return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
}
