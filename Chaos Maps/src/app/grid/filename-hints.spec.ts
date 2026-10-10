import { describe, expect, it } from 'vitest';
import { describeHints, readFilenameHints } from './filename-hints';

describe('readFilenameHints', () => {
  it('reads the pitch off the campaign library real names', () => {
    expect(readFilenameHints('Cathedral_square_day_50grid.m4v').pitch).toBe(50);
    expect(readFilenameHints('ROCK_CUT_TEMPLE_ENTRANCE_DAY_40grid.m4v').pitch).toBe(40);
    expect(readFilenameHints('INN_OF_FOUND_COMFORT_50grid.m4v').pitch).toBe(50);
    expect(readFilenameHints('DemoDungeonUHD40.m4v').pitch).toBe(40);
  });

  it('settles gridless before grid, since one contains the other', () => {
    const h = readFilenameHints('City_Streets1_Day-UHD_gridless.m4v');
    expect(h.gridless).toBe(true);
    expect(h.bakedGrid).toBe(false);
    expect(h.pitch).toBeUndefined();
  });

  it('spots a baked grid with no stated pitch', () => {
    const h = readFilenameHints('City_Streets1_Day-UHD_grid.m4v');
    expect(h.bakedGrid).toBe(true);
    expect(h.gridless).toBe(false);
    expect(h.pitch).toBeUndefined();
  });

  it('says nothing about a name that says nothing', () => {
    const h = readFilenameHints('Ground Floor.m4v');
    expect(h.pitch).toBeUndefined();
    expect(h.gridless).toBe(false);
    expect(h.bakedGrid).toBe(false);
    expect(describeHints(h)).toBeNull();
  });

  it('does not mistake a resolution or a year for a cell size', () => {
    expect(readFilenameHints('map-2019-3000.png').pitch).toBeUndefined();
    expect(readFilenameHints('world-atlas-2019-3000.png').pitch).toBeUndefined();
  });

  it('is case and separator insensitive', () => {
    expect(readFilenameHints('TOWN_70GRID.MP4').pitch).toBe(70);
    expect(readFilenameHints('town-70-grid.mp4').pitch).toBe(70);
    expect(readFilenameHints('town_uhd_60.m4v').pitch).toBe(60);
  });

  it('does not treat the word gridlock as a grid', () => {
    expect(readFilenameHints('gridlock_city.png').bakedGrid).toBe(false);
  });
});

describe('describeHints', () => {
  it('leads with the pitch when there is one', () => {
    expect(describeHints(readFilenameHints('a_50grid.m4v'))).toContain('50px');
  });

  it('explains a gridless map', () => {
    expect(describeHints(readFilenameHints('a_gridless.m4v'))).toContain('no grid');
  });
});
