/**
 * `Loot/loot.md`: what the Iron Company has found, who carries it, and what became of it.
 *
 * **The archive is the source of record for who holds an item and its story; Aurora is the
 * source of record for its mechanics.** This module reads only the first.
 *
 * **A holder is read only where the file states one as fact**: the character headings under
 * *Assigned Items (Current Holders)*, and the Recipient column of the Prologue table. An
 * item in the stash has no holder, and nothing here guesses one from a note that says
 * "received from" or "for Orrin". The players divide loot themselves.
 *
 * A row whose name is in italics under a character (`*Dark Avenger* (Longsword, project)`)
 * is the file saying the item is *not* on that character: an unfinished project, or a
 * thing whose whereabouts are unrecorded. It gets no holder.
 *
 * Sections that are not items: *Party-Wide Passives* (they are boons, and `boons.md` is
 * their record), *Currency*, and *Pending / Outstanding Loot*, which is the archivist's
 * list of what is owed or undocumented. That last one is a working note and is kept for the
 * DM build only.
 *
 * Nothing here imports Angular.
 */

import { type Block, type MdSection, isMarked, plain, readMarkdown, splitParen } from './markdown';
import { normal } from './names';

export type Place = 'carried' | 'unrecorded' | 'stash' | 'retired' | 'prologue';

export interface LootEntry {
  /** The bold name, or the whole cell when nothing is bold. */
  name: string;
  /** The name with its qualifier: `Ember Lance (+2, Reach)`. */
  fullName: string;
  place: Place;
  /** Only where the file states it: a holder heading, or the Prologue's Recipient cell. */
  holder?: string;
  /** Where in the file: `Assigned Items › Col`, `Party Stash › Weapons`. */
  section: string;
  /** The H3 the row sits under, for the kind: `Weapons`, `Consumables`. */
  group?: string;
  notes?: string;
  /** True when the notes carry a DM mark: the notes are withheld from the player build. */
  notesDmOnly?: boolean;
  qty?: string;
  line: number;
}

export interface Loot {
  entries: LootEntry[];
  /** The *Party-Wide Passives* headings, to check against `boons.md`. */
  passives: string[];
  /** *Pending / Outstanding Loot*: the archivist's working list. DM build only. */
  pending: Block[];
}

export function parseLoot(markdown: string): Loot {
  const doc = readMarkdown(markdown);
  const loot: Loot = { entries: [], passives: [], pending: [] };

  let h2 = '';
  let h3 = '';
  for (const section of doc.sections) {
    if (section.level === 2) {
      h2 = section.heading;
      h3 = '';
    } else if (section.level === 3) h3 = section.heading;

    const top = h2.toLowerCase();
    if (/party-wide passives/.test(top)) {
      if (section.level === 3) loot.passives.push(plain(section.heading));
      continue;
    }
    if (/pending|outstanding/.test(top)) {
      loot.pending.push(...section.blocks.map((b) => ({ ...b, dmOnly: true })));
      continue;
    }
    readTables(section, h2, h3, loot);
  }
  return loot;
}

function readTables(section: MdSection, h2: string, h3: string, loot: Loot): void {
  const top = h2.toLowerCase();
  const place: Place | null = /assigned|current holders/.test(top)
    ? 'carried'
    : /stash/.test(top)
      ? 'stash'
      : /retired|deconstructed/.test(top)
        ? 'retired'
        : /prologue/.test(top)
          ? 'prologue'
          : null;
  if (!place) return;
  if (/currency/i.test(h3)) return;

  for (const block of section.blocks) {
    if (block.kind !== 'table') continue;
    const keys = block.head.map((h) => normal(plain(h)));
    const at = (re: RegExp) => keys.findIndex((k) => re.test(k));
    const itemCol = at(/^item$/);
    if (itemCol < 0) continue;
    const notesCol = at(/notes|status|fate|effect/);
    const qtyCol = at(/^qty$|^quantity$/);
    const recipientCol = at(/^recipient$/);

    for (const row of block.rows) {
      const cell = (i: number) => (i >= 0 ? (row[i] ?? '').trim() : '');
      const raw = cell(itemCol);
      if (!raw) continue;
      const { name, fullName, italic } = readName(raw);
      const notes = cell(notesCol);
      const holderHeading = place === 'carried' ? plain(h3) : '';
      const recipient = place === 'prologue' ? plain(cell(recipientCol)) : '';
      const notCarried = place === 'carried' && italic;
      loot.entries.push({
        name,
        fullName,
        place: notCarried ? 'unrecorded' : place,
        ...(holderHeading && !notCarried ? { holder: holderHeading } : {}),
        ...(recipient ? { holder: recipient } : {}),
        section: [shortSection(h2), plain(h3)].filter(Boolean).join(' › '),
        ...(h3 ? { group: plain(h3) } : {}),
        ...(notes ? { notes } : {}),
        ...(notes && isMarked(notes) ? { notesDmOnly: true } : {}),
        ...(cell(qtyCol) ? { qty: plain(cell(qtyCol)) } : {}),
        line: section.line,
      });
    }
  }
}

/** `Assigned Items (Current Holders)` → `Assigned Items`. */
function shortSection(h2: string): string {
  return plain(h2).replace(/\s*\(.*\)\s*$/, '').replace(/\s*\*.*$/, '').trim();
}

/**
 * `**Banner of the Gods** (War-Spear)` → name `Banner of the Gods`, full name with the
 * qualifier. `*Dark Avenger* (Longsword, project)` is italic: listed, not carried.
 */
export function readName(cell: string): { name: string; fullName: string; italic: boolean } {
  const bold = cell.match(/\*\*([^*]+)\*\*/);
  if (bold) {
    const rest = plain(cell.replace(bold[0], ''));
    const whole = bold[1].trim();
    // `**Ember Lance (+2, Reach)**`: the qualifier sits inside the bold too.
    const name = splitParen(whole).name || whole;
    return { name, fullName: rest ? `${whole} ${rest}` : whole, italic: false };
  }
  const italic = cell.trim().match(/^\*([^*]+)\*(.*)$/);
  if (italic) {
    const name = italic[1].trim();
    const rest = plain(italic[2]);
    return { name, fullName: rest ? `${name} ${rest}` : name, italic: true };
  }
  const flat = plain(cell);
  return { name: flat, fullName: flat, italic: false };
}

// ---- what a row says about the thing ----

export type Rarity = 'Common' | 'Uncommon' | 'Rare' | 'Very rare' | 'Legendary' | 'Artefact' | 'Unique';
export const RARITIES: readonly Rarity[] = ['Legendary', 'Unique', 'Artefact', 'Very rare', 'Rare', 'Uncommon', 'Common'];

/** Aurora's `Very Rare` and the archive's `Very rare` are the same thing. */
export function readRarity(text: string | undefined): Rarity | null {
  if (!text) return null;
  const m = text.match(/\b(very rare|legendary|uncommon|common|rare|artifact|artefact|unique)\b/i);
  if (!m) return null;
  const word = m[1].toLowerCase();
  if (word === 'very rare') return 'Very rare';
  if (word === 'artifact' || word === 'artefact') return 'Artefact';
  return (word[0].toUpperCase() + word.slice(1)) as Rarity;
}

/** The rarity a row states: in the name's parenthetical, or in the notes' first clause. */
export function lootRarity(entry: LootEntry): Rarity | null {
  const qualifier = entry.fullName.slice(entry.name.length);
  const firstClause = (entry.notes ? plain(entry.notes) : '').split(/[;.]/)[0];
  return readRarity(qualifier) ?? (firstClause.length <= 40 ? readRarity(firstClause) : null);
}

/** Whether a row says the item needs attunement: true, false, or null for silent. */
export function lootAttunement(entry: LootEntry): boolean | null {
  const notes = entry.notes ? plain(entry.notes) : '';
  if (/\bno attunement\b|\bdoes not count\b/i.test(notes)) return false;
  if (/\battune(?:d|ment)\b/i.test(notes)) return true;
  return null;
}
