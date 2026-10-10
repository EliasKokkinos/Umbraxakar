import { describe, expect, it } from 'vitest';
import { extensionOf, formatBytes, isMapFile, kindFor, mapKey, metaFor } from './map-source';

describe('kindFor', () => {
  it('treats .m4v as video — it is an MP4 container and plays natively', () => {
    expect(kindFor('Cathedral_square_day_50grid.m4v')).toBe('video');
    expect(kindFor('Library.mp4')).toBe('video');
    expect(kindFor('clip.webm')).toBe('video');
  });

  it('recognises the still formats in the campaign library', () => {
    expect(kindFor('world-atlas-2019-3000.png')).toBe('image');
    expect(kindFor('Erin Einhart.jpg')).toBe('image');
    expect(kindFor('a.jpeg')).toBe('image');
    expect(kindFor('a.webp')).toBe('image');
  });

  it('is case insensitive, because Windows filenames are not consistent', () => {
    expect(kindFor('TOWN.M4V')).toBe('video');
    expect(kindFor('TOWN.JPG')).toBe('image');
  });

  it('rejects what is not a map', () => {
    expect(kindFor('ddSave.ddstory')).toBeNull();
    expect(kindFor('neldor.pdf')).toBeNull();
    expect(kindFor('notes.md')).toBeNull();
    expect(isMapFile('Thumbs.db')).toBe(false);
  });

  it('falls back to the reported type when there is no useful extension', () => {
    expect(kindFor('scan', 'image/png')).toBe('image');
    expect(kindFor('clip', 'video/mp4')).toBe('video');
    expect(kindFor('thing', 'application/octet-stream')).toBeNull();
  });
});

describe('extensionOf', () => {
  it('handles a name with no dot and a name with several', () => {
    expect(extensionOf('plain')).toBe('');
    expect(extensionOf('a.b.c.png')).toBe('png');
  });
});

describe('mapKey', () => {
  it('is stable for the same file', () => {
    expect(mapKey({ name: 'a.m4v', size: 10 })).toBe(mapKey({ name: 'A.M4V', size: 10 }));
  });

  it('changes when the file is re-exported, invalidating a grid that no longer fits', () => {
    expect(mapKey({ name: 'a.m4v', size: 10 })).not.toBe(mapKey({ name: 'a.m4v', size: 11 }));
  });

  it('separates two maps that differ only in name', () => {
    expect(mapKey({ name: 'a.m4v', size: 10 })).not.toBe(mapKey({ name: 'b.m4v', size: 10 }));
  });
});

describe('metaFor', () => {
  it('defaults the path to the filename for a dropped file', () => {
    const file = new File([], 'town_50grid.m4v', { type: 'video/mp4' });
    expect(metaFor(file)).toEqual({
      name: 'town_50grid.m4v',
      path: 'town_50grid.m4v',
      size: 0,
      kind: 'video',
    });
  });

  it('keeps a library path when given one', () => {
    const file = new File([], 'a.png', { type: 'image/png' });
    expect(metaFor(file, 'City/a.png')?.path).toBe('City/a.png');
  });

  it('returns null for a file that is not a map', () => {
    expect(metaFor(new File([], 'notes.md'))).toBeNull();
  });
});

describe('formatBytes', () => {
  it('reads naturally at the sizes this library actually has', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.0 kB');
    expect(formatBytes(162_000_000)).toBe('154 MB');
    expect(formatBytes(1_600_000_000)).toBe('1.5 GB');
  });

  it('says nothing rather than NaN for a bad size', () => {
    expect(formatBytes(NaN)).toBe('');
    expect(formatBytes(-1)).toBe('');
  });
});
