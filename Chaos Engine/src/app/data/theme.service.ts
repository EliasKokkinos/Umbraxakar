import { Injectable, signal } from '@angular/core';
import { THEME_KEY, readTheme, type Theme } from './theme-choice';

/**
 * The DM screen's light and dark themes, remembered per browser.
 *
 * Only the DM screen injects this. The choice goes on `<html data-theme>`; with no attribute
 * the stylesheet is dark, which is what the TV window always shows.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly theme = signal<Theme>(readTheme(stored()));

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
