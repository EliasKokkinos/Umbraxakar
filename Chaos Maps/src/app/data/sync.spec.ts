import { describe, expect, it } from 'vitest';
import {
  PresentMap,
  PresentScene,
  presentHandout,
  presentMap,
  presentPortrait,
  presentScene,
  readGrid,
  readHoldLine,
  readOverlay,
  readScene,
  readTvSize,
  presentDice,
  readDice,
} from './sync';
import { rollAction } from '../dice/rolls';
import { parseStatBlock } from '../dice/statblock';
import { PLAIN_2014, scripted } from '../dice/testing';
import { DEFAULT_GRID } from '../grid/grid';
import { WHOLE_MAP, customFrame } from '../grid/view';
import { MapMeta } from './map-source';

const meta: MapMeta = {
  name: 'CULTIST_LAIR_NIGHT_50grid.m4v',
  path: 'Session 33 - 34/City/CULTIST_LAIR_NIGHT_50grid.m4v',
  size: 162_000_000,
  kind: 'video',
};

const file = new File([new Uint8Array([1, 2, 3])], meta.name, { type: 'video/mp4' });

/** Everything about a value that could be read as text: own keys and their primitive values. */
function textOf(value: unknown): string {
  return JSON.stringify(value, (_key, v) => (v instanceof Blob ? { blob: v.type, size: v.size } : v));
}

describe('presentMap — the boundary to the TV', () => {
  it('hands over only an id, the kind and the bytes', () => {
    const sent = presentMap(meta, file, 7);
    expect(Object.keys(sent).sort()).toEqual(['bytes', 'id', 'kind']);
    expect(sent.kind).toBe('video');
    expect(sent.id).toBe(7);
  });

  it('sends the bytes as a nameless Blob, not the File that carries the filename', () => {
    const sent = presentMap(meta, file, 1);
    expect(sent.bytes).toBeInstanceOf(Blob);
    expect(sent.bytes).not.toBeInstanceOf(File);
    expect((sent.bytes as Partial<File>).name).toBeUndefined();
    expect(sent.bytes.size).toBe(file.size);
    expect(sent.bytes.type).toBe('video/mp4');
  });

  it('keeps the same bytes', async () => {
    const sent = presentMap(meta, file, 1);
    expect(new Uint8Array(await sent.bytes.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('never leaks the filename, path or size, which are spoilers on a TV', () => {
    const text = textOf(presentMap(meta, file, 1));
    expect(text).not.toContain('CULTIST');
    expect(text).not.toContain('50grid');
    expect(text).not.toContain('Session 33');
    expect(text).not.toContain('162000000');
  });

  it('has no field beyond the three the TV needs', () => {
    const allowed: ReadonlyArray<keyof PresentMap> = ['id', 'kind', 'bytes'];
    for (const key of Object.keys(presentMap(meta, file, 1))) {
      expect(allowed).toContain(key as keyof PresentMap);
    }
  });
});

describe('presentScene — a whole scene for the TV', () => {
  const view = { grid: DEFAULT_GRID, turn: 90 as const, frame: customFrame({ cx: 10, cy: 20, zoom: 2 }) };

  it('carries the map, grid, turn, frame and transition, and nothing else', () => {
    const scene = presentScene({ id: 4, meta, file }, view, 'fade');
    const allowed: ReadonlyArray<keyof PresentScene> = ['map', 'grid', 'turn', 'frame', 'transition'];
    expect(Object.keys(scene).sort()).toEqual([...allowed].sort());
    expect(scene.turn).toBe(90);
    expect(scene.frame).toEqual(view.frame);
  });

  it('goes through presentMap, so the scene leaks no more than the map does', () => {
    const text = textOf(presentScene({ id: 4, meta, file }, view, 'cut'));
    expect(text).not.toContain('CULTIST');
    expect(text).not.toContain('Session 33');
    expect(scenePart(presentScene({ id: 4, meta, file }, view, 'cut')).bytes).not.toBeInstanceOf(File);
  });

  it('can send a scene with no map at all', () => {
    expect(presentScene(null, view, 'cut').map).toBeNull();
  });
});

function scenePart(scene: PresentScene): PresentMap {
  if (!scene.map) throw new Error('expected a map');
  return scene.map;
}

describe('readScene — what the TV accepts', () => {
  it('normalises every part', () => {
    const read = readScene({
      map: { id: 2, kind: 'image', bytes: new Blob([new Uint8Array([1])]) },
      grid: { size: 1e9, shape: 'nonsense' },
      turn: 450,
      frame: { mode: 'custom', cx: 1, cy: 2, zoom: 100 },
      transition: 'wipe',
    });
    expect(read?.map?.kind).toBe('image');
    expect(read?.grid.size).toBe(1000);
    expect(read?.turn).toBe(90);
    expect(read?.frame).toEqual({ mode: 'custom', cx: 1, cy: 2, zoom: 8 });
    expect(read?.transition).toBe('fade');
  });

  it('drops a map that is not one', () => {
    expect(readScene({ map: { id: 1, kind: 'image', bytes: 'not a blob' } })?.map).toBeNull();
    expect(readScene({ map: { id: 'x', kind: 'image', bytes: new Blob() } })?.map).toBeNull();
    expect(readScene({ map: { id: 1, kind: 'audio', bytes: new Blob() } })?.map).toBeNull();
  });

  it('defaults safely and rejects what is not a scene', () => {
    const read = readScene({});
    expect(read).toEqual({ map: null, grid: DEFAULT_GRID, turn: 0, frame: WHOLE_MAP, transition: 'fade' });
    expect(readScene(null)).toBeNull();
    expect(readScene('scene')).toBeNull();
  });
});

describe('readTvSize', () => {
  it('accepts a plausible screen and nothing else', () => {
    expect(readTvSize({ width: 1920, height: 1080 })).toEqual({ width: 1920, height: 1080 });
    expect(readTvSize({ width: 1919.6, height: 1080.2 })).toEqual({ width: 1920, height: 1080 });
    expect(readTvSize({ width: 0, height: 1080 })).toBeNull();
    expect(readTvSize({ width: 1e9, height: 1080 })).toBeNull();
    expect(readTvSize({ width: '1920', height: 1080 })).toBeNull();
    expect(readTvSize(null)).toBeNull();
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

describe('presentHandout — a handout for the TV', () => {
  const scan = new File([new Uint8Array([9, 9])], 'Letter from the Crimson Guard - SPOILER.png', { type: 'image/png' });

  it('carries the image, turn and framing, and nothing else', () => {
    const h = presentHandout(scan, { turn: 90, fit: 'fill' });
    expect(Object.keys(h).sort()).toEqual(['frame', 'image', 'kind', 'turn']);
    expect(h.turn).toBe(90);
    expect(h.frame).toEqual({ mode: 'fill' });
  });

  it('sends the image as a nameless Blob, so the file name never reaches the TV', () => {
    const h = presentHandout(scan, { turn: 0, fit: 'whole' });
    expect(h.image).not.toBeInstanceOf(File);
    expect('name' in h.image).toBe(false);
    expect(h.image.size).toBe(scan.size);
    expect(textOf(h)).not.toContain('Crimson');
    expect(textOf(h)).not.toContain('SPOILER');
  });
});

describe('presentPortrait — a portrait for the TV', () => {
  const picture = new File([new Uint8Array([7])], 'apsalar-reveal.webp', { type: 'image/webp' });

  it('hides the name unless the DM chose to show it for this send', () => {
    const hidden = presentPortrait(picture, 'full');
    expect(hidden.name).toBeNull();
    expect(hidden.line).toBeNull();
    expect(Object.keys(hidden).sort()).toEqual(['image', 'kind', 'layout', 'line', 'name']);
    expect(textOf(hidden)).not.toContain('apsalar');
  });

  it('shows exactly the wording the DM typed', () => {
    const shown = presentPortrait(picture, 'beside', { name: '  Korlat  ', line: 'of the Tiste Andii' });
    expect(shown.name).toBe('Korlat');
    expect(shown.line).toBe('of the Tiste Andii');
    expect(shown.layout).toBe('beside');
    expect(presentPortrait(picture, 'full', { name: '   ' }).name).toBeNull();
  });

  it('sends the image as a nameless Blob', () => {
    const p = presentPortrait(picture, 'full');
    expect(p.image).not.toBeInstanceOf(File);
    expect('name' in p.image).toBe(false);
  });
});

describe('readOverlay — what the TV accepts over a scene', () => {
  const blob = new Blob([new Uint8Array([1])], { type: 'image/png' });

  it('accepts handouts and portraits and normalises them', () => {
    expect(readOverlay({ kind: 'handout', image: blob, turn: 30, frame: 'x' })).toEqual({
      kind: 'handout',
      image: blob,
      turn: 0,
      frame: WHOLE_MAP,
    });
    const p = readOverlay({ kind: 'portrait', image: blob, layout: 'sideways', name: 'x'.repeat(300), line: 4 });
    expect(p).toMatchObject({ layout: 'full', line: null });
    expect(p?.kind === 'portrait' && p.name?.length).toBe(120);
  });

  it('rejects what is not an image overlay', () => {
    expect(readOverlay(null)).toBeNull();
    expect(readOverlay({ kind: 'handout', image: 'data:image/png;base64,AA' })).toBeNull();
    expect(readOverlay({ kind: 'handout', image: new Blob(['x'], { type: 'text/html' }) })).toBeNull();
    expect(readOverlay({ kind: 'token', image: blob })).toBeNull();
  });
});

describe('readHoldLine', () => {
  it('clamps the hold-screen line', () => {
    expect(readHoldLine('  We resume shortly  ')).toBe('We resume shortly');
    expect(readHoldLine('x'.repeat(500))).toHaveLength(140);
    expect(readHoldLine(42)).toBe('');
  });
});

describe('presentDice — a roll for the TV', () => {
  const raider = { ...parseStatBlock(PLAIN_2014).monster, id: 'm', updatedAt: '' };
  const knife = raider.actions.find((a) => a.name === 'Hook Knife')!;
  const group = () =>
    rollAction(raider, knife, [{ label: 'Bog Raider 1' }, { label: 'Bog Raider 2' }], { rng: scripted([20, 3, 3, 1, 1]), id: 'r', at: 0 });

  it('hides who rolled and what, unless the DM chose to show it for this send', () => {
    const tv = presentDice(group(), 1);
    expect(tv.title).toBeNull();
    expect(tv.note).toBeNull();
    expect(textOf(tv)).not.toMatch(/Bog|Raider|Hook|Knife/);
    expect(tv.rows.map((r) => r.label)).toEqual(['1', '2']);
    expect(tv.rows[0].parts.map((p) => p.label)).toEqual(['To hit', 'Slashing']);
  });

  it('shows the names only when asked', () => {
    const tv = presentDice(group(), 1, { title: true });
    expect(tv.title).toBe('Bog Raider ×2 · Hook Knife');
    expect(tv.rows[0].label).toBe('Bog Raider 1');
  });

  it('carries the dice with the d20 marked, damage in ink, and the totals', () => {
    const tv = presentDice(group(), 7);
    expect(tv.id).toBe(7);
    expect(tv.dice.map((d) => [d.sides, d.value, d.tone, d.mark])).toEqual([
      [20, 20, 'bone', 'crit'],
      [6, 3, 'ink', null],
      [6, 3, 'ink', null],
      [20, 1, 'bone', 'fumble'],
      [6, 1, 'ink', null],
    ]);
    expect(tv.rows.map((r) => [r.parts.map((p) => p.total), r.mark])).toEqual([
      [[24, 8], 'crit'],
      [[5, 3], 'fumble'],
    ]);
  });

  it('has no field beyond the five the TV needs', () => {
    expect(Object.keys(presentDice(group(), 1)).sort()).toEqual(['dice', 'id', 'note', 'rows', 'title']);
  });
});

describe('readDice — what the TV accepts', () => {
  it('reads back what presentDice builds', () => {
    const tv = presentDice(rollAction({ ...parseStatBlock(PLAIN_2014).monster, id: 'm', updatedAt: '' }, parseStatBlock(PLAIN_2014).monster.actions[2], [], { rng: scripted([9, 4]), id: 'r', at: 0 }), 3);
    expect(readDice(JSON.parse(JSON.stringify(tv)))).toEqual(tv);
  });

  it('drops dice that are not dice and rejects what is not a roll', () => {
    expect(readDice(null)).toBeNull();
    expect(readDice({ id: 1, dice: [], rows: [] })).toBeNull();
    const r = readDice({
      id: 2,
      dice: [{ sides: 6, value: 9 }, { sides: 1, value: 1 }, { sides: 20, value: 20, tone: 'x', mark: 'boom' }],
      rows: [
        { label: 7, parts: [{ label: 'To hit', total: 'lots' }, { label: '  ', total: 3 }, { label: 'Fire', total: 5, half: -1 }], mark: 'boom' },
        { label: 'Empty', parts: [] },
      ],
      title: 42,
    });
    expect(r).toEqual({
      id: 2,
      dice: [{ sides: 20, value: 20, kept: true, tone: 'bone', mark: null }],
      rows: [{ label: null, parts: [{ label: 'Fire', total: 5, half: null }], mark: null }],
      title: null,
      note: null,
    });
  });
});
