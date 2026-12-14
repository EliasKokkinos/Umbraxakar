// node --test tools/dist.check.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strayFiles } from './check-dist.mjs';

async function build(files, payloads) {
  const dir = await mkdtemp(join(tmpdir(), 'codex-dist-'));
  await mkdir(join(dir, 'assets'), { recursive: true });
  for (const [name, body] of Object.entries(payloads)) await writeFile(join(dir, 'assets', `${name}.json`), JSON.stringify(body));
  for (const f of files) {
    await mkdir(join(dir, ...f.split('/').slice(0, -1)), { recursive: true });
    await writeFile(join(dir, ...f.split('/')), 'x');
  }
  return dir;
}

test('a build whose files are all named by its payloads passes', async () => {
  const dir = await build(
    ['portraits/sable.jpg', 'portraits/full/sable.jpg', 'company/portraits/tessaly.jpg', 'company/sheets/tessaly/tessaly-9.pdf'],
    {
      npcs: { audience: 'player', records: [{ portrait: 'portraits/sable.jpg', portraitFull: 'portraits/full/sable.jpg' }] },
      players: { audience: 'player', records: [{ portrait: { thumb: 'company/portraits/tessaly.jpg' }, sheets: [{ href: 'company/sheets/tessaly/tessaly-9.pdf' }] }] },
    },
  );
  assert.deepEqual(strayFiles(dir), []);
});

test('a DM-only sheet or a withheld picture left in public/ is refused', async () => {
  const dir = await build(
    ['company/sheets/sable/sable-12.pdf', 'company/sheets/sable/sable.dnd5e', 'portraits/sable-2.jpg', 'portraits/full/sable-2.jpg', 'company/sheets/tessaly/tessaly-9.pdf'],
    { players: { audience: 'player', records: [{ sheets: [{ href: 'company/sheets/tessaly/tessaly-9.pdf' }] }] } },
  );
  assert.deepEqual(strayFiles(dir), [
    'company/sheets/sable/sable-12.pdf',
    'company/sheets/sable/sable.dnd5e',
    'portraits/full/sable-2.jpg',
    'portraits/sable-2.jpg',
  ]);
});

test('a path named only as part of a longer one does not count', async () => {
  const dir = await build(['company/sheets/t/t.pdf'], { players: { records: [{ href: 'company/sheets/t/t.pdf.bak' }] } });
  assert.deepEqual(strayFiles(dir), ['company/sheets/t/t.pdf']);
});
