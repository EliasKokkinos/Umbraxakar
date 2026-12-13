import { describe, expect, it } from 'vitest';
import { applyTheme, readTheme } from './theme';

describe('readTheme', () => {
  it("keeps the DM's choice", () => {
    expect(readTheme('light', true)).toBe('light');
    expect(readTheme('dark', false)).toBe('dark');
  });

  it('follows the system until a choice is made, and ignores junk', () => {
    expect(readTheme(null, true)).toBe('dark');
    expect(readTheme(null, false)).toBe('light');
    expect(readTheme('sepia', false)).toBe('light');
  });
});

describe('applyTheme', () => {
  it('sets the theme on the document root', () => {
    applyTheme('light', document);
    expect(document.documentElement.dataset['theme']).toBe('light');
    applyTheme('dark', document);
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });
});
