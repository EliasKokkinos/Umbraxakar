// node --test tools/bridge.test.mjs
// The bridge end to end: a real server with a data folder, the bridge as its own process.
// Every stat block here is invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KEY_HEADER, startServer } from './serve.mjs';

const BRIDGE = join(dirname(fileURLToPath(import.meta.url)), 'bridge.mjs');
const KEY = 'bridge-test-key-0123456789';

const MIRE_HOUND = `## Mire Hound
*Medium beast, unaligned*

**Armor Class** 13 (natural armor)
**Hit Points** 22 (4d8 + 4)
**Speed** 40 ft.

| STR | DEX | CON | INT | WIS | CHA |
|-----|-----|-----|-----|-----|-----|
| 14 (+2) | 15 (+2) | 12 (+1) | 3 (-4) | 12 (+1) | 6 (-2) |

**Skills** Perception +3, Stealth +4
**Challenge** 1/2 (100 XP)

### Actions
***Bite.*** *Melee Weapon Attack:* +4 to hit, reach 5 ft., one target. *Hit:* 7 (2d4 + 2) piercing damage.
`;

// A 1x1 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function setup(t) {
  const app = await mkdtemp(join(tmpdir(), 'chaos-bridge-app-'));
  await writeFile(join(app, 'index.html'), '<!doctype html>');
  const dir = await mkdtemp(join(tmpdir(), 'chaos-bridge-data-'));
  const server = await startServer({ appDir: app, host: '127.0.0.1', port: 0, data: { dir, key: KEY } });
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`;
  const files = await mkdtemp(join(tmpdir(), 'chaos-bridge-files-'));
  const bridge = (...args) =>
    new Promise((resolve) =>
      execFile(process.execPath, [BRIDGE, ...args, '--url', url, '--json'], { env: { ...process.env, CHAOS_MAPS_KEY: KEY } }, (error, stdout, stderr) =>
        resolve({ code: error?.code ?? 0, out: stdout ? JSON.parse(stdout) : null, stderr }),
      ),
    );
  const doc = async (name) => (await fetch(`${url}/api/data/${name}`, { headers: { [KEY_HEADER]: KEY } })).json();
  const put = async (name, value) =>
    fetch(`${url}/api/data/${name}`, { method: 'PUT', headers: { [KEY_HEADER]: KEY }, body: JSON.stringify(value) });
  return { url, files, bridge, doc, put };
}

test('adds a monster from a stat block, and refuses a second of the same name', async (t) => {
  const { files, bridge, doc } = await setup(t);
  const file = join(files, 'hound.md');
  await writeFile(file, MIRE_HOUND);

  const dry = await bridge('monster', 'add', file, '--dry-run');
  assert.equal(dry.code, 0, dry.stderr);
  assert.equal(await doc('bestiary'), null, 'a dry run writes nothing');

  const added = await bridge('monster', 'add', file);
  assert.equal(added.code, 0, added.stderr);
  const hound = added.out.added[0];
  assert.equal(hound.name, 'Mire Hound');
  assert.equal(hound.actions[0].attack, 4);
  assert.deepEqual((await doc('bestiary')).monsters.map((m) => m.name), ['Mire Hound']);

  const again = await bridge('monster', 'add', file);
  assert.equal(again.code, 1);
  assert.match(again.out.error, /already in the bestiary/);

  const replaced = await bridge('monster', 'add', file, '--replace');
  assert.equal(replaced.out.replaced[0].id, hound.id, 'replacing keeps the id');

  const shown = await bridge('monster', 'show', 'mire hound');
  assert.equal(shown.out.id, hound.id);

  const removed = await bridge('monster', 'remove', 'Mire Hound');
  assert.equal(removed.code, 0);
  assert.deepEqual((await doc('bestiary')).monsters, []);
});

test('keeps what the app saved: the party and monsters already there', async (t) => {
  const { files, bridge, doc, put } = await setup(t);
  await put('bestiary', { monsters: [], party: [{ id: 'p1', name: 'Morrow' }] });
  const file = join(files, 'hound.md');
  await writeFile(file, MIRE_HOUND);
  await bridge('monster', 'add', file);
  const party = await bridge('party', 'add', 'Iskra', 'Vell');
  assert.deepEqual(party.out.map((p) => p.name), ['Morrow', 'Iskra', 'Vell']);
  assert.equal(party.out[0].id, 'p1', 'an existing name keeps its id');
  const bestiary = await doc('bestiary');
  assert.equal(bestiary.monsters.length, 1);
  assert.equal((await bridge('party', 'remove', 'iskra')).code, 0);
  assert.deepEqual((await doc('bestiary')).party.map((p) => p.name), ['Morrow', 'Vell']);
});

test('sessions: add one, its notes, hold line and a scene', async (t) => {
  const { files, bridge, doc } = await setup(t);
  const s = await bridge('session', 'add', 'The Drowned Bell', '--date', '2026-12-20');
  assert.equal(s.code, 0, s.stderr);
  const notes = join(files, 'notes.md');
  await writeFile(notes, 'Open on the bell tower.');
  assert.equal((await bridge('session', 'notes', '2026-12-20', notes)).code, 0);
  assert.equal((await bridge('session', 'hold-line', 'The Drowned Bell', 'Before', 'the', 'tide')).code, 0);
  const map = join(files, 'BELL_TOWER_50grid.mp4');
  await writeFile(map, Buffer.alloc(1234));
  const scene = await bridge('session', 'scene', s.out.id, map, '--title', 'Bell tower', '--path', 'Coast', '--no-upload');
  assert.equal(scene.code, 0, scene.stderr);
  const [stored] = await doc('sessions');
  assert.equal(stored.notes, 'Open on the bell tower.');
  assert.equal(stored.holdLine, 'Before the tide');
  assert.deepEqual(
    { title: stored.scenes[0].title, key: stored.scenes[0].map.key, kind: stored.scenes[0].map.kind, path: stored.scenes[0].map.path },
    { title: 'Bell tower', key: 'bell_tower_50grid.mp4:1234', kind: 'video', path: 'Coast/BELL_TOWER_50grid.mp4' },
  );
  const bad = await bridge('session', 'add', 'X', '--date', '20 Dec');
  assert.equal(bad.code, 1);
});

test('a scene is ready to go: its map on the server and its grid saved', async (t) => {
  const { url, files, bridge, doc } = await setup(t);
  const s = await bridge('session', 'add', 'Night two');
  const field = join(files, 'Open Field.png');
  await writeFile(field, Buffer.concat([PNG, Buffer.alloc(3000, 1)]));
  const added = await bridge('session', 'scene', s.out.id, field, '--title', 'The field', '--grid', '70', '--grid-offset', '12,5', '--turn', '90');
  assert.equal(added.code, 0, added.stderr);
  const stored = added.out.scene.map.stored;
  assert.match(stored, /^[a-f0-9]{64}\.png$/);
  const bytes = Buffer.from(await (await fetch(`${url}/api/maps/${stored}`, { headers: { [KEY_HEADER]: KEY } })).arrayBuffer());
  assert.equal(bytes.length, 3000 + PNG.length);

  const preset = (await doc('presets'))[`open field.png:${3000 + PNG.length}`];
  assert.equal(preset.v, 2);
  assert.deepEqual([preset.grid.size, preset.grid.offsetX, preset.grid.offsetY, preset.grid.shape, preset.turn], [70, 12, 5, 'square', 90]);
  assert.equal((await bridge('map', 'show', field)).out.grid.size, 70);
  assert.equal((await bridge('map', 'grid', field, '--grid', '5')).code, 1, 'a cell under 8 px is refused');

  // A scene added without a copy gets one later, and the same bytes are stored once.
  const plain = await bridge('session', 'scene', s.out.id, field, '--no-upload');
  assert.equal(plain.out.scene.map.stored, undefined);
  const attached = await bridge('session', 'maps', 'Night two', field);
  assert.equal(attached.out[0].scenes, 2);
  assert.ok((await doc('sessions'))[0].scenes.every((sc) => sc.map.stored === stored));
  assert.equal((await bridge('maps', 'list')).out.length, 1);

  // Pruning keeps what a scene uses and deletes the rest.
  const other = join(files, 'Other.png');
  await writeFile(other, Buffer.concat([PNG, Buffer.alloc(10, 2)]));
  await bridge('session', 'maps', 'Night two', other);
  assert.equal((await bridge('maps', 'list')).out.length, 2);
  const pruned = await bridge('maps', 'prune');
  assert.equal(pruned.out.deleted.length, 1);
  assert.deepEqual((await bridge('maps', 'list')).out.map((m) => m.id), [stored]);
});

test('cast: a portrait is uploaded, linked to a session, and cleaned up on removal', async (t) => {
  const { url, files, bridge, doc } = await setup(t);
  await bridge('session', 'add', 'Night one');
  const picture = join(files, 'face.png');
  await writeFile(picture, PNG);
  const added = await bridge('cast', 'add', 'Old Tesk', '--picture', picture, '--line', 'Keeper of the bell', '--session', 'Night one');
  assert.equal(added.code, 0, added.stderr);
  assert.match(added.out.image, /^[a-f0-9]{64}\.png$/);
  assert.deepEqual((await doc('sessions'))[0].cast, [added.out.id]);
  const image = `${url}/api/media/${added.out.image}`;
  assert.equal((await fetch(image, { headers: { [KEY_HEADER]: KEY } })).status, 200);

  assert.equal((await bridge('cast', 'remove', 'old tesk')).code, 0);
  assert.deepEqual(await doc('cast'), []);
  assert.deepEqual((await doc('sessions'))[0].cast, []);
  assert.equal((await fetch(image, { headers: { [KEY_HEADER]: KEY } })).status, 404);

  const notImage = join(files, 'notes.txt');
  await writeFile(notImage, 'hello');
  const refused = await bridge('handout', 'add', 'Letter', '--image', notImage);
  assert.equal(refused.code, 1);
  assert.deepEqual(await doc('handouts'), null, 'nothing written when the image is refused');
});

test('a wrong key and a wrong session are refused plainly', async (t) => {
  const { url, bridge } = await setup(t);
  const wrong = await new Promise((resolve) =>
    execFile(process.execPath, [BRIDGE, 'status', '--url', url, '--json'], { env: { ...process.env, CHAOS_MAPS_KEY: 'nope' } }, (e, out) =>
      resolve({ code: e?.code ?? 0, out: JSON.parse(out) }),
    ),
  );
  assert.equal(wrong.code, 1);
  assert.match(wrong.out.error, /refused the DM key/);
  assert.doesNotMatch(JSON.stringify(wrong), /nope/, 'the key is never echoed');

  const status = await bridge('status');
  assert.equal(status.code, 0);
  assert.deepEqual(status.out.counts, { maps: 0, monsters: 0, party: 0, sessions: 0, cast: 0, handouts: 0 });

  const missing = await bridge('session', 'hold-line', 'Nowhere', 'text');
  assert.equal(missing.code, 1);
  assert.match(missing.out.error, /No session called "Nowhere"/);
});
