import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID } from '../grid/grid';
import { readPreset, writePreset } from './presets';

describe('readPreset', () => {
  it('reads a version 1 preset, which was a bare grid, as upright', () => {
    expect(readPreset({ ...DEFAULT_GRID, size: 40 })).toEqual({
      grid: { ...DEFAULT_GRID, size: 40 },
      turn: 0,
    });
  });

  it('reads a version 2 preset with its turn', () => {
    const stored = writePreset({ grid: { ...DEFAULT_GRID, size: 70 }, turn: 90 });
    expect(stored.v).toBe(2);
    expect(readPreset(stored)).toEqual({ grid: { ...DEFAULT_GRID, size: 70 }, turn: 90 });
  });

  it('normalises whatever storage hands back', () => {
    const read = readPreset({ v: 2, grid: { size: 'huge', shape: 'circle' }, turn: 30 });
    expect(read?.grid.shape).toBe('square');
    expect(Number.isFinite(read?.grid.size)).toBe(true);
    expect(read?.turn).toBe(0);
    expect(readPreset({ v: 2, grid: null, turn: 270 })).toEqual({ grid: DEFAULT_GRID, turn: 270 });
  });

  it('finds nothing where nothing was stored', () => {
    expect(readPreset(null)).toBeNull();
    expect(readPreset('a grid')).toBeNull();
  });
});
