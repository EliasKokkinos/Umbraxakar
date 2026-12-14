/**
 * Builds the Codex's data from the campaign archive.
 *
 * Reads `NPC/npc-detailed.md`, parses it, cross-checks it against itself, and writes
 * two payloads: one for the players and one for the DM. The player payload is a
 * different file, not a flag on the same one, because the split has to survive being
 * served by a static web server that knows nothing about audiences.
 *
 * Run it from `Codex/`:
 *   npm run build:data
 *   npm run build:data -- "C:\\path\\to\\npc-detailed.md"
 *
 * It exits non-zero when the cross-check finds an error, so a deploy script can refuse
 * to ship a dossier that routes two people to one page. Review-level findings are
 * printed and do not fail the build; they need a person, not a gate.
 *
 * It then builds the Company, Items and Abilities pages the same way, from the archive's
 * `Players/` and `Loot/` and from Aurora's `core/*.xml` in this repo, and writes
 * `players.*.json`, `items.*.json` and `abilities.*.json`. Before writing, it searches the
 * player payloads for every DM-only string and exits non-zero if it finds one.
 *
 *   CODEX_ARCHIVE   the archive root (default: two folders above the dossier)
 *   CODEX_AURORA    the folder of Aurora XML (default: `core/` in this repo)
 *   CODEX_PLAYERS_FOLDER  the players' own folder of portraits and sheets (default: the
 *                   campaign's `Players/` in Nextcloud, beside the AI archive). Missing
 *                   means no portraits or sheets on the Company, never a failed build.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { projectFor } from '../src/app/dossier/audience';
import { buildPortraits, existingPortraits, nameIndex } from './portraits';
import { crossCheck, describeFindings } from '../src/app/dossier/consistency';
import { type NpcRecord, parseDossier } from '../src/app/dossier/dossier';
import { attachCompanyFiles, buildLedger } from '../src/app/archive/ledger';
import { DEFAULT_PLAYERS_FOLDER, buildCompanyFiles } from './company-files';
import { dmOnlyLedgerText, dmPayloads, leaks, toPlayer } from '../src/app/archive/publish';
import { readLedgerSources } from './ledger-sources';

const DEFAULT_DOSSIER = join(
  'C:',
  'Users',
  'Myrmidon',
  'Nextcloud',
  'Dungeons & Dragons',
  'Book of the Fallen Flight of Dragons',
  'AI Assisted Book of the Fallen',
  'NPC',
  'npc-detailed.md',
);

const OUT_DIR = resolve(__dirname, '..', '..', 'src', 'assets');
/** Aurora Builder's content, `core/` at the root of this repo. */
const AURORA_DIR = resolve(__dirname, '..', '..', '..', 'core');
/** Portraits are static files, so they live in `public/` and are served as-is. */
const PORTRAIT_DIR = resolve(__dirname, '..', '..', 'public', 'portraits');
/** The Company's own portraits and sheets, also served as-is. Cleared on every build. */
const COMPANY_DIR = resolve(__dirname, '..', '..', 'public', 'company');
/** The archive root, five folders up from the dossier the build was pointed at. */
const archiveRootOf = (dossierPath: string) => resolve(dossierPath, '..', '..', '..');
/** The folder the DM edits: `portraits/` beside `npc-detailed.md`. */
const overrideDirOf = (dossierPath: string) => resolve(dossierPath, '..', 'portraits');

async function main(): Promise<void> {
  // Flags and the path share argv, so take the first argument that is not a flag.
  // `--player` sitting in argv[2] was read as a dossier path until this was fixed.
  const given = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const source = resolve(given ?? process.env['CODEX_DOSSIER'] ?? DEFAULT_DOSSIER);

  let markdown: string;
  try {
    markdown = readFileSync(source, 'utf8');
  } catch {
    console.error(`Could not read the dossier at:\n  ${source}`);
    console.error('Pass a path as the first argument, or set CODEX_DOSSIER.');
    process.exit(2);
    return;
  }

  console.log(`Dossier: ${source}`);

  const dossier = parseDossier(markdown);
  const audience = buildAudience();

  // Portraits first: the records carry the published path, so the app never has to
  // guess whether a picture exists or probe for a 404 behind every monogram.
  const overrideDir = overrideDirOf(source);
  const portraits = process.argv.includes('--skip-portraits')
    ? {
        ...existingPortraits(PORTRAIT_DIR),
        written: 0,
        fromOverrides: 0,
        missing: [],
        rotated: [],
        turned: [],
        unmatched: [],
        withheld: [],
        bytes: 0,
      }
    : await buildPortraits(
        archiveRootOf(source),
        overrideDir,
        PORTRAIT_DIR,
        nameIndex(dossier.records),
        audience === 'dm',
      );

  for (const record of dossier.records) {
    const path = portraits.paths[record.id];
    if (path) record.portrait = path;
    const full = portraits.fullPaths[record.id];
    if (full) record.portraitFull = full;
    const gallery = portraits.galleries[record.id];
    if (gallery?.length) record.gallery = gallery;
  }

  const player = projectFor(dossier, 'player');
  const dm = projectFor(dossier, 'dm');

  // A player build writes only the pictures the player payload names. buildPortraits
  // withholds the DM-only gallery pictures, but it runs before the split and so also
  // wrote the portrait of everyone the party has not met; `public/` ships wholesale.
  if (audience === 'player') {
    const pruned = pruneUnnamed(PORTRAIT_DIR, 'portraits', JSON.stringify(player));
    if (pruned.length) console.log(`Portraits of records not in the player build, removed: ${pruned.join(', ')}`);
  }

  console.log(
    `Parsed ${dossier.records.length} records across ${dossier.tiers.length} tiers` +
      `, ${dossier.pointers.length} cross-reference row(s).`,
  );

  const withPortrait = dossier.records.filter((r) => r.portrait).length;
  console.log(
    `Portraits: ${withPortrait} of ${dossier.records.length} records` +
      (portraits.written
        ? `, ${portraits.written} written (${Math.round(portraits.bytes / 1024)} kB total).`
        : ' (reused).'),
  );
  const galleried = dossier.records.filter((r) => (r.gallery?.length ?? 0) > 1).length;
  if (galleried) console.log(`  ${galleried} record(s) have a gallery of more than one picture.`);
  console.log(`  Editable folder: ${overrideDir}`);
  if (portraits.fromOverrides) {
    console.log(`  ${portraits.fromOverrides} taken from it, overriding the curated map.`);
  }
  if (portraits.withheld.length) {
    console.log(
      `  ${portraits.withheld.length} DM-only picture(s) not written, because this is a player build:`,
    );
    for (const w of portraits.withheld) console.log(`    ${w}`);
  }
  if (portraits.unmatched.length) {
    console.log(`  ${portraits.unmatched.length} file(s) there match nobody — check the spelling:`);
    for (const u of portraits.unmatched) console.log(`    ${u}`);
  }
  if (portraits.turned.length) {
    console.log(`  ${portraits.turned.length} portrait(s) turned on purpose:`);
    for (const t of portraits.turned) console.log(`    ${t}`);
  }
  if (portraits.rotated.length) {
    console.log(`  ${portraits.rotated.length} source(s) carry an EXIF rotation that was ignored:`);
    for (const r of portraits.rotated) console.log(`    ${r}`);
  }
  if (portraits.missing.length) {
    console.log(`  ${portraits.missing.length} curated portrait(s) no longer on disk:`);
    for (const m of portraits.missing) console.log(`    ${m}`);
  }

  if (dossier.warnings.length) {
    console.log(`\n${dossier.warnings.length} parse warning(s):`);
    for (const w of dossier.warnings) console.log(`  [${w.kind}] line ${w.line}: ${w.message}`);
  }

  const findings = crossCheck(dossier);
  console.log(`\n${describeFindings(findings)}`);

  mkdirSync(OUT_DIR, { recursive: true });
  write(join(OUT_DIR, 'npcs.player.json'), player);
  write(join(OUT_DIR, 'npcs.dm.json'), dm);

  // `npcs.json` is the only data file `angular.json` copies into a build, which is what
  // keeps the invariant enforceable: a production image contains one payload and it is
  // whichever one was chosen here. Serving both and choosing in the browser would put
  // the DM's secrets on the wire for anyone who opens devtools.
  write(join(OUT_DIR, 'npcs.json'), audience === 'player' ? player : dm);
  console.log(`  npcs.json carries the ${audience.toUpperCase()} build.`);

  console.log(
    `\nPlayer build: ${player.counts.total} records` +
      ` (${player.counts.hiddenRecords} not yet met, ${player.counts.hiddenPassages} passage(s) withheld).`,
  );
  console.log(`DM build:     ${dm.counts.total} records.`);

  // ---- the Company, Items and Abilities ----
  const ledgerOk = await buildLedgerPayloads(source, dossier.records, player.records.map((r) => r.id), audience);

  const errors = findings.filter((f) => f.severity === 'error');
  if (!ledgerOk) {
    console.error('\nRefusing to call this a clean build: the player payload above would leak DM-only text.');
    process.exit(1);
  }
  if (errors.length) {
    console.error(`\nRefusing to call this a clean build: ${errors.length} error(s) above.`);
    process.exit(1);
  }
}

/**
 * Deletes every file under `dir` whose served path (`<prefix>/…`) the payload does not name.
 * Returns the served paths removed.
 */
function pruneUnnamed(dir: string, prefix: string, payload: string): string[] {
  const removed: string[] = [];
  const walk = (abs: string, rel: string) => {
    if (!existsSync(abs)) return;
    for (const name of readdirSync(abs)) {
      const path = join(abs, name);
      const served = `${rel}/${name}`;
      if (statSync(path).isDirectory()) walk(path, served);
      else if (!payload.includes(JSON.stringify(served))) {
        rmSync(path);
        removed.push(served);
      }
    }
  };
  walk(dir, prefix);
  return removed;
}

/**
 * Parses the Company's sources, joins them, writes both payloads and the chosen one, and
 * prints the cross-check. Returns false when the player payload would carry a secret.
 */
async function buildLedgerPayloads(
  dossierPath: string,
  npcs: NpcRecord[],
  metNpcIds: string[],
  audience: 'player' | 'dm',
): Promise<boolean> {
  const archiveRoot = resolve(process.env['CODEX_ARCHIVE'] ?? resolve(dossierPath, '..', '..'));
  const auroraDir = resolve(process.env['CODEX_AURORA'] ?? AURORA_DIR);
  console.log(`\nArchive: ${archiveRoot}`);
  console.log(`Aurora:  ${auroraDir}`);

  const { sources, report } = readLedgerSources(
    archiveRoot,
    auroraDir,
    npcs.map((r) => ({
      id: r.id,
      name: r.name,
      aliases: r.aliases,
      ...(r.portrait ? { portrait: r.portrait } : {}),
      ...(r.portraitFull ? { portraitFull: r.portraitFull } : {}),
    })),
  );
  console.log(`  Dossiers: ${report.dossiers.join(', ') || 'none'}`);
  if (report.skippedFolders.length) console.log(`  Character folders with no single dossier: ${report.skippedFolders.join(', ')}`);
  console.log(`  Aurora files: ${report.auroraFiles.length}`);

  const ledger = buildLedger(sources);
  const playersFolder = resolve(process.env['CODEX_PLAYERS_FOLDER'] ?? DEFAULT_PLAYERS_FOLDER);
  const companyFiles = await buildCompanyFiles(playersFolder, ledger.players, COMPANY_DIR, audience);
  attachCompanyFiles(ledger, companyFiles);
  // A player's own Aurora file is theirs to read, so it is published. But where it holds
  // something the Abilities or Items page withholds, the archive has not caught up with the
  // sheet (or the sheet is ahead of the table), and the DM should know.
  const withheldById = new Map<string, string>();
  for (const i of ledger.items) if (!i.found && i.aurora) withheldById.set(i.aurora.id, i.name);
  for (const a of ledger.abilities) if (!a.granted && a.aurora) withheldById.set(a.aurora.id, a.name);
  for (const [id, ids] of Object.entries(companyFiles.auroraIds)) {
    const names = [...new Set(ids.filter((x) => withheldById.has(x)).map((x) => withheldById.get(x)!))];
    const who = ledger.players.find((p) => p.id === id)?.name ?? id;
    if (names.length) console.log(`  [sheet-ahead] ${who}'s Aurora file has ${names.length} element(s) no archive source grants: ${names.join(', ')}.`);
  }
  const dm = dmPayloads(ledger);
  const met = new Set(metNpcIds);
  const player = toPlayer(dm, (id) => met.has(id));

  const counts = (name: string, p: { counts: { total: number; hiddenRecords: number; hiddenBlocks: number } }, d: { counts: { total: number } }) =>
    console.log(
      `  ${name.padEnd(10)} player ${String(p.counts.total).padStart(3)}` +
        ` (${p.counts.hiddenRecords} DM only, ${p.counts.hiddenBlocks} passage(s) withheld), DM ${d.counts.total}.`,
    );
  console.log(`\nThe Company, Items and Abilities:`);
  counts('Company', player.players, dm.players);
  counts('Items', player.items, dm.items);
  counts('Abilities', player.abilities, dm.abilities);
  if (ledger.pendingLoot.length) console.log(`  loot.md's Pending / Outstanding list (${ledger.pendingLoot.length} block(s)) is not published.`);

  if (ledger.findings.length) {
    const byKind = new Map<string, string[]>();
    for (const f of ledger.findings) byKind.set(f.kind, [...(byKind.get(f.kind) ?? []), f.message]);
    console.log(`\n${ledger.findings.length} finding(s) for review in the Company, Items and Abilities:`);
    for (const [kind, messages] of byKind) {
      console.log(`  [${kind}] ${messages.length}`);
      for (const m of messages) console.log(`    ${m}`);
    }
  } else console.log('\nNo findings in the Company, Items and Abilities.');

  const secrets = dmOnlyLedgerText(ledger);
  const leaked = (['players', 'items', 'abilities'] as const).flatMap((k) =>
    leaks(JSON.stringify(player[k]), secrets).map((s) => `${k}: ${s.slice(0, 90)}`),
  );
  if (leaked.length) {
    console.error(`\n${leaked.length} DM-only string(s) found in the player payloads:`);
    for (const l of leaked) console.error(`  ${l}`);
    return false;
  }
  console.log(`\nLeak check: ${secrets.length} DM-only string(s), none in the player payloads.`);

  for (const key of ['players', 'items', 'abilities'] as const) {
    write(join(OUT_DIR, `${key}.player.json`), player[key]);
    write(join(OUT_DIR, `${key}.dm.json`), dm[key]);
    write(join(OUT_DIR, `${key}.json`), audience === 'player' ? player[key] : dm[key]);
  }
  console.log(`  players.json, items.json and abilities.json carry the ${audience.toUpperCase()} build.`);
  return true;
}

function buildAudience(): 'player' | 'dm' {
  return process.argv.includes('--player') ? 'player' : 'dm';
}

function write(path: string, payload: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`  wrote ${path}`);
}

main().catch((cause) => {
  console.error(cause);
  process.exit(2);
});
