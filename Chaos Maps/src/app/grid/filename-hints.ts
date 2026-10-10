/**
 * Reading grid hints out of a map's filename.
 *
 * The campaign's library names its pitch out loud, because the vendors that sell these
 * maps do: `Cathedral_square_day_50grid.m4v`, `ROCK_CUT_TEMPLE_ENTRANCE_DAY_40grid.m4v`,
 * `DemoDungeonUHD40.m4v`, `City_Streets1_Day-UHD_gridless.m4v`. Guessing 50 when the file
 * says 40 wastes the first minute of a scene, so read the name.
 *
 * A hint is a starting point, never a decision. The control screen shows what it found and
 * the DM confirms it — nothing is applied silently.
 */

export interface FilenameHints {
  /** Cell pitch in source pixels, if the name states one. */
  pitch?: number;
  /** The art has no grid of its own and needs one drawn. */
  gridless: boolean;
  /** The art has a grid baked in, pitch unknown. */
  bakedGrid: boolean;
}

/** Pitches outside this range are a resolution or a date, not a cell size. */
const PLAUSIBLE_PITCH = { min: 10, max: 400 };

export function readFilenameHints(filename: string): FilenameHints {
  const name = filename.toLowerCase();

  // `gridless` contains `grid`, so it has to be settled first.
  const gridless = /gridless/.test(name);

  let pitch: number | undefined;
  // `_50grid`, `50grid`, `40-grid`
  const stated = name.match(/(\d{2,3})\s*[-_]?\s*grid/);
  // `UHD40`, `uhd_40`
  const uhd = name.match(/uhd[-_]?(\d{2,3})/);
  const found = stated?.[1] ?? uhd?.[1];
  if (found) {
    const n = Number(found);
    if (n >= PLAUSIBLE_PITCH.min && n <= PLAUSIBLE_PITCH.max) pitch = n;
  }

  // A bare `grid` token — `City_Streets1_Day-UHD_grid.m4v` — means a grid is in the art
  // but says nothing about its pitch.
  const bakedGrid = !gridless && (pitch !== undefined || /(^|[-_\s.])grid([-_\s.]|$)/.test(name));

  return { ...(pitch !== undefined ? { pitch } : {}), gridless, bakedGrid };
}

/** A short line for the control screen, or null when the name says nothing useful. */
export function describeHints(hints: FilenameHints): string | null {
  if (hints.pitch !== undefined) {
    return `The filename states a ${hints.pitch}px grid.`;
  }
  if (hints.gridless) return 'The filename says this map has no grid of its own.';
  if (hints.bakedGrid) return 'The filename says a grid is drawn into the art.';
  return null;
}
