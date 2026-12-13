import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID } from '../grid/grid';
import { WHOLE_MAP, customFrame } from '../grid/view';
import {
  SceneSpec,
  describeChanges,
  pressHold,
  readHold,
  readTransition,
  sameGrid,
  sceneChanges,
} from './scene';

const onAir: SceneSpec = { mapId: 3, grid: DEFAULT_GRID, turn: 0, frame: WHOLE_MAP };

describe('sceneChanges', () => {
  it('reports nothing when the prepared scene is what the TV shows', () => {
    expect(sceneChanges({ ...onAir }, onAir)).toEqual([]);
  });

  it('reports a different map as the one change that matters', () => {
    expect(sceneChanges({ ...onAir, mapId: 4, turn: 90 }, onAir)).toEqual(['map']);
  });

  it('lists grid, turn and framing changes to the map already on the TV', () => {
    const prepared: SceneSpec = {
      ...onAir,
      grid: { ...DEFAULT_GRID, size: 40 },
      turn: 90,
      frame: customFrame({ cx: 1, cy: 2, zoom: 2 }),
    };
    expect(sceneChanges(prepared, onAir)).toEqual(['grid', 'turn', 'frame']);
  });

  it('treats a first send as a map change, and an empty preview as nothing', () => {
    expect(sceneChanges(onAir, null)).toEqual(['map']);
    expect(sceneChanges({ ...onAir, mapId: null }, null)).toEqual([]);
  });

  it('compares grids field by field', () => {
    expect(sameGrid(DEFAULT_GRID, { ...DEFAULT_GRID })).toBe(true);
    expect(sameGrid(DEFAULT_GRID, { ...DEFAULT_GRID, visible: false })).toBe(false);
  });
});

describe('describeChanges', () => {
  it('says plainly what sending would do', () => {
    expect(describeChanges([], false)).toBe('Nothing is prepared.');
    expect(describeChanges([], true)).toBe('The TV already shows this.');
    expect(describeChanges(['map'], true)).toBe('A different map is prepared and not yet sent.');
    expect(describeChanges(['grid', 'frame'], true)).toBe('Not sent yet: grid, framing.');
  });
});

describe('the hold keys', () => {
  it('lift a hold with the same key and switch straight across with the other', () => {
    expect(pressHold('off', 'hold')).toBe('hold');
    expect(pressHold('hold', 'hold')).toBe('off');
    expect(pressHold('black', 'hold')).toBe('hold');
    expect(pressHold('hold', 'black')).toBe('black');
    expect(pressHold('black', 'black')).toBe('off');
  });

  it('hold rather than show when a mode cannot be read', () => {
    expect(readHold('black')).toBe('black');
    expect(readHold('off')).toBe('off');
    expect(readHold('reveal')).toBe('hold');
    expect(readHold(undefined)).toBe('hold');
  });

  it('fade unless told to cut', () => {
    expect(readTransition('cut')).toBe('cut');
    expect(readTransition('fade')).toBe('fade');
    expect(readTransition(42)).toBe('fade');
  });
});
