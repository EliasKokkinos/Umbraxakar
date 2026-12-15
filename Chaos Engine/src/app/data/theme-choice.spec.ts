import { describe, expect, it } from 'vitest';
import { readTheme } from './theme-choice';

describe('readTheme', () => {
  it('opens dark until the DM picks light', () => {
    expect(readTheme(null)).toBe('dark');
    expect(readTheme('light')).toBe('light');
    expect(readTheme('dark')).toBe('dark');
  });

  it('ignores anything else in the slot', () => {
    expect(readTheme('sepia')).toBe('dark');
    expect(readTheme('')).toBe('dark');
  });
});
