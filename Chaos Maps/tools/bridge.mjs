#!/usr/bin/env node
// The Chaos Maps bridge: add monsters, the party, sessions, notes, scenes, cast and handouts
// to a running Chaos Maps from the command line, with no rebuild and no redeploy. An open
// app shows the change within a few seconds.
//
//   node tools/bridge.mjs help
//   npm run bridge -- monster add "Bog Raider.md"
//
// It talks to the server's data API (tools/serve.mjs), so it needs a Chaos Maps that keeps its
// data on the server: the Umbrel, or `serve.mjs` with DATA_DIR. The core (tools/bridge/ops.ts)
// uses the app's own stat block parser and readers, bundled here on the fly by esbuild.
//
// The DM key: CHAOS_MAPS_KEY, or --key-file / CHAOS_MAPS_KEY_FILE, or (for the Umbrel) read
// over this PC's SSH login from the app's data folder, into memory only. It is never printed.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_URL = 'http://umbrel.local:7401';
const DEFAULT_SSH = 'umbrel@umbrel.local';
const UMBREL_KEY_PATH = '~/umbrel/app-data/umbraxakar-chaos-maps/data/dm-key';

const HELP = `Chaos Maps bridge: add to Chaos Maps without rebuilding it.

  node tools/bridge.mjs <command> [options]      (or: npm run bridge -- <command>)

Status
  status                                  the server, the key, and what each document holds
  get <doc>                               a document as JSON: sessions presets cast handouts bestiary

The bestiary
  monster list
  monster show <name|id>
  monster add <file|-> [<file>...]        a stat block (markdown or plain text), a monster as
                                          JSON, or a .chaosbestiary.json export. "-" reads stdin.
      --replace                           overwrite a monster of the same name, keeping its id
      --dry-run                           show what would be added, change nothing
  monster remove <name|id>
  party list
  party set <name>...  |  party add <name>...  |  party remove <name>...

Sessions
  session list
  session show <name|id|yyyy-mm-dd>
  session add <name> [--date yyyy-mm-dd]
  session notes <session> <file|-> [--append]
  session hold-line <session> <text>
  session scene <session> <map file> [--title <title>] [--path <folder below the library>] [grid]
                                          copies the map to the Umbrel, so the scene opens
                                          without a library folder (--no-upload to skip)
  session maps <session> <map file>...    copy maps to the Umbrel for scenes that already
                                          show them (matched by name and size)

Maps and grids
  map grid <map file> --grid <px> [grid]  save a map's grid, as Measure the grid would
  map show <map file>                     the grid saved for a map
  maps list                               the maps stored on the Umbrel
  maps prune                              delete stored maps no scene uses any more

  [grid] options: --grid <cell size in the map's pixels>  --grid-offset <x>,<y>
                  --hex pointy|flat  --grid-angle <deg>  --grid-colour #rrggbb
                  --grid-opacity <0-1>  --turn 0|90|180|270

Cast and handouts
  cast list
  cast add <name> --picture <image> [--line <epithet>] [--session <session>]
  cast remove <name|id>
  handout list
  handout add <title> --image <image> [--session <session>]
  handout remove <title|id>

Options
  --url <url>          default: CHAOS_MAPS_URL, else ${DEFAULT_URL}
  --key-file <file>    the DM key in a file (CHAOS_MAPS_KEY_FILE); CHAOS_MAPS_KEY also works
  --ssh <user@host>    where to read the Umbrel's key over SSH (CHAOS_UMBREL_HOST), default ${DEFAULT_SSH}
  --json               machine-readable output
`;

// ------------------------------------------------------------------ setup

async function loadCore() {
  let esbuild;
  try {
    esbuild = await import('esbuild');
  } catch {
    fail('esbuild is missing. Run `npm install` in the Chaos Maps folder.');
  }
  const out = await esbuild.build({
    entryPoints: [join(HERE, 'bridge', 'ops.ts')],
    bundle: true,
    platform: 'neutral',
    format: 'esm',
    target: 'node24',
    write: false,
    logLevel: 'silent',
  });
  const code = out.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

function parseArgs(argv) {
  const flags = {};
  const args = [];
  const booleans = new Set(['json', 'replace', 'dry-run', 'append', 'help', 'no-upload']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [name, inline] = a.slice(2).split(/=(.*)/s, 2);
      if (booleans.has(name)) flags[name] = true;
      else if (inline !== undefined) flags[name] = inline;
      else if (i + 1 < argv.length) flags[name] = argv[++i];
      else fail(`--${name} needs a value.`);
    } else args.push(a);
  }
  return { flags, args };
}

function run(cmd, cmdArgs) {
  return new Promise((resolve, reject) =>
    execFile(cmd, cmdArgs, { timeout: 20_000, windowsHide: true }, (error, stdout) => (error ? reject(error) : resolve(stdout))),
  );
}

/** The DM key, from the environment, a file, or the Umbrel over SSH. Never printed. */
async function resolveKey(url, flags) {
  if (process.env.CHAOS_MAPS_KEY) return process.env.CHAOS_MAPS_KEY.trim();
  const file = flags['key-file'] ?? process.env.CHAOS_MAPS_KEY_FILE;
  if (file) {
    const key = (await readFile(file, 'utf8').catch(() => '')).trim();
    if (!key) fail(`No key in ${file}.`);
    return key;
  }
  const host = new URL(url).hostname;
  if (['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)) {
    fail('A local server needs its key: --key-file <DATA_DIR>/dm-key, or CHAOS_MAPS_KEY.');
  }
  const ssh = flags.ssh ?? process.env.CHAOS_UMBREL_HOST ?? DEFAULT_SSH;
  try {
    const key = String(await run('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', ssh, `cat ${UMBREL_KEY_PATH}`])).trim();
    if (key) return key;
  } catch {
    // Reported below, without the command's output.
  }
  fail(`Could not read the DM key over SSH from ${ssh}. Check that this PC can log in (the deploy uses the same login), or set CHAOS_MAPS_KEY.`);
}

async function readInput(source) {
  if (source === '-') {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf8');
  }
  return readFile(source, 'utf8').catch(() => fail(`Cannot read ${source}.`));
}

async function readImage(path) {
  if (!path) fail('Give the image with --picture or --image.');
  return new Uint8Array(await readFile(path).catch(() => fail(`Cannot read ${path}.`)));
}

async function hashFile(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

/** Copy a map to the Umbrel, streamed, unless the same bytes are already there. */
async function storeMap(client, path, size) {
  const hash = await hashFile(path);
  const existing = (await client.maps()).find((m) => m.id.startsWith(`${hash}.`));
  if (existing) return existing.id;
  return client.uploadMap(Readable.toWeb(createReadStream(path)), size);
}

async function mapFile(path) {
  const info = await stat(path).catch(() => null);
  if (!info?.isFile()) fail(`Cannot read ${path}.`);
  return { name: basename(path), size: info.size };
}

/** The grid options, or null when none were given. */
function gridChoice(flags) {
  const keys = ['grid', 'grid-offset', 'hex', 'grid-angle', 'grid-colour', 'grid-opacity', 'turn'];
  if (!keys.some((k) => flags[k] !== undefined)) return null;
  if (flags.grid === undefined) fail('Give the cell size with --grid <pixels>.');
  const number = (value, what) => {
    const n = Number(value);
    if (!Number.isFinite(n)) fail(`${what} must be a number.`);
    return n;
  };
  const choice = { size: number(flags.grid, '--grid') };
  if (flags['grid-offset'] !== undefined) {
    const [x, y] = String(flags['grid-offset']).split(',');
    choice.offsetX = number(x, '--grid-offset x');
    choice.offsetY = number(y ?? '0', '--grid-offset y');
  }
  if (flags.hex !== undefined) {
    if (!['pointy', 'flat'].includes(flags.hex)) fail('--hex is pointy or flat.');
    choice.shape = `hex-${flags.hex}`;
  }
  if (flags['grid-angle'] !== undefined) choice.angle = number(flags['grid-angle'], '--grid-angle');
  if (flags['grid-colour'] !== undefined) {
    if (!/^#[0-9a-f]{6}$/i.test(flags['grid-colour'])) fail('--grid-colour is #rrggbb.');
    choice.colour = flags['grid-colour'];
  }
  if (flags['grid-opacity'] !== undefined) choice.opacity = number(flags['grid-opacity'], '--grid-opacity');
  if (flags.turn !== undefined) {
    if (!['0', '90', '180', '270'].includes(String(flags.turn))) fail('--turn is 0, 90, 180 or 270.');
    choice.turn = Number(flags.turn);
  }
  return choice;
}

function gridLine(g) {
  const shape = g.grid.shape === 'square' ? 'square' : g.grid.shape.replace('hex-', 'hex, ') + ' top';
  return `${shape} grid, ${+g.grid.size.toFixed(3)} px cells, offset ${+g.grid.offsetX.toFixed(2)},${+g.grid.offsetY.toFixed(2)}${g.grid.angle ? `, ${g.grid.angle}°` : ''}${g.turn ? `, turned ${g.turn}°` : ''}`;
}

const megabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

class Exit extends Error {}
function fail(message) {
  throw new Exit(message);
}

// ------------------------------------------------------------------ output

let asJson = false;
function say(text, data) {
  if (asJson) process.stdout.write(`${JSON.stringify(data ?? { ok: true }, null, 2)}\n`);
  else process.stdout.write(`${text}\n`);
}

function describeMonster(core, m) {
  const lines = [`${m.name}${m.meta ? `, ${m.meta}` : ''}`, `  AC ${m.ac || '?'} · HP ${m.hp || '?'} · Speed ${m.speed || '?'} · CR ${m.cr || '?'} · Initiative ${core.signed(m.initiative)}`];
  const saves = Object.entries(m.saves).map(([k, v]) => `${k} ${core.signed(v)}`);
  if (saves.length) lines.push(`  Saves: ${saves.join(', ')}`);
  if (m.skills.length) lines.push(`  Skills: ${core.skillsText(m.skills)}`);
  for (const section of core.SECTION_ORDER) {
    const actions = m.actions.filter((a) => a.section === section);
    if (!actions.length) continue;
    lines.push(`  ${core.SECTION_TITLES[section]}`);
    for (const a of actions) {
      // The chips already carry the recharge and the uses.
      const chips = core.actionChips(m, a);
      lines.push(`    ${a.name}${chips.length ? `: ${chips.join(' · ')}` : ''}`);
    }
  }
  return lines.join('\n');
}

function sessionLine(s) {
  return `${s.date || '----------'}  ${s.name}  (${s.scenes.length} scenes, ${s.cast.length} cast, ${s.handouts.length} handouts)${s.archived ? ' archived' : ''}  id ${s.id}`;
}

// ------------------------------------------------------------------ commands

async function main(argv) {
  const { flags, args } = parseArgs(argv);
  asJson = !!flags.json;
  const [group, verb, ...rest] = args;
  if (!group || group === 'help' || flags.help) {
    process.stdout.write(HELP);
    return;
  }

  const core = await loadCore();
  const url = flags.url ?? process.env.CHAOS_MAPS_URL ?? DEFAULT_URL;
  let client;
  const connect = async () => {
    client ??= new core.Client(url, await resolveKey(url, flags));
    await client.health();
    return client;
  };
  const now = () => new Date();
  const need = (value, what) => value ?? fail(`Missing ${what}. See: node tools/bridge.mjs help`);

  try {
    switch (group) {
      case 'status': {
        const c = await connect();
        await c.auth();
        const revisions = await c.revisions();
        const read = async (n) => (await c.read(n)).value;
        const bestiary = core.readBestiary(await read('bestiary'));
        const sessions = core.readSessions(await read('sessions'));
        const maps = await c.maps().catch(() => []);
        const counts = {
          maps: maps.length,
          monsters: bestiary.monsters.length,
          party: bestiary.party.length,
          sessions: sessions.length,
          cast: core.readCast(await read('cast')).length,
          handouts: core.readHandouts(await read('handouts')).length,
        };
        say(
          `Chaos Maps at ${url}: the key works.\n` +
            `  ${counts.monsters} monsters, ${counts.party} in the party, ${counts.sessions} sessions, ${counts.cast} cast, ${counts.handouts} handouts.\n` +
            `  ${counts.maps} maps stored (${megabytes(maps.reduce((n, m) => n + m.size, 0))}).`,
          { url, counts, revisions },
        );
        return;
      }

      case 'get': {
        const name = need(verb, 'the document name');
        if (!core.DOC_NAMES.includes(name)) fail(`No document called ${name}. One of: ${core.DOC_NAMES.join(', ')}.`);
        const { value } = await (await connect()).read(name);
        process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
        return;
      }

      case 'monster':
      case 'monsters': {
        if (verb === 'list' || !verb) {
          const { monsters } = core.readBestiary((await (await connect()).read('bestiary')).value);
          const sorted = [...monsters].sort((a, b) => a.name.localeCompare(b.name));
          say(sorted.map((m) => `${m.name}  CR ${m.cr || '?'}  AC ${m.ac || '?'}  HP ${m.hp || '?'}  ${m.actions.length} actions  id ${m.id}`).join('\n') || 'The bestiary is empty.', sorted.map(({ id, name, cr, ac, hp }) => ({ id, name, cr, ac, hp })));
          return;
        }
        if (verb === 'show') {
          const { monsters } = core.readBestiary((await (await connect()).read('bestiary')).value);
          const m = core.findOne(monsters, need(rest.join(' ') || undefined, 'the monster'), (x) => x.name, 'monster');
          say(describeMonster(core, m), m);
          return;
        }
        if (verb === 'add') {
          if (!rest.length) fail('Give a stat block file, or - to read one from stdin.');
          const inputs = [];
          for (const source of rest) inputs.push(...core.readMonsterInput(await readInput(source), now()));
          const report = inputs.map(({ monster, warnings }) => `${describeMonster(core, monster)}${warnings.length ? `\n  To check: ${warnings.join(' ')}` : ''}`).join('\n\n');
          if (flags['dry-run']) {
            say(`Would add (nothing changed):\n\n${report}`, { dryRun: true, monsters: inputs });
            return;
          }
          const result = await (await connect()).change('bestiary', (doc) =>
            core.addMonsters(doc, inputs.map((i) => i.monster), !!flags.replace),
          );
          const names = (list) => list.map((m) => m.name).join(', ');
          say(
            `${report}\n\n${result.added.length ? `Added: ${names(result.added)}.` : ''}${result.replaced.length ? ` Replaced: ${names(result.replaced)}.` : ''}`.trim(),
            { ...result, warnings: inputs.map((i) => ({ name: i.monster.name, warnings: i.warnings })) },
          );
          return;
        }
        if (verb === 'remove') {
          const ref = need(rest.join(' ') || undefined, 'the monster');
          const gone = await (await connect()).change('bestiary', (doc) => core.removeMonster(doc, ref));
          say(`Removed ${gone.name}.`, { removed: gone });
          return;
        }
        break;
      }

      case 'party': {
        if (verb === 'list' || !verb) {
          const { party } = core.readBestiary((await (await connect()).read('bestiary')).value);
          say(party.map((p) => p.name).join('\n') || 'No party yet.', party);
          return;
        }
        if (['set', 'add', 'remove'].includes(verb)) {
          if (!rest.length) fail('Give at least one name.');
          const party = await (await connect()).change('bestiary', (doc) => core.changeParty(doc, verb, rest));
          say(`The party: ${party.map((p) => p.name).join(', ') || 'nobody'}.`, party);
          return;
        }
        break;
      }

      case 'session':
      case 'sessions': {
        const c = await connect();
        if (verb === 'list' || !verb) {
          const sessions = core.sortSessions(core.readSessions((await c.read('sessions')).value));
          say(sessions.map(sessionLine).join('\n') || 'No sessions yet.', sessions.map(({ id, name, date, archived }) => ({ id, name, date, archived })));
          return;
        }
        if (verb === 'show') {
          const s = core.findSession(core.readSessions((await c.read('sessions')).value), need(rest.join(' ') || undefined, 'the session'));
          const scenes = s.scenes.map((sc, i) => `  ${i + 1}. ${sc.title}  (${sc.map.path || sc.map.name}${sc.map.stored ? ', on the Umbrel' : ''})`);
          say([sessionLine(s), ...scenes, s.holdLine && `  Hold line: ${s.holdLine}`, s.notes && `  Notes:\n${s.notes.replace(/^/gm, '    ')}`].filter(Boolean).join('\n'), s);
          return;
        }
        if (verb === 'add') {
          const name = need(rest.join(' ') || undefined, 'the session name');
          const s = await c.change('sessions', (doc) => core.addSession(doc, name, flags.date ?? '', now()));
          say(`Added the session ${s.name}${s.date ? ` (${s.date})` : ''}. id ${s.id}`, s);
          return;
        }
        if (verb === 'notes') {
          const [ref, source] = rest;
          const text = (await readInput(need(source, 'the notes file, or -'))).trim();
          const s = await c.change('sessions', (doc) => core.editSession(doc, need(ref, 'the session'), now(), (x) => core.setNotes(x, text, !!flags.append)));
          say(`${flags.append ? 'Added to' : 'Set'} the notes of ${s.name}.`, s);
          return;
        }
        if (verb === 'hold-line') {
          const [ref, ...words] = rest;
          const s = await c.change('sessions', (doc) => core.editSession(doc, need(ref, 'the session'), now(), (x) => core.setHoldLine(x, words.join(' '))));
          say(`The hold line of ${s.name}: ${s.holdLine || '(none)'}`, s);
          return;
        }
        if (verb === 'scene') {
          const [ref, file] = rest;
          const choice = gridChoice(flags);
          const found = await mapFile(need(file, 'the map file'));
          // Check the session before copying anything.
          core.findSession(core.readSessions((await c.read('sessions')).value), need(ref, 'the session'));
          const stored = flags['no-upload'] ? undefined : await storeMap(c, file, found.size);
          const map = { ...found, folder: flags.path ?? '', stored };
          const s = await c.change('sessions', (doc) => core.editSession(doc, ref, now(), (x) => core.addScene(x, map, flags.title ?? '')));
          const scene = s.scenes.at(-1);
          const grid = choice ? await c.change('presets', (doc) => core.setGrid(doc, found, choice)) : null;
          say(
            `Added ${scene.title} to ${s.name} as scene ${s.scenes.length}.` +
              (stored ? ' The map is on the Umbrel, so it opens without a library folder.' : ' It finds the map in the library by name and size.') +
              (grid ? ` ${gridLine(grid)}.` : ''),
            { session: s.id, scene, grid },
          );
          return;
        }
        if (verb === 'maps') {
          const [ref, ...files] = rest;
          if (!files.length) fail('Give the map files.');
          core.findSession(core.readSessions((await c.read('sessions')).value), need(ref, 'the session'));
          const results = [];
          for (const file of files) {
            const found = await mapFile(file);
            const stored = await storeMap(c, file, found.size);
            let count = 0;
            await c.change('sessions', (doc) =>
              core.editSession(doc, ref, now(), (x) => {
                const r = core.attachStored(x, core.mapKey(found), stored);
                count = r.count;
                return r.session;
              }),
            );
            results.push({ name: found.name, stored, scenes: count });
          }
          say(results.map((r) => `${r.name}: ${r.scenes ? `on the Umbrel for ${r.scenes} scene${r.scenes > 1 ? 's' : ''}` : 'stored, but no scene in this session shows it'}`).join('\n'), results);
          return;
        }
        break;
      }

      case 'map': {
        const file = need(rest[0], 'the map file');
        const found = await mapFile(file);
        const c = await connect();
        if (verb === 'grid') {
          const choice = gridChoice(flags) ?? fail('Give the cell size with --grid <pixels>.');
          const grid = await c.change('presets', (doc) => core.setGrid(doc, found, choice));
          say(`${found.name}: ${gridLine(grid)}.`, grid);
          return;
        }
        if (verb === 'show') {
          const grid = core.gridOf((await c.read('presets')).value, found);
          say(grid ? `${found.name}: ${gridLine(grid)}.` : `${found.name} has no grid yet.`, grid);
          return;
        }
        break;
      }

      case 'maps': {
        const c = await connect();
        const maps = await c.maps();
        const used = core.storedInUse(core.readSessions((await c.read('sessions')).value));
        if (verb === 'list' || !verb) {
          say(maps.map((m) => `${m.id}  ${megabytes(m.size)}${used.has(m.id) ? '' : '  (no scene uses it)'}`).join('\n') || 'No maps stored.', maps.map((m) => ({ ...m, used: used.has(m.id) })));
          return;
        }
        if (verb === 'prune') {
          const unused = maps.filter((m) => !used.has(m.id));
          for (const m of unused) await c.deleteMap(m.id);
          say(`Deleted ${unused.length} stored map${unused.length === 1 ? '' : 's'} no scene uses (${megabytes(unused.reduce((n, m) => n + m.size, 0))}).`, { deleted: unused });
          return;
        }
        break;
      }

      case 'cast':
      case 'handout':
      case 'handouts': {
        const isCast = group === 'cast';
        const doc = isCast ? 'cast' : 'handouts';
        const reader = isCast ? core.readCast : core.readHandouts;
        const label = isCast ? (x) => x.name : (x) => x.title;
        const what = isCast ? 'cast member' : 'handout';
        const c = await connect();
        if (verb === 'list' || !verb) {
          const items = reader((await c.read(doc)).value);
          say(items.map((x) => `${label(x)}${isCast && x.line ? `, ${x.line}` : ''}  id ${x.id}`).join('\n') || `No ${doc} yet.`, items);
          return;
        }
        if (verb === 'add') {
          const name = need(rest.join(' ') || undefined, isCast ? 'the name' : 'the title');
          // Check the session first, so a typo does not leave an image behind.
          if (flags.session) core.findSession(core.readSessions((await c.read('sessions')).value), flags.session);
          const image = await c.upload(await readImage(isCast ? flags.picture : flags.image));
          const item = await c.change(doc, (value) =>
            isCast ? core.addCastMember(value, name, flags.line ?? '', image) : core.addHandout(value, name, image),
          );
          let into = '';
          if (flags.session) {
            const s = await c.change('sessions', (value) => core.editSession(value, flags.session, now(), (x) => core.linkTo(x, doc, item.id)));
            into = ` and put it in ${s.name}`;
          }
          say(`Added ${label(item)}${into}.`, item);
          return;
        }
        if (verb === 'remove') {
          const ref = need(rest.join(' ') || undefined, `the ${what}`);
          const gone = await c.change(doc, (value) => core.removeFrom(reader(value), ref, label, what));
          await c.change('sessions', (value) => core.unlinkEverywhere(value, doc, gone.id, now()));
          // The image goes too, unless something else still shows it.
          const used = core.mediaInUse(core.readCast((await c.read('cast')).value), core.readHandouts((await c.read('handouts')).value));
          if (!used.has(gone.image)) await c.deleteMedia(gone.image);
          say(`Removed ${label(gone)}.`, { removed: gone });
          return;
        }
        break;
      }
    }
    fail(`Unknown command: ${args.join(' ')}. See: node tools/bridge.mjs help`);
  } catch (error) {
    if (error instanceof core.BridgeError) fail(error.message);
    throw error;
  }
}

main(process.argv.slice(2)).catch((error) => {
  if (error instanceof Exit) {
    if (asJson) process.stdout.write(`${JSON.stringify({ ok: false, error: error.message })}\n`);
    else process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  } else {
    process.stderr.write(`${error?.stack ?? error}\n`);
    process.exitCode = 2;
  }
});
