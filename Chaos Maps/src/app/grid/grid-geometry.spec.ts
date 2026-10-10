import { describe, expect, it } from 'vitest';
import { GridSpec, hexCircumradius, normaliseSpec } from './grid';
import {
  gridExtent,
  hexPath,
  latticeToSource,
  sourceToLattice,
  squarePatternTile,
} from './grid-geometry';

const spec = (over: Partial<GridSpec> = {}): GridSpec => normaliseSpec(over);

describe('squarePatternTile', () => {
  it('draws two edges per cell, so shared lines are never painted twice', () => {
    const tile = squarePatternTile(50);
    expect(tile).toEqual({ width: 50, height: 50, d: 'M0 0H50M0 0V50' });
  });
});

describe('lattice <-> source round trip', () => {
  it('returns the same point for an unrotated grid', () => {
    const s = spec({ size: 50, offsetX: 10, offsetY: 20 });
    const p = { x: 123, y: 456 };
    const back = latticeToSource(s, sourceToLattice(s, p));
    expect(back.x).toBeCloseTo(p.x);
    expect(back.y).toBeCloseTo(p.y);
  });

  it('returns the same point for a rotated grid', () => {
    const s = spec({ size: 40, offsetX: 7, offsetY: 3, angle: 12.5 });
    const p = { x: -80, y: 640 };
    const back = latticeToSource(s, sourceToLattice(s, p));
    expect(back.x).toBeCloseTo(p.x);
    expect(back.y).toBeCloseTo(p.y);
  });
});

describe('hexPath', () => {
  it('is empty for a map with no area', () => {
    expect(hexPath(spec({ shape: 'hex-pointy' }), 0, 100)).toBe('');
    expect(hexPath(spec({ shape: 'hex-pointy' }), 100, 0)).toBe('');
  });

  it('emits three edges per hex as one subpath', () => {
    const d = hexPath(spec({ shape: 'hex-pointy', size: 50 }), 200, 200);
    const subpaths = d.split('M').filter(Boolean);
    expect(subpaths.length).toBeGreaterThan(0);
    // Each subpath is a 4-vertex polyline: the move plus three line segments.
    for (const sub of subpaths) {
      expect(sub.split('L').length - 1).toBe(3);
    }
  });

  it('covers the map in both orientations', () => {
    const pointy = hexPath(spec({ shape: 'hex-pointy', size: 50 }), 1000, 800);
    const flat = hexPath(spec({ shape: 'hex-flat', size: 50 }), 1000, 800);
    expect(pointy.length).toBeGreaterThan(100);
    expect(flat.length).toBeGreaterThan(100);
    expect(pointy).not.toBe(flat);
  });

  it('grows the generated area when the grid is rotated, so no corner is left bare', () => {
    const straight = hexPath(spec({ shape: 'hex-pointy', size: 50 }), 1000, 800);
    const tilted = hexPath(spec({ shape: 'hex-pointy', size: 50, angle: 20 }), 1000, 800);
    expect(tilted.length).toBeGreaterThan(straight.length);
  });

  it('produces no NaN in the path, which would silently blank the overlay', () => {
    const d = hexPath(spec({ shape: 'hex-flat', size: 23.7, angle: -11.3, offsetX: 5 }), 777, 333);
    expect(d).not.toContain('NaN');
  });
});

describe('gridExtent', () => {
  it('counts square cells across the map', () => {
    expect(gridExtent(spec({ size: 50 }), 2000, 1100)).toEqual({ cols: 40, rows: 22 });
  });

  it('counts pointy-top hex rows on the 1.5R row step, not the pitch', () => {
    const size = 50;
    const rowStep = 1.5 * hexCircumradius(size);
    const e = gridExtent(spec({ shape: 'hex-pointy', size }), 1000, 1000);
    expect(e.cols).toBe(20);
    expect(e.rows).toBe(Math.round(1000 / rowStep));
  });

  it('transposes the step for flat-top hexes', () => {
    const e = gridExtent(spec({ shape: 'hex-flat', size: 50 }), 1000, 1000);
    expect(e.rows).toBe(20);
    expect(e.cols).toBe(Math.round(1000 / (1.5 * hexCircumradius(50))));
  });
});
