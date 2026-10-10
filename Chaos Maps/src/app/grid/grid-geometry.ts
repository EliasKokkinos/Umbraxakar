/**
 * Grid geometry: turning a `GridSpec` into something an SVG can draw.
 *
 * Two strategies, chosen per shape because they have different costs:
 *
 * - A **square** grid is a true repeating tile, so it becomes an SVG `<pattern>`. One tiny
 *   tile covers a map of any size and the browser repeats it on the GPU.
 * - A **hex** grid does not tile into an axis-aligned rectangle without drawing shared
 *   edges twice, which shows as doubled darkness wherever lines are semi-transparent. So
 *   it becomes a single `<path>` in which every edge appears exactly once. It is rebuilt
 *   only when the spec or the image size changes — never while zooming or panning, which
 *   are handled by a transform.
 *
 * The grid lives in its own *lattice* frame. A lattice point L appears on the map at
 * `Rot(angle) * (L + offset)`, which is exactly what the SVG transform
 * `rotate(angle) translate(offsetX, offsetY)` applies.
 */

import { GridSpec, hexCircumradius, mod } from './grid';

export interface Vec {
  x: number;
  y: number;
}

function rotate(p: Vec, degrees: number): Vec {
  if (degrees === 0) return { x: p.x, y: p.y };
  const a = (degrees * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

/** Map a point from the grid's lattice frame onto the map. */
export function latticeToSource(spec: GridSpec, p: Vec): Vec {
  return rotate({ x: p.x + spec.offsetX, y: p.y + spec.offsetY }, spec.angle);
}

/** Map a point on the map into the grid's lattice frame. */
export function sourceToLattice(spec: GridSpec, p: Vec): Vec {
  const r = rotate(p, -spec.angle);
  return { x: r.x - spec.offsetX, y: r.y - spec.offsetY };
}

/** The lattice-frame bounding box of a `width` x `height` map, padded by one cell. */
export function latticeBounds(
  spec: GridSpec,
  width: number,
  height: number,
): { minX: number; minY: number; maxX: number; maxY: number } {
  const corners: Vec[] = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: 0, y: height },
    { x: width, y: height },
  ].map((c) => sourceToLattice(spec, c));
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  const pad = spec.size;
  return {
    minX: Math.min(...xs) - pad,
    minY: Math.min(...ys) - pad,
    maxX: Math.max(...xs) + pad,
    maxY: Math.max(...ys) + pad,
  };
}

export interface PatternTile {
  width: number;
  height: number;
  d: string;
}

/**
 * The repeating unit of a square grid: the cell's top and left edges only.
 *
 * Drawing two edges rather than four is what keeps shared lines from being painted twice
 * and reading darker than the rest at low opacity.
 */
export function squarePatternTile(size: number): PatternTile {
  const s = r(size);
  return { width: size, height: size, d: `M0 0H${s}M0 0V${s}` };
}

/** Round to two decimals — path strings get long, and sub-pixel precision is invisible. */
function r(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Every edge of a hex grid covering the map, exactly once.
 *
 * Each hex contributes three of its six edges; its other three belong to the neighbours
 * that share them. Hexes are generated one cell beyond the map on every side so the edges
 * at the boundary are not missing.
 */
export function hexPath(spec: GridSpec, width: number, height: number): string {
  if (width <= 0 || height <= 0 || spec.size <= 0) return '';
  const R = hexCircumradius(spec.size);
  const half = spec.size / 2;
  const b = latticeBounds(spec, width, height);
  const parts: string[] = [];

  if (spec.shape === 'hex-pointy') {
    // Rows step by 1.5R; odd rows shift half a cell right.
    const rowStep = 1.5 * R;
    const row0 = Math.floor(b.minY / rowStep) - 1;
    const row1 = Math.ceil(b.maxY / rowStep) + 1;
    for (let row = row0; row <= row1; row++) {
      const cy = row * rowStep;
      const shift = mod(row, 2) === 0 ? 0 : half;
      const col0 = Math.floor((b.minX - shift) / spec.size) - 1;
      const col1 = Math.ceil((b.maxX - shift) / spec.size) + 1;
      for (let col = col0; col <= col1; col++) {
        const cx = col * spec.size + shift;
        // upper-left vertex -> top point -> upper-right vertex -> lower-right vertex
        parts.push(
          `M${r(cx - half)} ${r(cy - R / 2)}` +
            `L${r(cx)} ${r(cy - R)}` +
            `L${r(cx + half)} ${r(cy - R / 2)}` +
            `L${r(cx + half)} ${r(cy + R / 2)}`,
        );
      }
    }
  } else {
    // hex-flat: columns step by 1.5R; odd columns shift half a cell down.
    const colStep = 1.5 * R;
    const col0 = Math.floor(b.minX / colStep) - 1;
    const col1 = Math.ceil(b.maxX / colStep) + 1;
    for (let col = col0; col <= col1; col++) {
      const cx = col * colStep;
      const shift = mod(col, 2) === 0 ? 0 : half;
      const row0 = Math.floor((b.minY - shift) / spec.size) - 1;
      const row1 = Math.ceil((b.maxY - shift) / spec.size) + 1;
      for (let row = row0; row <= row1; row++) {
        const cy = row * spec.size + shift;
        // upper-left vertex -> upper-right vertex -> right point -> lower-right vertex
        parts.push(
          `M${r(cx - R / 2)} ${r(cy - half)}` +
            `L${r(cx + R / 2)} ${r(cy - half)}` +
            `L${r(cx + R)} ${r(cy)}` +
            `L${r(cx + R / 2)} ${r(cy + half)}`,
        );
      }
    }
  }
  return parts.join('');
}

/**
 * How many cells span the map, for the control screen's readout.
 *
 * A DM who knows a map is 41 by 22 cells can sanity-check a calibration at a glance,
 * which is faster than counting squares on a TV.
 */
export function gridExtent(spec: GridSpec, width: number, height: number): { cols: number; rows: number } {
  if (spec.size <= 0) return { cols: 0, rows: 0 };
  if (spec.shape === 'square') {
    return { cols: Math.round(width / spec.size), rows: Math.round(height / spec.size) };
  }
  const R = hexCircumradius(spec.size);
  if (spec.shape === 'hex-pointy') {
    return { cols: Math.round(width / spec.size), rows: Math.round(height / (1.5 * R)) };
  }
  return { cols: Math.round(width / (1.5 * R)), rows: Math.round(height / spec.size) };
}
