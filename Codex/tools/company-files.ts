/**
 * The Company's own files: portraits and character sheets from the players' folder.
 *
 *   <CODEX_PLAYERS_FOLDER>/<Character>/…     one folder per character
 *   <CODEX_PLAYERS_FOLDER>/_Dead/<Character>/…
 *
 * Read only. A missing folder means no portraits and no sheets and a printed note, never a
 * failed build. Everything is written under `public/company/` (gitignored), which is
 * **cleared first on every run**: `public/` is copied wholesale into a build, so a DM-only
 * sheet left over from a DM build would otherwise ship in the player one.
 *
 *   company/portraits/<id>.jpg, company/portraits/full/<id>.jpg
 *   company/sheets/<id>/<file>
 *
 * Which file is which is decided in `src/app/archive/sheets.ts` (the sheets) and
 * `company-portraits.ts` (the pictures); this is the disk.
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { COMPANY_PORTRAITS, neverPublished } from '../src/app/archive/company-portraits';
import type { PlayerEntry } from '../src/app/archive/ledger';
import { words } from '../src/app/archive/names';
import { type SheetFile, type SheetRef, chooseSheets, fileName, readAuroraCharacter, servedName, sheetDmOnly } from '../src/app/archive/sheets';
import { writeThumbAndFull } from './portraits';

export const DEFAULT_PLAYERS_FOLDER = join(
  'C:',
  'Users',
  'Myrmidon',
  'Nextcloud',
  'Dungeons & Dragons',
  'Book of the Fallen Flight of Dragons',
  'Players',
);

export interface CompanyFiles {
  portraits: Record<string, { thumb: string; full: string }>;
  sheets: Record<string, SheetRef[]>;
  /** The Aurora element ids in each published Aurora file, for the cross-check. */
  auroraIds: Record<string, string[]>;
}

type Character = Pick<PlayerEntry, 'id' | 'name' | 'aliases' | 'runBy' | 'portrait'>;

export async function buildCompanyFiles(playersDir: string, characters: readonly Character[], outDir: string, audience: 'player' | 'dm'): Promise<CompanyFiles> {
  if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
  const files: CompanyFiles = { portraits: {}, sheets: {}, auroraIds: {} };

  console.log(`\nPlayers' folder: ${playersDir}`);
  if (!existsSync(playersDir)) {
    console.log('  Not found: the Company is built without portraits or character sheets.');
    return files;
  }

  // ---- which folder is whose ----
  const folders: string[] = [];
  for (const name of readdirSync(playersDir).sort()) {
    if (!isDir(join(playersDir, name))) continue;
    if (name === '_Dead') {
      for (const inner of readdirSync(join(playersDir, name)).sort()) if (isDir(join(playersDir, name, inner))) folders.push(`${name}/${inner}`);
    } else if (!name.startsWith('_')) folders.push(name);
  }
  const folderOf = new Map<string, string>();
  const unmatched: string[] = [];
  for (const folder of folders) {
    const own = new Set(words(folder.replace(/^_Dead\//, '')));
    const who = characters.filter((c) => [c.name, ...c.aliases].some((n) => words(n).some((w) => w.length > 2 && own.has(w))));
    if (who.length === 1 && !folderOf.has(who[0].id)) folderOf.set(who[0].id, folder);
    else unmatched.push(who.length ? `${folder} (${who.map((c) => c.name).join(', ')})` : folder);
  }
  if (unmatched.length) console.log(`  Folders matching no single character, not read: ${unmatched.join('; ')}`);

  // ---- portraits ----
  const portraitDir = join(outDir, 'portraits');
  mkdirSync(join(portraitDir, 'full'), { recursive: true });
  let portraitBytes = 0;
  const portraitNotes: string[] = [];
  for (const c of characters) {
    const entry = COMPANY_PORTRAITS[c.id];
    if (c.portrait) {
      portraitNotes.push(`${c.name}: the NPC record's portrait${entry ? ` (the players' folder entry ${entry} is not used)` : ''}`);
      continue;
    }
    if (!entry) {
      portraitNotes.push(`${c.name}: no portrait`);
      continue;
    }
    if (neverPublished(entry)) throw new Error(`COMPANY_PORTRAITS names a file that is never published: ${entry}`);
    const source = join(playersDir, ...entry.split('/'));
    if (!existsSync(source)) {
      portraitNotes.push(`${c.name}: MISSING ${entry}`);
      continue;
    }
    portraitBytes += await writeThumbAndFull(source, join(portraitDir, `${c.id}.jpg`), join(portraitDir, 'full', `${c.id}.jpg`));
    files.portraits[c.id] = { thumb: `company/portraits/${c.id}.jpg`, full: `company/portraits/full/${c.id}.jpg` };
    portraitNotes.push(`${c.name}: ${entry}`);
  }
  console.log(`  Portraits (${Object.keys(files.portraits).length} from the folder, ${(portraitBytes / 1024).toFixed(0)} kB):`);
  for (const n of portraitNotes) console.log(`    ${n}`);

  // ---- sheets ----
  let published = 0;
  let publishedBytes = 0;
  let withheldBytes = 0;
  console.log(`  Character sheets (${audience.toUpperCase()} build):`);
  for (const c of characters) {
    const folder = folderOf.get(c.id);
    if (!folder) {
      console.log(`    ${c.name}: no folder`);
      continue;
    }
    const found = collect(playersDir, folder);
    const nameWords = [c.name, ...c.aliases].flatMap(words);
    const { chosen, passedOver } = chooseSheets(found, nameWords);
    const refs: SheetRef[] = [];
    if (!chosen.length) console.log(`    ${c.name}: none`);
    for (const choice of chosen) {
      const f = choice.file;
      const dmOnly = sheetDmOnly(c.runBy, f);
      const served = servedName(fileName(f.path));
      const href = `company/sheets/${c.id}/${served}`;
      const level = choice.level !== undefined ? `level ${choice.level}${choice.levelFrom === 'file' ? ' (from the file)' : ''}` : 'no level';
      const label = `${c.name}, ${f.kind}: ${f.path} (${level}, ${f.modified}, ${(f.size / 1_048_576).toFixed(2)} MB)` +
        `${choice.fromBackup ? ' [from bck/: the only one of its kind]' : ''}`;
      if (dmOnly && audience === 'player') {
        withheldBytes += f.size;
        console.log(`    ${label} -- DM only (${dmOnly}): not written`);
        continue;
      }
      mkdirSync(join(outDir, 'sheets', c.id), { recursive: true });
      copyFileSync(join(playersDir, ...f.path.split('/')), join(outDir, 'sheets', c.id, served));
      published++;
      publishedBytes += f.size;
      refs.push({
        kind: f.kind,
        href,
        fileName: fileName(f.path),
        ...(choice.level !== undefined ? { level: choice.level } : {}),
        modified: f.modified,
        size: f.size,
        ...(dmOnly ? { dmOnly } : {}),
      });
      if (f.aurora && !dmOnly) files.auroraIds[c.id] = f.aurora.elementIds;
      console.log(`    ${label}${dmOnly ? ` -- DM only (${dmOnly})` : ''}`);
    }
    for (const p of passedOver) console.log(`      passed over ${p.path}: ${p.reason}`);
    if (refs.length) files.sheets[c.id] = refs;
  }
  console.log(
    `  ${published} sheet(s) written, ${(publishedBytes / 1_048_576).toFixed(1)} MB` +
      (withheldBytes ? `; ${(withheldBytes / 1_048_576).toFixed(1)} MB of DM-only sheets withheld from this build` : '') +
      '.',
  );
  return files;
}

/** Every PDF and Aurora file in a character's folder, with what the bytes say about it. */
function collect(playersDir: string, folder: string): SheetFile[] {
  const out: SheetFile[] = [];
  const walk = (rel: string) => {
    for (const name of readdirSync(join(playersDir, ...rel.split('/'))).sort()) {
      const path = `${rel}/${name}`;
      const abs = join(playersDir, ...path.split('/'));
      if (neverPublished(path)) continue;
      if (isDir(abs)) {
        walk(path);
        continue;
      }
      const lower = name.toLowerCase();
      if (!lower.endsWith('.pdf') && !lower.endsWith('.dnd5e')) continue;
      const info = statSync(abs);
      const base = { path, modified: localDate(info.mtime), size: info.size };
      const bytes = readFileSync(abs);
      if (lower.endsWith('.pdf')) {
        // A sheet Aurora prints is a fillable form; a backstory or a handout is not.
        out.push({ ...base, kind: 'pdf', isSheet: bytes.includes('/AcroForm') });
      } else {
        out.push({ ...base, kind: 'aurora', isSheet: true, aurora: readAuroraCharacter(bytes.toString('utf8')) });
      }
    }
  };
  walk(folder);
  return out;
}

/** The date as the DM's own file browser shows it, not in UTC. */
function localDate(d: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

function isDir(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}
