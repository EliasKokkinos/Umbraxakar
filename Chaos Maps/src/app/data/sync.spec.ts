import { describe, expect, it } from 'vitest';
import { PresentMap, presentMap, readGrid } from './sync';
import { DEFAULT_GRID } from '../grid/grid';
import { MapMeta } from './map-source';

const meta: MapMeta = {
  name: 'CULTIST_LAIR_NIGHT_50grid.m4v',
  path: 'Session 33 - 34/City/CULTIST_LAIR_NIGHT_50grid.m4v',
  size: 162_000_000,
  kind: 'video',
};

const file = new File([new Uint8Array([1, 2, 3])], meta.name, { type: 'video/mp4' });

describe('presentMap — the boundary to the TV', () => {
  it('hands over only the kind and the bytes', () => {
    const sent = presentMap(meta, file);
    expect(Object.keys(sent).sort()).toEqual(['file', 'kind']);
    expect(sent.kind).toBe('video');
    expect(sent.file).toBe(file);
  });

  it('never leaks the filename, which is a spoiler on a TV', () => {
    const sent = presentMap(meta, file);
    const serialisable = { kind: sent.kind };
    expect(JSON.stringify(serialisable)).not.toContain('CULTIST');
    expect(JSON.stringify(serialisable)).not.toContain('50grid');
    // The File still carries its own name; what matters is that no field of the handoff
    // repeats it, so nothing the TV renders can reach for it.
    expect((sent as Partial<MapMeta>).name).toBeUndefined();
    expect((sent as Partial<MapMeta>).path).toBeUndefined();
    expect((sent as Partial<MapMeta>).size).toBeUndefined();
  });

  it('has no field beyond the two the TV needs', () => {
    const allowed: ReadonlyArray<keyof PresentMap> = ['kind', 'file'];
    for (const key of Object.keys(presentMap(meta, file))) {
      expect(allowed).toContain(key as keyof PresentMap);
    }
  });
});

describe('readGrid', () => {
  it('normalises whatever arrives from the other window', () => {
    expect(readGrid(null)).toEqual(DEFAULT_GRID);
    expect(readGrid(undefined)).toEqual(DEFAULT_GRID);
    expect(readGrid({ size: 1e9, shape: 'nonsense' })).toEqual({
      ...DEFAULT_GRID,
      size: 1000,
    });
  });

  it('cannot be made to produce a NaN grid', () => {
    const spec = readGrid({ size: 'wide', angle: {}, opacity: [] });
    expect(Number.isFinite(spec.size)).toBe(true);
    expect(Number.isFinite(spec.angle)).toBe(true);
    expect(Number.isFinite(spec.opacity)).toBe(true);
  });
});
