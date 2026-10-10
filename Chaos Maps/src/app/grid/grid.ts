/**
 * The grid specification and its invariants.
 *
 * Nothing in `grid/` may import Angular. It is pure geometry over plain data, so it is
 * cheap to test and the same spec can be rendered by either screen.
 *
 * All lengths are in SOURCE pixels — the pixel grid of the map file itself, never the
 * screen. That is what keeps a grid locked to the artwork through any zoom or pan.
 */

export type GridShape = 'square' | 'hex-pointy' | 'hex-flat';

export const GRID_SHAPES: readonly GridShape[] = ['square', 'hex-pointy', 'hex-flat'];

export interface GridSpec {
  shape: GridShape;
  /**
   * Cell pitch in source pixels.
   *
   * For a square grid this is the side of a cell. For either hex orientation it is the
   * distance across the flats — the measurement a DM actually takes off a hex map.
   */
  size: number;
  /** Grid origin, in the grid's own unrotated frame. See `latticeToSource`. */
  offsetX: number;
  offsetY: number;
  /** Rotation of the grid in degrees, for maps that were not scanned square. */
  angle: number;
  /** Line colour as `#rrggbb`. */
  colour: string;
  /** Line opacity, 0..1. */
  opacity: number;
  /**
   * Line width in SCREEN pixels — the one length here that is not in source pixels.
   *
   * A grid line is chrome, not artwork. Held in source pixels, a 1.5px line on a 4000px
   * map shown on a 1080p TV would render at a third of a pixel and disappear, and the
   * same line would turn into a fat band when the DM zoomed in to calibrate. The renderer
   * divides this by the current scale so it stays crisp and constant at any zoom.
   */
  weight: number;
  /** Draw a heavier line every N cells. 0 turns it off. */
  majorEvery: number;
  visible: boolean;
}

export const GRID_LIMITS = {
  size: { min: 8, max: 1000 },
  offset: { min: -1000, max: 1000 },
  angle: { min: -45, max: 45 },
  opacity: { min: 0, max: 1 },
  weight: { min: 0.5, max: 12 },
  majorEvery: { min: 0, max: 20 },
} as const;

export const DEFAULT_GRID: GridSpec = {
  shape: 'square',
  size: 50,
  offsetX: 0,
  offsetY: 0,
  angle: 0,
  // Near-black, the battlemap convention. Most map art is light to mid-toned, and a bone
  // line — right for this app's own chrome — disappears on it. Dark maps are the case
  // for reaching for the colour picker, not the default.
  colour: '#101418',
  opacity: 0.5,
  weight: 1.5,
  majorEvery: 0,
  visible: true,
};

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** Positive modulo — `-3 % 10` is `-3` in JS, and a lattice offset must not be. */
export function mod(value: number, m: number): number {
  if (m <= 0) return 0;
  return ((value % m) + m) % m;
}

/**
 * The angle at which a grid of this shape repeats.
 *
 * A square grid is indistinguishable after a quarter turn, a hex grid after a sixth, so
 * calibration can always reduce a dragged angle into a small range around zero rather
 * than reporting something like 87 degrees.
 */
export function angleSymmetry(shape: GridShape): number {
  return shape === 'square' ? 90 : 60;
}

/** Reduce an angle into the half-open symmetry window centred on zero. */
export function reduceAngle(degrees: number, shape: GridShape): number {
  const period = angleSymmetry(shape);
  const half = period / 2;
  return mod(degrees + half, period) - half;
}

/** Distance from a hex's centre to a vertex, given the pitch across its flats. */
export function hexCircumradius(size: number): number {
  return size / Math.sqrt(3);
}

/**
 * How far the lattice has to travel before it repeats exactly.
 *
 * This is not the cell pitch for a hex grid. Rows of pointy-top hexes alternate a
 * half-cell shift, so the pattern only comes back around after two rows — 3R, which is
 * *not* a whole number of cell pitches. Reducing an offset by the wrong period silently
 * slides the grid off the artwork, so every reduction goes through here.
 */
export function latticePeriod(shape: GridShape, size: number): { x: number; y: number } {
  const R = hexCircumradius(size);
  switch (shape) {
    case 'hex-pointy':
      return { x: size, y: 3 * R };
    case 'hex-flat':
      return { x: 3 * R, y: size };
    default:
      return { x: size, y: size };
  }
}

/**
 * Force a spec into its limits.
 *
 * Every entry point that accepts a spec from outside — the DM's inputs, a stored preset,
 * a message from another window — passes it through here, so the renderers can assume a
 * spec is sane and no stored file can produce a broken grid.
 */
export function normaliseSpec(spec: Partial<GridSpec> | null | undefined): GridSpec {
  const s = { ...DEFAULT_GRID, ...(spec ?? {}) };
  const shape = GRID_SHAPES.includes(s.shape) ? s.shape : DEFAULT_GRID.shape;
  const size = clamp(s.size, GRID_LIMITS.size.min, GRID_LIMITS.size.max);
  const angleMax = angleSymmetry(shape) / 2;
  const period = latticePeriod(shape, size);
  return {
    shape,
    size,
    // An offset of a whole lattice period is the same grid, so keep it inside one.
    offsetX: mod(Number.isFinite(s.offsetX) ? s.offsetX : 0, period.x),
    offsetY: mod(Number.isFinite(s.offsetY) ? s.offsetY : 0, period.y),
    angle: clamp(reduceAngle(s.angle, shape), -angleMax, angleMax),
    colour: /^#[0-9a-f]{6}$/i.test(s.colour) ? s.colour : DEFAULT_GRID.colour,
    opacity: clamp(s.opacity, GRID_LIMITS.opacity.min, GRID_LIMITS.opacity.max),
    weight: clamp(s.weight, GRID_LIMITS.weight.min, GRID_LIMITS.weight.max),
    majorEvery: Math.round(clamp(s.majorEvery, GRID_LIMITS.majorEvery.min, GRID_LIMITS.majorEvery.max)),
    visible: s.visible !== false,
  };
}
