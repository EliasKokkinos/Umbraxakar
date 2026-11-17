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
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { projectFor } from '../src/app/dossier/audience';
import { buildPortraits, existingPortraits, nameIndex } from './portraits';
import { crossCheck, describeFindings } from '../src/app/dossier/consistency';
import { parseDossier } from '../src/app/dossier/dossier';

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
/** Portraits are static files, so they live in `public/` and are served as-is. */
const PORTRAIT_DIR = resolve(__dirname, '..', '..', 'public', 'portraits');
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

  const errors = findings.filter((f) => f.severity === 'error');
  if (errors.length) {
    console.error(`\nRefusing to call this a clean build: ${errors.length} error(s) above.`);
    process.exit(1);
  }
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
