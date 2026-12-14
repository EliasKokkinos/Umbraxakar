import { describe, expect, it } from 'vitest';
import { FILL_SCREEN, WHOLE_MAP, customFrame } from '../grid/view';
import { MapMeta } from './map-source';
import {
  EXPORT_FORMAT,
  addScene,
  createSession,
  duplicateSession,
  findMap,
  gridStatus,
  isMediaId,
  mergeById,
  readScene,
  mergePresets,
  moveScene,
  newId,
  readCast,
  readExport,
  readHandouts,
  readSession,
  readSessions,
  removeScene,
  sceneFor,
  sceneTurn,
  sortSessions,
  stepIndex,
  titleFromName,
  toggleId,
} from './session';

const NOW = new Date('2026-12-13T20:00:00Z');
const CULTIST: MapMeta = { name: 'CULTIST_LAIR_NIGHT_50grid.m4v', path: 'Dungeons/CULTIST_LAIR_NIGHT_50grid.m4v', size: 162000000, kind: 'video' };
const STREETS: MapMeta = { name: 'City_Streets1_Day-UHD_gridless.m4v', path: 'City/City_Streets1_Day-UHD_gridless.m4v', size: 90000000, kind: 'video' };
const IMG = 'a'.repeat(64) + '.png';

function sessionWith(...metas: MapMeta[]) {
  return metas.reduce((s, m) => addScene(s, sceneFor(m, { turn: 0, frame: WHOLE_MAP }, 0)), createSession('Session 72', NOW, '2026-12-19'));
}

describe('ids', () => {
  it('makes short random ids that read back', () => {
    const a = newId();
    expect(a).toMatch(/^[a-z0-9]{8,14}$/);
    expect(newId()).not.toBe(a);
  });

  it('accepts only hex media ids with an image extension', () => {
    expect(isMediaId(IMG)).toBe(true);
    expect(isMediaId('../../etc/passwd')).toBe(false);
    expect(isMediaId('a'.repeat(64) + '.svg')).toBe(false);
    expect(isMediaId('A'.repeat(64) + '.png')).toBe(false);
  });
});

describe('titleFromName', () => {
  it('turns asset names into readable titles', () => {
    expect(titleFromName('CULTIST_LAIR_NIGHT_50grid.m4v')).toBe('Cultist lair night');
    expect(titleFromName('ROCK_CUT_TEMPLE_ENTRANCE_DAY_40grid.m4v')).toBe('Rock cut temple entrance day');
    expect(titleFromName('Undercroft_gridless.jpg')).toBe('Undercroft');
    expect(titleFromName('DemoDungeonUHD40.m4v')).toBe('Demo dungeon');
  });
});

describe('scenes', () => {
  it('stores a turn only when it overrides the map default', () => {
    const plain = sceneFor(CULTIST, { turn: 90, frame: WHOLE_MAP }, 90);
    expect(plain.turn).toBeNull();
    expect(sceneTurn(plain, 180)).toBe(180);
    const turned = sceneFor(CULTIST, { turn: 270, frame: FILL_SCREEN }, 90);
    expect(turned.turn).toBe(270);
    expect(sceneTurn(turned, 0)).toBe(270);
    expect(turned.map.key).toBe('cultist_lair_night_50grid.m4v:162000000');
  });

  it('moves scenes within the running order, clamped', () => {
    const s = sessionWith(CULTIST, STREETS);
    const moved = moveScene(s, 1, 0);
    expect(moved.scenes.map((x) => x.map.name)).toEqual([STREETS.name, CULTIST.name]);
    expect(moveScene(s, 0, 99).scenes[1].map.name).toBe(CULTIST.name);
    expect(moveScene(s, 5, 0)).toBe(s);
  });

  it('forgets the resume point when its scene is removed', () => {
    const s = sessionWith(CULTIST);
    const id = s.scenes[0].id;
    const removed = removeScene({ ...s, resume: { sceneId: id } }, id);
    expect(removed.scenes).toEqual([]);
    expect(removed.resume.sceneId).toBeNull();
  });

  it('steps without wrapping', () => {
    expect(stepIndex(null, 1, 4)).toBe(0);
    expect(stepIndex(null, -1, 4)).toBe(3);
    expect(stepIndex(3, 1, 4)).toBe(3);
    expect(stepIndex(0, -1, 4)).toBe(0);
    expect(stepIndex(1, 1, 4)).toBe(2);
    expect(stepIndex(0, 1, 0)).toBeNull();
  });

  it('toggles ids once', () => {
    expect(toggleId(['a'], 'a', true)).toEqual(['a']);
    expect(toggleId(['a', 'b'], 'a', false)).toEqual(['b']);
  });
});

describe('findMap', () => {
  const entries = [{ meta: CULTIST }, { meta: { ...STREETS, size: 1 } }];

  it('finds by name and size first, then by path', () => {
    const s = sessionWith(CULTIST, STREETS);
    expect(findMap(s.scenes[0].map, entries)).toEqual({ entry: entries[0], byPathOnly: false });
    expect(findMap(s.scenes[1].map, entries)).toEqual({ entry: entries[1], byPathOnly: true });
    expect(findMap(s.scenes[0].map, [])).toBeNull();
  });
});

describe('readSession', () => {
  it('round-trips a session', () => {
    const s = sessionWith(CULTIST);
    const framed = { ...s, scenes: [{ ...s.scenes[0], frame: customFrame({ cx: 10, cy: 20, zoom: 2 }) }] };
    expect(readSession(JSON.parse(JSON.stringify(framed)))).toEqual(framed);
  });

  it('clamps whatever storage hands back', () => {
    const read = readSession({
      id: 'abc',
      name: 'x'.repeat(500),
      date: '19/12/2026',
      scenes: [{ id: 'bad id!' }, { id: 's1', map: { name: 'A.png', size: 5 }, turn: 30, frame: 'nonsense' }],
      cast: ['c1', 'c1', 7, '../x'],
      resume: { sceneId: 'gone' },
    });
    expect(read?.name.length).toBe(120);
    expect(read?.date).toBe('');
    expect(read?.scenes).toHaveLength(1);
    expect(read?.scenes[0].turn).toBe(0);
    expect(read?.scenes[0].frame).toEqual(WHOLE_MAP);
    expect(read?.scenes[0].map.key).toBe('a.png:5');
    expect(read?.cast).toEqual(['c1']);
    expect(read?.resume.sceneId).toBeNull();
    expect(readSession({ name: 'no id' })).toBeNull();
    expect(readSessions('nope')).toEqual([]);
  });

  it('drops cast and handouts without a safe image id', () => {
    expect(readCast([{ id: 'c', name: 'Korlat', image: IMG }, { id: 'd', name: 'x', image: '../evil.png' }])).toEqual([
      { id: 'c', name: 'Korlat', line: '', image: IMG },
    ]);
    expect(readHandouts([{ id: 'h', image: IMG, turn: 90, fit: 'fill' }])[0]).toEqual({
      id: 'h',
      title: 'Handout',
      image: IMG,
      turn: 90,
      fit: 'fill',
    });
  });
});

describe('sessions', () => {
  it('duplicates with fresh ids', () => {
    const s = sessionWith(CULTIST);
    const copy = duplicateSession(s, NOW);
    expect(copy.id).not.toBe(s.id);
    expect(copy.scenes[0].id).not.toBe(s.scenes[0].id);
    expect(copy.scenes[0].map).toEqual(s.scenes[0].map);
    expect(copy.name).toBe('Session 72 (copy)');
  });

  it('sorts by date, newest first', () => {
    const a = createSession('A', NOW, '2026-11-01');
    const b = createSession('B', NOW, '2026-12-19');
    const c = createSession('C', NOW);
    expect(sortSessions([a, c, b]).map((s) => s.name)).toEqual(['B', 'A', 'C']);
  });
});

describe('export files', () => {
  it('reads a valid bundle and drops what it cannot trust', () => {
    const s = sessionWith(CULTIST);
    const bundle = readExport({
      format: EXPORT_FORMAT,
      v: 1,
      exportedAt: NOW.toISOString(),
      sessions: [s, { nonsense: true }],
      presets: { 'a.png:5': { v: 2 }, 'no-size': {}, 'b.png:6': 'text' },
      cast: [],
      handouts: [],
      media: { [IMG]: 'data:image/png;base64,iVBORw0KGgo=', ['../x.png']: 'data:image/png;base64,AA==', ['b'.repeat(64) + '.png']: 'javascript:alert(1)' },
    });
    expect(bundle?.sessions).toHaveLength(1);
    expect(Object.keys(bundle!.presets)).toEqual(['a.png:5']);
    expect(Object.keys(bundle!.media)).toEqual([IMG]);
    expect(readExport({ format: 'other' })).toBeNull();
  });

  it('merges by id with incoming winning', () => {
    expect(mergeById([{ id: 'a', n: 1 }, { id: 'b', n: 1 }], [{ id: 'b', n: 2 }, { id: 'c', n: 2 }])).toEqual([
      { id: 'a', n: 1 },
      { id: 'b', n: 2 },
      { id: 'c', n: 2 },
    ]);
  });

  it('fills presets without overwriting, or overwrites on restore', () => {
    expect(mergePresets({ a: 1 }, { a: 2, b: 2 }, 'fill')).toEqual({ a: 1, b: 2 });
    expect(mergePresets({ a: 1 }, { a: 2 }, 'overwrite')).toEqual({ a: 2 });
  });
});

describe('gridStatus', () => {
  it('says whether a scene still needs its grid set', () => {
    const ref = { key: 'cultist_lair_night_50grid.m4v:162000000', name: CULTIST.name };
    expect(gridStatus(ref, new Set([ref.key]))).toEqual({ tone: 'ok', label: 'Grid set' });
    expect(gridStatus(ref, new Set())).toEqual({ tone: 'warn', label: 'Confirm 50 px' });
    expect(gridStatus({ key: 'u:1', name: 'Undercroft_gridless.jpg' }, new Set()).label).toBe('Needs a grid');
  });
});

describe('a scene map stored on the Umbrel', () => {
  const base = { name: 'Field.jpg', size: 1234, path: 'Field.jpg', kind: 'image' };
  const id = `${'ab'.repeat(32)}.jpg`;

  it('keeps a stored map id', () => {
    expect(readScene({ id: 'scene1', title: 'Field', map: { ...base, stored: id }, turn: null, frame: WHOLE_MAP, notes: '' })?.map.stored).toBe(id);
  });

  it('drops anything that is not a map id, so it can never name a path', () => {
    for (const stored of ['../dm-key', `${'ab'.repeat(32)}.exe`, 'Field.jpg', 42]) {
      const scene = readScene({ id: 'scene1', title: 'Field', map: { ...base, stored }, turn: null, frame: WHOLE_MAP, notes: '' });
      expect(scene?.map.stored).toBeUndefined();
      expect(scene?.map.name).toBe('Field.jpg');
    }
  });
});
