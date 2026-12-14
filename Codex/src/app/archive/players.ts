/**
 * The Iron Company's characters: `Players/_roster.md` and the dossier in each character's
 * folder.
 *
 * **`_roster.md` is the table of record for who plays whom**, their divine titles and
 * whether they are still with the Company; the dossier (`Players/<Folder>/<name>.md`) is
 * the character's own record. Neither is copied: both are read at build time.
 *
 * What is *not* read, and why:
 *   - `_pending.md` is the DM's debt ledger of unanswered requests. It is the DM's working
 *     file, not a record of a character, and its contents are plans.
 *   - `_downtime.md` is the table's downtime rules, not a character.
 *   - The combat guides, spell notes and rules refreshers in a DM-run character's folder are
 *     the DM's play aids for running them at the table; they are not a dossier.
 *   - The PDFs are the authoritative mechanical sheets, but reading them needs a PDF tool
 *     the Umbrel build does not carry. The dossier names its sheet; that is enough here.
 *   - `_Discord/` is raw source material, never a source for the Codex.
 *
 * Nothing here imports Angular.
 */

import { type Block, type MdDoc, type MdSection, boldLead, plain, readMarkdown, splitParen } from './markdown';
import { normal, slug, words } from './names';

export type DivineTitle = 'Mortal Sword' | 'Shield Anvil' | 'Destriant' | 'High Priest';
export const DIVINE_TITLES: readonly DivineTitle[] = ['Mortal Sword', 'Shield Anvil', 'Destriant', 'High Priest'];

export interface RosterRow {
  /** `quill (Quentin)`, as the roster writes it. */
  player: string;
  /** The bold name in the Character cell, its own parenthetical removed: `Maud 7`. */
  name: string;
  /** Names the cell also gives: `MD 7` from `Maud 7 (MD 7)`. */
  aliases: string[];
  /** The rest of the Character cell: `(a soul in another's body)`. */
  note?: string;
  raceClass?: string;
  active: boolean;
  /** `Active`, or the Past Characters table's Fate cell. */
  status: string;
  line: number;
}

export interface TitleRow {
  character: string;
  titles: { title: DivineTitle; state: 'held' | 'pending' }[];
  god?: string;
}

export interface Roster {
  updated?: string;
  rows: RosterRow[];
  titles: TitleRow[];
  /** The `## Notes` bullets: `**Sable** — possibly …`. */
  notes: { name: string; text: string }[];
}

export interface PlayerDossier {
  /** Path relative to the archive root, for the page's source line. */
  file: string;
  title: string | null;
  meta: { label: string; value: string }[];
  sections: MdSection[];
  /** The preamble's blocks that are not meta lines. */
  preamble: Block[];
}

// ---- the roster ----

export function parseRoster(markdown: string): Roster {
  const doc = readMarkdown(markdown);
  const roster: Roster = { rows: [], titles: [], notes: [] };

  const updated = [...doc.preamble, ...doc.sections.flatMap((s) => s.blocks)]
    .filter((b) => b.kind === 'quote' || b.kind === 'p')
    .map((b) => (b.kind === 'p' || b.kind === 'quote' ? plain(b.text) : ''))
    .find((t) => /^Last updated/i.test(t));
  if (updated) roster.updated = updated.replace(/^Last updated:?\s*/i, '').replace(/\..*$/, '');

  let line = 0;
  for (const section of doc.sections) {
    line = section.line;
    const heading = section.heading.toLowerCase();
    for (const block of section.blocks) {
      if (block.kind === 'table') {
        const col = columns(block.head);
        if (/active players/.test(heading) && col('character') >= 0) {
          for (const row of block.rows) roster.rows.push(readRosterRow(row, col, true, line));
        } else if (/past characters/.test(heading) && col('character') >= 0) {
          for (const row of block.rows) roster.rows.push(readRosterRow(row, col, false, line));
        } else if (col('mortal sword') >= 0 && col('character') >= 0) {
          for (const row of block.rows) roster.titles.push(readTitleRow(row, col));
        }
      } else if (block.kind === 'list' && /^notes$/.test(heading)) {
        for (const item of block.items) {
          const lead = boldLead(item.text);
          if (lead) roster.notes.push({ name: lead.name, text: lead.rest.replace(/^[—–-]\s*/, '') });
        }
      }
    }
  }
  return roster;
}

/** A column's index by its header, case and spacing ignored; -1 when absent. */
function columns(head: string[]): (name: string) => number {
  const keys = head.map((h) => normal(plain(h)));
  return (name: string) => keys.indexOf(normal(name));
}

function readRosterRow(row: string[], col: (n: string) => number, active: boolean, line: number): RosterRow {
  const cell = (name: string) => (col(name) >= 0 ? (row[col(name)] ?? '').trim() : '');
  const character = cell('character');
  const bold = character.match(/\*\*([^*]+)\*\*/);
  const named = splitParen(bold ? bold[1] : character);
  const rest = bold ? plain(character.replace(bold[0], '')) : '';
  const status = active ? plain(cell('status')) || 'Active' : plain(cell('fate')) || 'Fallen';
  return {
    player: plain(cell('player')),
    name: named.name,
    aliases: named.paren ? [named.paren] : [],
    ...(rest ? { note: rest } : {}),
    // A dash in the cell is the roster saying "nothing recorded", not a race.
    ...(filled(plain(cell('race class'))) ? { raceClass: plain(cell('race class')) } : {}),
    active,
    status,
    line,
  };
}

function readTitleRow(row: string[], col: (n: string) => number): TitleRow {
  const cell = (name: string) => (col(name) >= 0 ? (row[col(name)] ?? '').trim() : '');
  const titles: TitleRow['titles'] = [];
  for (const title of DIVINE_TITLES) {
    const value = cell(title);
    if (/✓|\byes\b/i.test(value)) titles.push({ title, state: 'held' });
    else if (/pending/i.test(value)) titles.push({ title, state: 'pending' });
  }
  const god = plain(cell('god'));
  return { character: plain(cell('character')), titles, ...(god && god !== '—' ? { god } : {}) };
}

// ---- a character's dossier ----

export function parsePlayerDossier(markdown: string, file: string): PlayerDossier {
  const doc: MdDoc = readMarkdown(markdown);
  const meta: PlayerDossier['meta'] = [];
  const preamble: Block[] = [];
  for (const block of doc.preamble) {
    const pairs = block.kind === 'p' && !block.dmOnly ? metaPairs(block.text) : null;
    if (pairs) meta.push(...pairs);
    else preamble.push(block);
  }
  return { file, title: doc.title, meta, sections: doc.sections, preamble };
}

/** `**Player:** quill | **Race/Class:** Human Lantern Cleric` → pairs, or null if any line is not meta. */
function metaPairs(text: string): { label: string; value: string }[] | null {
  const pairs: { label: string; value: string }[] = [];
  for (const line of text.split('\n')) {
    for (const piece of line.split(/\s+\|\s+/)) {
      const lead = boldLead(piece.trim());
      if (!lead || !lead.rest) return null;
      pairs.push({ label: lead.name, value: lead.rest });
    }
  }
  return pairs.length ? pairs : null;
}

/**
 * Which file in a character's folder is the dossier. The folder holds play aids too
 * (`johanna-combat-guide.md`, `healing-spells.md`); the dossier is the one whose file name
 * is made only of the folder's own words: `Brightwater-Tessaly/tessaly-brightwater.md`, `Orrin/orrin.md`.
 */
export function isDossierFile(folder: string, fileName: string): boolean {
  if (!/\.md$/i.test(fileName)) return false;
  const own = new Set(words(folder));
  const stem = words(fileName.replace(/\.md$/i, ''));
  return stem.length > 0 && stem.every((w) => own.has(w));
}

/** Does a character folder belong to this roster row? Any shared word of the name will do. */
export function folderMatches(folder: string, row: RosterRow): boolean {
  const own = new Set(words(folder));
  return [row.name, ...row.aliases].some((n) => words(n).some((w) => w.length > 2 && own.has(w)));
}

/** The names a character answers to, for resolving a holder heading like `Orrin (Varos)`. */
export function characterNames(row: RosterRow, dossier?: PlayerDossier): string[] {
  const names = new Set<string>();
  const add = (n: string | undefined) => {
    const t = n?.trim();
    if (t) names.add(t);
  };
  add(row.name);
  row.aliases.forEach(add);
  for (const part of row.name.split(/\s*\/\s*/)) add(part);
  if (dossier?.title) {
    const { name, paren } = splitParen(dossier.title);
    add(name);
    // `Orrin (Varos)` names him; `Orrin (as Hask)` and `Orrin (formerly Hask)` name someone
    // he is not, or no longer is, who may have a roster row of their own.
    if (paren && !/^(?:as|formerly|né|nee|née)\b/i.test(paren)) add(paren);
  }
  return [...names];
}

export function playerId(row: RosterRow): string {
  return slug(row.name);
}

/** The handle before a parenthetical: `quill (Quentin)` → `quill`. */
export function handleOf(player: string): string {
  return plain(player).replace(/\s*\(.*$/, '').trim();
}

function filled(value: string): boolean {
  return !!value && !/^[—–-]+$/.test(value.trim());
}
