import { describe, expect, it } from 'vitest';
import { readTheme } from './theme-choice';

describe('readTheme', () => {
  it('follows the system until a choice is stored', () => {
    expect(readTheme(null, true)).toBe('dark');
    expect(readTheme(null, false)).toBe('light');
  });

  it('keeps a stored choice over the system', () => {
    expect(readTheme('light', true)).toBe('light');
    expect(readTheme('dark', false)).toBe('dark');
  });

  it('ignores anything else in the slot', () => {
    expect(readTheme('sepia', false)).toBe('light');
    expect(readTheme('', true)).toBe('dark');
  });
});
