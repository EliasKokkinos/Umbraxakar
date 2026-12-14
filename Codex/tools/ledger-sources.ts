/**
 * Reading the files behind the Company, Items and Abilities pages off the disk.
 *
 * The parsing is pure and lives in `src/app/archive/`; this is only the file system: which
 * folders, which files, and in what order. Every path is read, none is written.
 *
 *   <archive>/Players/_roster.md                    who plays whom; titles
 *   <archive>/Players/<Folder>/<dossier>.md         one per character, chosen by isDossierFile
 *   <archive>/Loot/loot.md, <archive>/Loot/boons.md
 *   <repo>/core/*.xml                               Aurora Builder's content
 *
 * Not read: `Players/_pending.md`, `Players/_downtime.md`, anything under `_Discord/`, the
 * play aids in the character folders, the PDFs, and everything under `DM/`.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { type AuroraFile, parseAuroraFile } from '../src/app/archive/aurora';
import { parseBoons } from '../src/app/archive/boons';
import { parseLoot } from '../src/app/archive/loot';
import { type PlayerDossier, isDossierFile, parsePlayerDossier, parseRoster } from '../src/app/archive/players';
import type { LedgerSources, NpcName } from '../src/app/archive/ledger';

export interface SourceReport {
  dossiers: string[];
  skippedFolders: string[];
  auroraFiles: string[];
}

export function readLedgerSources(archiveRoot: string, auroraDir: string, npcs: NpcName[]): { sources: LedgerSources; report: SourceReport } {
  const players = join(archiveRoot, 'Players');
  const roster = parseRoster(readText(join(players, '_roster.md')));

  const dossiers: { folder: string; dossier: PlayerDossier }[] = [];
  const skippedFolders: string[] = [];
  for (const folder of readdirSync(players).sort()) {
    const dir = join(players, folder);
    if (folder.startsWith('_') || !statSync(dir).isDirectory()) continue;
    const files = readdirSync(dir).filter((f) => isDossierFile(folder, f));
    if (files.length !== 1) {
      skippedFolders.push(files.length ? `${folder} (${files.length} candidate dossiers)` : folder);
      continue;
    }
    const rel = `Players/${folder}/${files[0]}`;
    dossiers.push({ folder, dossier: parsePlayerDossier(readText(join(dir, files[0])), rel) });
  }

  const loot = parseLoot(readText(join(archiveRoot, 'Loot', 'loot.md')));
  const boons = parseBoons(readText(join(archiveRoot, 'Loot', 'boons.md')));

  const aurora: AuroraFile[] = [];
  if (existsSync(auroraDir)) {
    for (const file of readdirSync(auroraDir).filter((f) => f.endsWith('.xml')).sort()) {
      aurora.push(parseAuroraFile(readText(join(auroraDir, file)), `core/${file}`));
    }
  }

  return {
    sources: { roster, dossiers, loot, boons, aurora, npcs },
    report: { dossiers: dossiers.map((d) => d.dossier.file), skippedFolders, auroraFiles: aurora.map((a) => `${a.file} ${a.version ?? ''}`.trim()) },
  };
}

function readText(path: string): string {
  return readFileSync(path, 'utf8');
}
