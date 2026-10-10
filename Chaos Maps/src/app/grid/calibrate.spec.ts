import { describe, expect, it } from 'vitest';
import { MIN_DRAG_PX, cellsAcross, solveCalibration } from './calibrate';
import { latticeToSource, sourceToLattice } from './grid-geometry';
import { normaliseSpec } from './grid';

describe('solveCalibration', () => {
  it('derives the pitch from a horizontal drag across a known cell count', () => {
    const c = solveCalibration({ from: { x: 100, y: 100 }, to: { x: 600, y: 100 }, cells: 10 }, 'square');
    expect(c).not.toBeNull();
    expect(c!.size).toBeCloseTo(50);
    expect(c!.angle).toBeCloseTo(0);
  });

  it('reads a tilted drag as a tilted grid', () => {
    const c = solveCalibration({ from: { x: 0, y: 0 }, to: { x: 100, y: 100 }, cells: 2 }, 'square');
    // A square grid at +45 and at -45 is the same grid, and the symmetry window is
    // half-open, so an exact 45 degree drag comes back as the -45 representative.
    expect(Math.abs(c!.angle)).toBeCloseTo(45);
    expect(c!.size).toBeCloseTo(Math.hypot(100, 100) / 2);
  });

  it('reads a gently tilted drag at face value', () => {
    const c = solveCalibration({ from: { x: 0, y: 0 }, to: { x: 500, y: 40 }, cells: 10 }, 'square');
    expect(c!.angle).toBeCloseTo((Math.atan2(40, 500) * 180) / Math.PI);
  });

  it('reports a downward drag as 0 degrees, since the grid is identical', () => {
    const c = solveCalibration({ from: { x: 50, y: 0 }, to: { x: 50, y: 500 }, cells: 10 }, 'square');
    expect(c!.angle).toBeCloseTo(0);
    expect(c!.size).toBeCloseTo(50);
  });

  it('puts a grid line exactly through the point the drag started from', () => {
    const drag = { from: { x: 137, y: 291 }, to: { x: 637, y: 291 }, cells: 10 };
    const c = solveCalibration(drag, 'square')!;
    const s = normaliseSpec({ shape: 'square', ...c });
    // In the lattice frame the start point must sit on a whole number of cells.
    const l = sourceToLattice(s, drag.from);
    expect(l.x / s.size).toBeCloseTo(Math.round(l.x / s.size));
    expect(l.y / s.size).toBeCloseTo(Math.round(l.y / s.size));
  });

  it('holds that property for a tilted drag too', () => {
    const drag = { from: { x: 212, y: 97 }, to: { x: 612, y: 197 }, cells: 8 };
    const c = solveCalibration(drag, 'square')!;
    const s = normaliseSpec({ shape: 'square', ...c });
    const l = sourceToLattice(s, drag.from);
    expect(l.x / s.size).toBeCloseTo(Math.round(l.x / s.size));
    expect(l.y / s.size).toBeCloseTo(Math.round(l.y / s.size));
    // And the solved lattice point maps back onto the drag's start.
    const snapped = {
      x: Math.round(l.x / s.size) * s.size,
      y: Math.round(l.y / s.size) * s.size,
    };
    const back = latticeToSource(s, snapped);
    expect(back.x).toBeCloseTo(drag.from.x);
    expect(back.y).toBeCloseTo(drag.from.y);
  });

  it('refuses a stray click', () => {
    expect(
      solveCalibration({ from: { x: 10, y: 10 }, to: { x: 12, y: 10 }, cells: 1 }, 'square'),
    ).toBeNull();
    expect(MIN_DRAG_PX).toBeGreaterThan(0);
  });

  it('refuses a cell count below one or not a number', () => {
    const drag = { from: { x: 0, y: 0 }, to: { x: 500, y: 0 }, cells: 0 };
    expect(solveCalibration(drag, 'square')).toBeNull();
    expect(solveCalibration({ ...drag, cells: -3 }, 'square')).toBeNull();
    expect(solveCalibration({ ...drag, cells: NaN }, 'square')).toBeNull();
  });

  it('rounds a fractional cell count rather than producing a fractional lattice', () => {
    const a = solveCalibration({ from: { x: 0, y: 0 }, to: { x: 500, y: 0 }, cells: 9.8 }, 'square');
    expect(a!.size).toBeCloseTo(50);
  });

  it('reduces a hex offset by the hex period', () => {
    const c = solveCalibration(
      { from: { x: 900, y: 900 }, to: { x: 1400, y: 900 }, cells: 10 },
      'hex-pointy',
    )!;
    expect(c.size).toBeCloseTo(50);
    expect(c.offsetX).toBeGreaterThanOrEqual(0);
    expect(c.offsetX).toBeLessThan(50);
    expect(c.offsetY).toBeGreaterThanOrEqual(0);
    expect(c.offsetY).toBeLessThan(3 * (50 / Math.sqrt(3)));
  });
});

describe('cellsAcross', () => {
  it('counts cells for a live readout while dragging', () => {
    expect(cellsAcross({ x: 0, y: 0 }, { x: 250, y: 0 }, 50)).toBeCloseTo(5);
    expect(cellsAcross({ x: 0, y: 0 }, { x: 30, y: 40 }, 50)).toBeCloseTo(1);
  });

  it('does not divide by zero', () => {
    expect(cellsAcross({ x: 0, y: 0 }, { x: 10, y: 0 }, 0)).toBe(0);
  });
});
