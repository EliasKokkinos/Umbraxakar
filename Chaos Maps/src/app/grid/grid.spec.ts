import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GRID,
  GridSpec,
  angleSymmetry,
  hexCircumradius,
  latticePeriod,
  mod,
  normaliseSpec,
  reduceAngle,
} from './grid';

describe('mod', () => {
  it('is always positive, unlike %', () => {
    expect(-3 % 10).toBe(-3);
    expect(mod(-3, 10)).toBe(7);
    expect(mod(13, 10)).toBe(3);
  });

  it('survives a zero or negative period instead of returning NaN', () => {
    expect(mod(5, 0)).toBe(0);
    expect(mod(5, -2)).toBe(0);
  });
});

describe('reduceAngle', () => {
  it('reports a square grid dragged "downward" as 0, not 90', () => {
    expect(reduceAngle(90, 'square')).toBe(0);
    expect(reduceAngle(180, 'square')).toBe(0);
    expect(reduceAngle(-90, 'square')).toBe(0);
  });

  it('keeps a genuine small tilt', () => {
    expect(reduceAngle(3, 'square')).toBeCloseTo(3);
    expect(reduceAngle(93, 'square')).toBeCloseTo(3);
    expect(reduceAngle(-4, 'square')).toBeCloseTo(-4);
  });

  it('uses sixth-turn symmetry for hexes', () => {
    expect(angleSymmetry('hex-pointy')).toBe(60);
    expect(reduceAngle(60, 'hex-pointy')).toBe(0);
    expect(reduceAngle(62, 'hex-flat')).toBeCloseTo(2);
  });
});

describe('latticePeriod', () => {
  it('repeats on the cell pitch for squares', () => {
    expect(latticePeriod('square', 50)).toEqual({ x: 50, y: 50 });
  });

  it('repeats only after two rows of pointy-top hexes', () => {
    // Rows alternate a half-cell shift, so the period is 3R - NOT a whole number of
    // pitches. Reducing by the pitch instead would slide the grid off the artwork.
    const p = latticePeriod('hex-pointy', 50);
    expect(p.x).toBe(50);
    expect(p.y).toBeCloseTo(3 * hexCircumradius(50));
    expect(p.y / 50).not.toBeCloseTo(Math.round(p.y / 50));
  });

  it('transposes for flat-top hexes', () => {
    const p = latticePeriod('hex-flat', 50);
    expect(p.x).toBeCloseTo(3 * hexCircumradius(50));
    expect(p.y).toBe(50);
  });
});

describe('normaliseSpec', () => {
  it('fills in defaults for a spec that is missing or empty', () => {
    expect(normaliseSpec(null)).toEqual(DEFAULT_GRID);
    expect(normaliseSpec({})).toEqual(DEFAULT_GRID);
  });

  it('clamps every numeric field into its limits', () => {
    const s = normaliseSpec({ size: 99999, opacity: 4, weight: -2, majorEvery: 100 });
    expect(s.size).toBe(1000);
    expect(s.opacity).toBe(1);
    expect(s.weight).toBe(0.5);
    expect(s.majorEvery).toBe(20);
  });

  it('rejects a bad shape and a bad colour rather than rendering nothing', () => {
    const s = normaliseSpec({ shape: 'triangle' as never, colour: 'red' });
    expect(s.shape).toBe('square');
    expect(s.colour).toBe(DEFAULT_GRID.colour);
    expect(normaliseSpec({ colour: '#AABBCC' }).colour).toBe('#AABBCC');
  });

  it('survives NaN without producing a NaN grid', () => {
    const s = normaliseSpec({ size: NaN, offsetX: NaN, angle: NaN, opacity: NaN });
    expect(Number.isFinite(s.size)).toBe(true);
    expect(Number.isFinite(s.offsetX)).toBe(true);
    expect(Number.isFinite(s.angle)).toBe(true);
    expect(Number.isFinite(s.opacity)).toBe(true);
  });

  it('reduces an offset into one lattice period without moving the grid', () => {
    const s = normaliseSpec({ size: 50, offsetX: 123, offsetY: -7 });
    expect(s.offsetX).toBeCloseTo(23);
    expect(s.offsetY).toBeCloseTo(43);
  });

  it('reduces a hex offset by the hex period, not the pitch', () => {
    const period = latticePeriod('hex-pointy', 50);
    const s = normaliseSpec({ shape: 'hex-pointy', size: 50, offsetY: period.y + 5 });
    expect(s.offsetY).toBeCloseTo(5);
  });

  it('is idempotent, so storing and reloading a preset never drifts', () => {
    const once = normaliseSpec({ shape: 'hex-flat', size: 37.5, angle: 61, offsetX: 400, opacity: 0.3 });
    const twice = normaliseSpec(once as GridSpec);
    expect(twice).toEqual(once);
  });
});
