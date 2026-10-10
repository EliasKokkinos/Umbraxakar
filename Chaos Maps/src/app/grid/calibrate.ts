/**
 * Calibration: solving a grid from a line the DM drags across the artwork.
 *
 * Typing a cell size and nudging an offset until the lines sit on the walls is slow and
 * never quite lands. Instead the DM drags from one grid intersection in the art to
 * another, says how many cells that span covers, and the pitch, the angle and the offset
 * all fall out of it at once.
 *
 * The drag is interpreted in SOURCE pixels, so it is unaffected by how far the preview
 * happens to be zoomed.
 */

import { GridShape, GridSpec, latticePeriod, mod, reduceAngle } from './grid';
import { Vec } from './grid-geometry';

export interface CalibrationDrag {
  /** Where the drag started, in source pixels. Becomes a grid intersection. */
  from: Vec;
  /** Where it ended, in source pixels. */
  to: Vec;
  /** How many cells the dragged span covers. Must be at least 1. */
  cells: number;
}

/** A drag shorter than this many source pixels is a stray click, not a measurement. */
export const MIN_DRAG_PX = 8;

export type Calibration = Pick<GridSpec, 'size' | 'angle' | 'offsetX' | 'offsetY'>;

/**
 * Solve pitch, angle and offset from a drag. Returns null if the drag is unusable.
 *
 * The angle is reduced into the shape's symmetry window, so dragging along a grid line
 * that happens to run "down" reports a small angle rather than 90 degrees — the grid
 * would be identical either way, but a DM reading 87 degrees cannot tell that.
 */
export function solveCalibration(drag: CalibrationDrag, shape: GridShape): Calibration | null {
  const dx = drag.to.x - drag.from.x;
  const dy = drag.to.y - drag.from.y;
  const distance = Math.hypot(dx, dy);
  const cells = Math.round(drag.cells);

  if (!Number.isFinite(distance) || distance < MIN_DRAG_PX) return null;
  if (!Number.isFinite(cells) || cells < 1) return null;

  const size = distance / cells;
  const angle = reduceAngle((Math.atan2(dy, dx) * 180) / Math.PI, shape);

  // Put a lattice point exactly on `from`: with offset = Rot(-angle) * from, the lattice
  // origin lands there. Reducing it by one lattice period keeps the stored numbers small
  // without moving a single line.
  const a = (-angle * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const ox = drag.from.x * c - drag.from.y * s;
  const oy = drag.from.x * s + drag.from.y * c;
  const period = latticePeriod(shape, size);

  return { size, angle, offsetX: mod(ox, period.x), offsetY: mod(oy, period.y) };
}

/**
 * How many cells a span of source pixels covers at the current pitch.
 *
 * Used to show a live cell count while the DM is still dragging, so the number they are
 * about to confirm is the number they can already see.
 */
export function cellsAcross(from: Vec, to: Vec, size: number): number {
  if (size <= 0) return 0;
  return Math.hypot(to.x - from.x, to.y - from.y) / size;
}
