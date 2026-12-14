/**
 * The Company, its items and its abilities: the archive and Aurora joined, without a copy.
 *
 * **Which source records which fact:**
 *
 *   - `Players/_roster.md` — who plays whom, whether they are still with the Company, and
 *     the divine titles. `Players/<Folder>/<name>.md` — the character's own record.
 *   - `Loot/loot.md` — that an item was found, who carries it (only where the file says so)
 *     and its story. `Loot/boons.md` — that a boon was granted, to whom, when, and its story.
 *   - Aurora's `core/*.xml` — the mechanics, and nothing else.
 *
 * So an item is published to the players only when `loot.md` records it, and an ability
 * only when the archive grants it: `boons.md`, a player dossier naming it, a divine title
 * the roster gives someone, or an Aurora `<grant>` from something already granted (a
 * title's gift grants a subclass feature; a found suit of armour grants its feat). **Aurora alone never publishes anything**: an element no archive record names is
 * the DM's, kept for the DM build and reported by the cross-check, because Aurora holds
 * things the party has not found yet.
 *
 * Joins are by name (`names.ts`). Nothing is corrected here: a name that does not join is a
 * finding for the DM, to be fixed in the archive or the XML.
 *
 * The output is the **DM payload**. `publish.ts` derives the player payload from it.
 * Nothing here imports Angular.
 */

import {
  type AuroraElement,
  type AuroraFile,
  type AuroraView,
  auroraView,
  classOf,
  setterValue,
} from './aurora';
import type { BoonEntry, BoonScope } from './boons';
import { type Loot, type LootEntry, type Place, type Rarity, lootAttunement, lootRarity, readRarity } from './loot';
import { type Block, type MdSection, blockTexts, boldLead, plain, splitParen } from './markdown';
import { IdPool, bestMatch, normal, words } from './names';
import type { SheetRef } from './sheets';
import {
  type DivineTitle,
  type PlayerDossier,
  type Roster,
  type RosterRow,
  characterNames,
  folderMatches,
  handleOf,
  playerId,
} from './players';

// ---- what the pages are given ----

export interface Ref {
  id: string;
  name: string;
}

export interface LedgerSection {
  heading: string;
  level: number;
  blocks: Block[];
  dmOnly?: boolean;
}

export interface PlayerEntry {
  id: string;
  name: string;
  aliases: string[];
  /** The dossier's own heading, where it says more than the roster: `Tessaly Brightwater`. */
  fullName?: string;
  /** As the roster writes it: `quill (Quentin)`. */
  player: string;
  runBy: 'player' | 'dm';
  raceClass?: string;
  active: boolean;
  /** `Active`, or the roster's Fate cell. */
  status: string;
  /** The rest of the roster's Character cell. */
  note?: string;
  titles: { title: DivineTitle; state: 'held' | 'pending' }[];
  god?: string;
  /** The roster's `## Notes` about this character, verbatim. */
  rosterNotes: string[];
  meta: { label: string; value: string }[];
  preamble: Block[];
  sections: LedgerSection[];
  /** The dossier's path in the archive, when the character has one. */
  file?: string;
  /** Their entry in the NPC roster, where they have one. */
  npc?: Ref;
  /**
   * Their picture: the NPC record's where they have one (the same face across the Codex),
   * otherwise the one curated from the players' own folder.
   */
  portrait?: Portrait;
  /** The latest character sheets, PDF and Aurora; the DM payload flags the DM's. */
  sheets: SheetRef[];
  items: Ref[];
  abilities: Ref[];
  /** NPCs the record names, linked to the roster. */
  people: Ref[];
  /** Blocks this audience is not being shown. 0 in the DM payload. */
  withheld: number;
}

export type ItemKind = 'Weapon' | 'Armour' | 'Shield' | 'Ring' | 'Wondrous item' | 'Book or scroll' | 'Consumable' | 'Artefact' | 'Companion';
export const ITEM_KINDS: readonly ItemKind[] = ['Weapon', 'Armour', 'Shield', 'Ring', 'Wondrous item', 'Book or scroll', 'Consumable', 'Artefact', 'Companion'];

export interface ItemEntry {
  id: string;
  name: string;
  fullName: string;
  kind: ItemKind;
  rarity: Rarity | null;
  attunement: boolean | null;
  /** `aurora`: in Aurora and nowhere in the archive. DM payload only. */
  place: Place | 'aurora';
  /** Only where `loot.md` states it. */
  holder?: { name: string; id?: string };
  section?: string;
  notes?: string;
  notesDmOnly?: boolean;
  qty?: string;
  aurora?: AuroraView;
  /** Recorded in `loot.md`. False only in the DM payload. */
  found: boolean;
  /** Abilities its Aurora element grants. */
  grants: Ref[];
  people: Ref[];
  withheld: number;
}

export type AbilityKind = 'Boon' | 'Supernatural gift' | 'Divine title' | 'Feat' | 'Spell' | 'Subclass' | 'Subclass feature';
export const ABILITY_KINDS: readonly AbilityKind[] = ['Boon', 'Supernatural gift', 'Divine title', 'Feat', 'Spell', 'Subclass', 'Subclass feature'];

export interface AbilityHolder {
  name: string;
  id?: string;
  /** A title the roster marks *Pending*. */
  pending?: boolean;
}

export interface AbilityEntry {
  id: string;
  name: string;
  kind: AbilityKind;
  /** Where `boons.md` files it, or `aurora` for an entry only Aurora carries. */
  scope: BoonScope | 'aurora';
  when?: string;
  holders: AbilityHolder[];
  blocks: Block[];
  parts: { name: string; text: string; aurora?: AuroraView }[];
  aurora?: AuroraView;
  /** Granted by the archive. False only in the DM payload. */
  granted: boolean;
  grantedBy: (Ref & { page: 'items' | 'abilities' })[];
  partOf?: Ref;
  features: Ref[];
  /** A spell's level, or the class level a subclass feature arrives at. */
  level?: number;
  people: Ref[];
  withheld: number;
}

export type LedgerAudience = 'player' | 'dm';

export interface LedgerPayload<T> {
  audience: LedgerAudience;
  builtAt: string;
  records: T[];
  counts: { total: number; hiddenRecords: number; hiddenBlocks: number };
}

export interface LedgerFinding {
  kind:
    | 'loot-without-aurora'
    | 'boon-without-aurora'
    | 'aurora-without-archive'
    | 'name-differs'
    | 'ambiguous-join'
    | 'rarity-differs'
    | 'attunement-differs'
    | 'duplicate-loot'
    | 'unresolved-holder'
    | 'dossier-equipment'
    | 'roster-dossier'
    | 'no-dossier'
    | 'passive-not-in-boons'
    | 'duplicate-aurora-id';
  severity: 'review';
  message: string;
}

export interface NpcName {
  id: string;
  name: string;
  aliases: string[];
  portrait?: string;
  portraitFull?: string;
}

export interface Portrait {
  thumb: string;
  full: string;
  /** Where it came from: an NPC record's picture is shown only where that record is. */
  from: 'npc' | 'players';
}

export interface LedgerSources {
  roster: Roster;
  dossiers: { folder: string; dossier: PlayerDossier }[];
  loot: Loot;
  boons: BoonEntry[];
  aurora: AuroraFile[];
  npcs: NpcName[];
}

export interface Ledger {
  players: PlayerEntry[];
  items: ItemEntry[];
  abilities: AbilityEntry[];
  /** `loot.md`'s *Pending / Outstanding Loot*: DM only, never published to the players. */
  pendingLoot: Block[];
  findings: LedgerFinding[];
}

// ---- the join ----

export function buildLedger(src: LedgerSources): Ledger {
  const findings: LedgerFinding[] = [];
  const find = (kind: LedgerFinding['kind'], message: string) => findings.push({ kind, severity: 'review', message });

  // Aurora, by id and by page.
  const elements = src.aurora.flatMap((f) => f.elements);
  const byId = new Map<string, AuroraElement>();
  for (const el of elements) {
    if (byId.has(el.id)) find('duplicate-aurora-id', `${el.id} is defined twice in Aurora (${byId.get(el.id)!.file} and ${el.file}).`);
    else byId.set(el.id, el);
  }
  const itemEls = elements.filter((e) => classOf(e) === 'item');
  const abilityEls = elements.filter((e) => classOf(e) === 'ability');
  const consumed = new Set<string>();
  const view = (el: AuroraElement) => auroraView(el, byId);

  // ---- characters ----
  const dossierOf = new Map<string, PlayerDossier>();
  const players = src.roster.rows.map((row) => readPlayer(row, src, find, dossierOf));
  const resolve = characterResolver(players);
  const npcByName = npcResolver(src.npcs);

  // ---- items: loot.md first, then whatever Aurora holds that the archive does not ----
  const itemIds = new IdPool();
  const items: ItemEntry[] = [];
  const seenNames = new Map<string, LootEntry>();
  for (const entry of src.loot.entries) {
    // The full name: `Tide Ring (Ebb)` and `Tide Ring (Flood)` are two rings.
    const key = normal(entry.fullName);
    const earlier = seenNames.get(key);
    if (earlier) {
      find('duplicate-loot', `loot.md lists "${entry.fullName}" twice: under ${earlier.section} and under ${entry.section}.`);
    } else seenNames.set(key, entry);

    const match = bestMatch(entry.fullName, itemEls, (e) => e.name);
    let el: AuroraElement | undefined;
    if (match.kind === 'one') {
      el = match.value;
      consumed.add(el.id);
      if (match.score === 1 || match.score === 3) {
        find('name-differs', `loot.md "${entry.fullName}" joined to Aurora "${el.name}" (${el.file}); the names differ.`);
      }
    } else if (match.kind === 'ambiguous') {
      find('ambiguous-join', `loot.md "${entry.fullName}" could be any of ${match.values.map((v) => `"${v.name}"`).join(', ')} in Aurora; none was joined.`);
    } else if (entry.place !== 'prologue') {
      find('loot-without-aurora', `loot.md "${entry.fullName}" (${entry.section}) has no Aurora element.`);
    }

    const lootRare = lootRarity(entry);
    const auroraRare = el ? readRarity(setterValue(el, 'rarity')) : null;
    if (el && lootRare && auroraRare && lootRare !== auroraRare) {
      find('rarity-differs', `"${entry.name}" is ${lootRare} in loot.md and ${auroraRare} in Aurora (${el.file}).`);
    }
    const lootTune = lootAttunement(entry);
    const auroraTune = el ? setterValue(el, 'attunement') === 'true' : null;
    if (el && lootTune === false && auroraTune) {
      find('attunement-differs', `"${entry.name}" needs no attunement in loot.md but requires it in Aurora (${el.file}).`);
    }

    // The Prologue's Recipient column is a holder the file states too; link it when it is a character.
    const holderId = entry.holder && (entry.place === 'carried' || entry.place === 'prologue') ? resolve(entry.holder) : undefined;
    if (entry.place === 'carried' && entry.holder && !holderId) {
      find('unresolved-holder', `loot.md holder "${entry.holder}" is not a character in _roster.md.`);
    }

    items.push({
      id: itemIds.claim(entry.name, entry.fullName),
      name: entry.name,
      fullName: entry.fullName,
      kind: el ? auroraKind(el) ?? lootKind(entry) : lootKind(entry),
      rarity: auroraRare ?? lootRare,
      attunement: el ? auroraTune : lootTune,
      place: entry.place,
      ...(entry.holder ? { holder: { name: entry.holder, ...(holderId ? { id: holderId } : {}) } } : {}),
      section: entry.section,
      ...(entry.notes ? { notes: entry.notes } : {}),
      ...(entry.notesDmOnly ? { notesDmOnly: true } : {}),
      ...(entry.qty ? { qty: entry.qty } : {}),
      ...(el ? { aurora: view(el) } : {}),
      found: true,
      grants: [],
      people: entry.notes && !entry.notesDmOnly ? npcByName([entry.notes]) : [],
      withheld: 0,
    });
  }

  // ---- abilities: boons.md first ----
  const abilityIds = new IdPool();
  const abilities: AbilityEntry[] = [];
  /** Aurora id → the ability entry that carries it, for following grants. */
  const carrier = new Map<string, AbilityEntry>();

  for (const boon of src.boons) {
    let match = bestMatch(boon.name, abilityEls, (e) => e.name);
    if (match.kind === 'none') match = bestMatch(boon.name, itemEls.filter((e) => !consumed.has(e.id)), (e) => e.name);
    let el: AuroraElement | undefined;
    if (match.kind === 'one') {
      el = match.value;
      if (match.score === 1 || match.score === 3) find('name-differs', `boons.md "${boon.name}" joined to Aurora "${el.name}" (${el.file}); the names differ.`);
    } else if (match.kind === 'ambiguous') {
      find('ambiguous-join', `boons.md "${boon.name}" could be any of ${match.values.map((v) => `"${v.name}"`).join(', ')}; none was joined.`);
    }

    const partEls: AuroraElement[] = [];
    const parts: AbilityEntry['parts'] = boon.parts.map((part) => {
      const pm = bestMatch(part.name, abilityEls, (e) => e.name);
      if (pm.kind !== 'one') return { ...part };
      consumed.add(pm.value.id);
      partEls.push(pm.value);
      return { ...part, aurora: view(pm.value) };
    });

    if (el) consumed.add(el.id);
    else if (!partEls.length && boon.scope !== 'legacy') {
      find('boon-without-aurora', `boons.md "${boon.name}"${boon.holder ? ` (${boon.holder})` : ''} has no Aurora element.`);
    }

    const holders: AbilityHolder[] = [];
    if (boon.scope === 'party') holders.push({ name: 'The Iron Company' });
    else if (boon.holder) {
      // A legacy boon's holder is a past character, who has a roster row too.
      const id = boon.scope === 'individual' || boon.scope === 'legacy' ? resolve(boon.holder) : undefined;
      if (boon.scope === 'individual' && !id) find('unresolved-holder', `boons.md holder "${boon.holder}" is not a character in _roster.md.`);
      holders.push({ name: boon.holder.replace(/\s*\([^)]*\)\s*$/, ''), ...(id ? { id } : {}) });
    }

    const kind: AbilityKind = el && classOf(el) === 'ability' ? abilityKind(el) : 'Boon';
    const entry: AbilityEntry = {
      id: abilityIds.claim(boon.name, `${boon.name} ${boon.holder ?? ''}`),
      name: boon.name,
      kind,
      scope: boon.scope,
      ...(boon.when ? { when: boon.when } : {}),
      holders,
      blocks: boon.blocks,
      parts,
      ...(el ? { aurora: view(el) } : {}),
      granted: true,
      grantedBy: [],
      features: [],
      ...(el ? levelOf(el) : {}),
      people: npcByName(boon.blocks.filter((b) => !b.dmOnly).flatMap(blockTexts)),
      withheld: 0,
    };
    abilities.push(entry);
    if (el) carrier.set(el.id, entry);
    for (const part of partEls) carrier.set(part.id, entry);
  }

  // Aurora items no archive record names: DM payload only.
  for (const el of itemEls) {
    if (consumed.has(el.id)) continue;
    find('aurora-without-archive', `Aurora item "${el.name}" (${el.file}) is not in loot.md; it stays in the DM build.`);
    items.push({
      id: itemIds.claim(el.name),
      name: el.name,
      fullName: el.name,
      kind: auroraKind(el) ?? keywordKind(el.name),
      rarity: readRarity(setterValue(el, 'rarity')),
      attunement: setterValue(el, 'attunement') === 'true',
      place: 'aurora',
      aurora: view(el),
      found: false,
      grants: [],
      people: [],
      withheld: 0,
    });
  }

  // Aurora abilities no boon carries get their own entries; whether they are granted comes next.
  for (const el of abilityEls) {
    if (consumed.has(el.id) || carrier.has(el.id)) continue;
    const kind = abilityKind(el);
    const entry: AbilityEntry = {
      id: abilityIds.claim(el.name, `${el.name} ${kind}`),
      name: el.name,
      kind,
      scope: 'aurora',
      holders: [],
      blocks: [],
      parts: [],
      aurora: view(el),
      granted: false,
      grantedBy: [],
      features: [],
      ...levelOf(el),
      people: [],
      withheld: 0,
    };
    abilities.push(entry);
    carrier.set(el.id, entry);
  }

  // Divine titles: granted to whoever the roster gives them to.
  for (const entry of abilities) {
    if (entry.kind !== 'Divine title') continue;
    const title = DIVINE_TITLE_NAMES.find((t) => normal(t) === normal(entry.aurora?.name ?? entry.name));
    if (!title) continue;
    for (const p of players) {
      const held = p.titles.find((t) => t.title === title);
      if (held) addHolder(entry, { name: p.name, id: p.id, ...(held.state === 'pending' ? { pending: true } : {}) });
    }
    // A title the roster marks *Pending* is not granted yet; it waits on the DM.
    if (entry.holders.some((h) => !h.pending)) entry.granted = true;
  }

  // A dossier that names an Aurora ability grants it to that character.
  for (const p of players) {
    const dossier = dossierOf.get(p.id);
    if (!dossier) continue;
    for (const name of dossierNames(dossier)) {
      const m = bestMatch(name, abilityEls, (e) => e.name);
      if (m.kind !== 'one') continue;
      const entry = carrier.get(m.value.id);
      if (!entry) continue;
      entry.granted = true;
      if (entry.scope !== 'party') addHolder(entry, { name: p.name, id: p.id });
    }
  }

  // Follow Aurora's grants from everything granted or found, until nothing changes.
  const followFrom = (sourceEl: AuroraElement, from: Ref & { page: 'items' | 'abilities' }, holders: AbilityHolder[], live: boolean) => {
    let changed = false;
    for (const grant of sourceEl.grants) {
      const target = carrier.get(grant.id);
      if (!target || target.id === from.id) continue;
      if (!target.grantedBy.some((g) => g.id === from.id && g.page === from.page)) {
        target.grantedBy.push(from);
        if (grant.level !== undefined && target.level === undefined) target.level = grant.level;
      }
      if (from.page === 'abilities' && (target.kind === 'Subclass feature' || target.kind === 'Spell')) {
        const source = abilities.find((a) => a.id === from.id);
        if (source && (source.kind === 'Subclass' || source.kind === 'Subclass feature')) {
          const root = source.kind === 'Subclass' ? { id: source.id, name: source.name } : source.partOf;
          if (root && !target.partOf && target.kind === 'Subclass feature') target.partOf = root;
          if (root && target.kind === 'Subclass feature') {
            const parent = abilities.find((a) => a.id === root.id);
            if (parent && !parent.features.some((f) => f.id === target.id)) parent.features.push({ id: target.id, name: target.name });
          }
        }
      }
      if (live && !target.granted) {
        target.granted = true;
        changed = true;
      }
      if (live) for (const h of holders) if (addHolder(target, h)) changed = true;
    }
    return changed;
  };
  for (let pass = 0; pass < 20; pass++) {
    let changed = false;
    for (const item of items) {
      const el = item.aurora && byId.get(item.aurora.id);
      if (!el || !el.grants.length) continue;
      const holders = item.place === 'carried' && item.holder ? [{ name: item.holder.name, ...(item.holder.id ? { id: item.holder.id } : {}) }] : [];
      changed = followFrom(el, { id: item.id, name: item.name, page: 'items' }, holders, item.found) || changed;
    }
    for (const entry of abilities) {
      const el = entry.aurora && byId.get(entry.aurora.id);
      if (!el) continue;
      changed = followFrom(el, { id: entry.id, name: entry.name, page: 'abilities' }, entry.holders, entry.granted) || changed;
    }
    if (!changed) break;
  }
  for (const item of items) {
    const el = item.aurora && byId.get(item.aurora.id);
    if (!el) continue;
    for (const g of el.grants) {
      const target = carrier.get(g.id);
      if (target && !item.grants.some((r) => r.id === target.id)) item.grants.push({ id: target.id, name: target.name });
    }
  }

  for (const entry of abilities) {
    if (!entry.granted) {
      find('aurora-without-archive', `Aurora ${entry.kind.toLowerCase()} "${entry.name}" (${entry.aurora?.file}) is granted by nothing in the archive; it stays in the DM build.`);
    }
  }

  // A holder who is a character is named as the roster names them, whichever heading
  // (`Orrin (Varos)`, `Tessaly Brightwater (quill)`) the boon was listed under.
  const rosterName = new Map(players.map((p) => [p.id, p.name]));
  for (const entry of abilities) {
    for (const h of entry.holders) if (h.id) h.name = rosterName.get(h.id) ?? h.name;
  }

  // ---- back to the characters: what they carry and hold, whom they name ----
  for (const p of players) {
    p.items = items.filter((i) => i.found && i.place === 'carried' && i.holder?.id === p.id).map(ref);
    // A title the roster marks pending is not theirs yet, so it is not listed as held.
    p.abilities = abilities.filter((a) => a.granted && a.holders.some((h) => h.id === p.id && !h.pending)).map(ref);
    const visible = [
      ...p.rosterNotes,
      ...p.meta.map((m) => m.value),
      ...p.preamble.filter((b) => !b.dmOnly).flatMap(blockTexts),
      ...p.sections.filter((s) => !s.dmOnly).flatMap((s) => s.blocks.filter((b) => !b.dmOnly).flatMap(blockTexts)),
    ];
    p.people = npcByName(visible).filter((n) => n.id !== p.npc?.id);
  }

  // ---- the dossiers' equipment against loot.md ----
  for (const p of players) {
    for (const section of p.sections) {
      if (section.dmOnly || section.level !== 3) continue;
      const parent = parentHeading(p.sections, section);
      if (!/key equipment/i.test(parent)) continue;
      const name = splitParen(section.heading).name;
      if (/^(also carried|not on |character sheets|scholar items)/i.test(name)) continue;
      const listed = items.filter((i) => i.found && i.place !== 'prologue' && bestMatch(name, [i], (x) => x.fullName).kind === 'one');
      if (!listed.length) {
        find('dossier-equipment', `${p.name}'s dossier carries "${name}" under Key Equipment; loot.md does not list it.`);
      } else if (!listed.some((i) => i.holder?.id === p.id)) {
        const where = listed.map((i) => (i.holder ? `under ${i.holder.name}` : `in ${i.section}`)).join(', ');
        find('dossier-equipment', `${p.name}'s dossier carries "${name}" under Key Equipment; loot.md has it ${where}.`);
      }
    }
  }

  // ---- loot.md's party passives against boons.md ----
  for (const passive of src.loot.passives) {
    const ok = src.boons.some((b) => b.scope === 'party' && bestMatch(passive, [b], (x) => x.name).kind === 'one');
    if (!ok) find('passive-not-in-boons', `loot.md lists the party passive "${passive}", which boons.md does not.`);
  }

  return { players, items, abilities, pendingLoot: src.loot.pending, findings };
}

const DIVINE_TITLE_NAMES: readonly DivineTitle[] = ['Mortal Sword', 'Shield Anvil', 'Destriant', 'High Priest'];

function ref<T extends { id: string; name: string }>(x: T): Ref {
  return { id: x.id, name: x.name };
}

function addHolder(entry: AbilityEntry, holder: AbilityHolder): boolean {
  const same = entry.holders.find((h) => (holder.id ? h.id === holder.id : normal(h.name) === normal(holder.name)));
  if (same) return false;
  entry.holders.push(holder);
  return true;
}

function levelOf(el: AuroraElement): { level?: number } {
  const level = Number(setterValue(el, 'level'));
  return el.type === 'Spell' && Number.isFinite(level) ? { level } : {};
}

function parentHeading(sections: LedgerSection[], section: LedgerSection): string {
  const i = sections.indexOf(section);
  for (let k = i - 1; k >= 0; k--) if (sections[k].level < section.level) return sections[k].heading;
  return '';
}

// ---- characters ----

function readPlayer(
  row: RosterRow,
  src: LedgerSources,
  find: (k: LedgerFinding['kind'], m: string) => void,
  dossierOf: Map<string, PlayerDossier>,
): PlayerEntry {
  const id = playerId(row);
  const match = src.dossiers.filter((d) => folderMatches(d.folder, row));
  const dossier = match.length === 1 ? match[0].dossier : undefined;
  if (dossier) dossierOf.set(id, dossier);
  const names = characterNames(row, dossier);
  const runBy = /\(DM\)/.test(row.player) ? 'dm' : 'player';

  if (!dossier && row.active && runBy === 'player') find('no-dossier', `${row.name} is active in _roster.md but has no dossier under Players/.`);

  if (dossier) {
    const metaValue = (label: RegExp) => dossier.meta.find((m) => label.test(m.label))?.value;
    const handle = metaValue(/^player$/i);
    if (handle && row.player && normal(handleOf(handle)) !== normal(handleOf(row.player))) {
      find('roster-dossier', `${row.name}: _roster.md says the player is "${row.player}", the dossier "${plain(handle)}".`);
    }
    const raceClass = metaValue(/^race\s*\/\s*class$/i);
    if (raceClass && row.raceClass) {
      const dossierWords = new Set(words(raceClass));
      if (!words(row.raceClass).every((w) => dossierWords.has(w))) {
        find('roster-dossier', `${row.name}: _roster.md says "${row.raceClass}", the dossier "${plain(raceClass)}".`);
      }
    }
  }

  const titleRow = src.roster.titles.find((t) => t.character.split(/\s*\/\s*/).some((part) => names.some((n) => normal(n) === normal(part))) || names.some((n) => normal(n) === normal(t.character)));
  const notes = src.roster.notes.filter((n) => n.name.split(/\s*\/\s*/).some((part) => names.some((m) => normal(m) === normal(part))));
  const npc = matchNpc(names, src.npcs);
  const fullName = dossier?.title && normal(dossier.title) !== normal(row.name) ? plain(dossier.title) : undefined;

  return {
    id,
    name: row.name,
    aliases: names,
    ...(fullName ? { fullName } : {}),
    player: row.player,
    runBy,
    ...(row.raceClass ? { raceClass: row.raceClass } : {}),
    active: row.active,
    status: row.status,
    ...(row.note ? { note: row.note } : {}),
    titles: titleRow?.titles ?? [],
    ...(titleRow?.god ? { god: titleRow.god } : {}),
    rosterNotes: notes.map((n) => n.text),
    meta: dossier?.meta ?? [],
    preamble: dossier?.preamble ?? [],
    sections: (dossier?.sections ?? []).map((s: MdSection) => ({
      heading: s.heading,
      level: s.level,
      blocks: s.blocks,
      ...(s.dmOnly ? { dmOnly: true } : {}),
    })),
    ...(dossier ? { file: dossier.file } : {}),
    ...(npc ? { npc: { id: npc.id, name: npc.name } } : {}),
    ...(npc?.portrait ? { portrait: { thumb: npc.portrait, full: npc.portraitFull ?? npc.portrait, from: 'npc' as const } } : {}),
    sheets: [],
    items: [],
    abilities: [],
    people: [],
    withheld: 0,
  };
}

/** Resolves a holder heading (`Orrin (Varos)`, `Orrin / Varos (brannoch)`) to a character id. */
export function characterResolver(players: readonly PlayerEntry[]): (text: string) => string | undefined {
  return (text: string) => {
    const flat = plain(text);
    const tries = [flat, flat.replace(/\s*\([^)]*\)\s*$/, ''), ...flat.replace(/\s*\([^)]*\)\s*$/, '').split(/\s*\/\s*/)];
    for (const t of tries) {
      const key = normal(t);
      if (!key) continue;
      const hit = players.find((p) => p.aliases.some((a) => normal(a) === key));
      if (hit) return hit.id;
    }
    return undefined;
  };
}

/** A character's NPC entry: the same name, or an NPC whose name is theirs and an epithet (`Sable the Grey`). */
function matchNpc(names: string[], npcs: readonly NpcName[]): NpcName | undefined {
  const keys = names.map(normal).filter(Boolean);
  return (
    npcs.find((n) => n.aliases.some((a) => keys.includes(normal(a)))) ??
    npcs.find((n) => keys.some((k) => normal(n.name).startsWith(`${k} the `)))
  );
}

/**
 * The NPCs a passage names: a bold span that is exactly someone's name, or a name of two
 * words or more written out in full. One-word names are skipped in running text — "Burn"
 * and "Mael" are words before they are people.
 */
function npcResolver(npcs: readonly NpcName[]): (texts: string[]) => Ref[] {
  const exact = new Map<string, NpcName>();
  const long: { re: RegExp; npc: NpcName }[] = [];
  for (const npc of npcs) {
    for (const alias of new Set([npc.name, ...npc.aliases])) {
      const key = normal(alias);
      if (key.length >= 3 && !exact.has(key)) exact.set(key, npc);
      if (alias.trim().split(/\s+/).length >= 2 && alias.length >= 8) {
        long.push({ re: new RegExp(`(?<![\\w'])${escapeRe(alias.trim())}(?![\\w'])`), npc });
      }
    }
  }
  return (texts: string[]) => {
    const found = new Map<string, Ref>();
    for (const text of texts) {
      for (const m of text.matchAll(/\*\*([^*]+)\*\*/g)) {
        const npc = exact.get(normal(m[1]));
        if (npc) found.set(npc.id, { id: npc.id, name: npc.name });
      }
      const flat = plain(text);
      for (const { re, npc } of long) if (re.test(flat)) found.set(npc.id, { id: npc.id, name: npc.name });
    }
    return [...found.values()];
  };
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The names a dossier gives to what the character has: headings, bold-led list items and
 * paragraphs that are only a bold name. Only what the players can read counts: a name in a
 * DM-only section grants nothing.
 */
export function dossierNames(dossier: PlayerDossier): string[] {
  const out: string[] = [];
  for (const section of dossier.sections) {
    if (section.dmOnly) continue;
    out.push(cleanName(section.heading));
    for (const block of section.blocks) {
      if (block.dmOnly) continue;
      if (block.kind === 'list') {
        for (const item of block.items) {
          const lead = boldLead(item.text);
          if (lead) out.push(cleanName(lead.name));
        }
      } else if (block.kind === 'p') {
        const first = block.text.split('\n')[0];
        const m = first.match(/^\*\*([^*]+)\*\*\s*$/);
        if (m) out.push(cleanName(m[1]));
      }
    }
  }
  return out.filter(Boolean);
}

/** `(1) Shard of the Salt Gate` → `Shard of the Salt Gate`; `Lantern Abilities *(July 2022)*` → `Lantern Abilities`. */
function cleanName(text: string): string {
  return splitParen(plain(text).replace(/^\(\d+\)\s*/, '')).name;
}

// ---- kinds ----

function abilityKind(el: AuroraElement): AbilityKind {
  switch (el.type) {
    case 'Spell':
      return 'Spell';
    case 'Feat':
      return 'Feat';
    case 'Archetype':
      return 'Subclass';
    case 'Archetype Feature':
      return 'Subclass feature';
  }
  if (DIVINE_TITLE_NAMES.some((t) => normal(t) === normal(el.name))) return 'Divine title';
  return 'Supernatural gift';
}

function auroraKind(el: AuroraElement): ItemKind | null {
  if (el.type === 'Companion') return 'Companion';
  const type = el.setters.find((s) => s.name === 'type');
  switch (type?.value) {
    case 'Weapon':
    case 'Staff':
      return 'Weapon';
    case 'Armor':
      return /shield/i.test(type.attrs['addition'] ?? '') ? 'Shield' : 'Armour';
    case 'Ring':
      return 'Ring';
    case 'Scroll':
      return 'Book or scroll';
    case 'Wondrous Item':
    case 'Tattoo':
      return 'Wondrous item';
  }
  return null;
}

const GROUP_KINDS: [RegExp, ItemKind][] = [
  [/artefact|artifact/i, 'Artefact'],
  [/consumable/i, 'Consumable'],
  [/book|scroll/i, 'Book or scroll'],
  [/wondrous/i, 'Wondrous item'],
  [/weapon/i, 'Weapon'],
];

function lootKind(entry: LootEntry): ItemKind {
  if (entry.place === 'stash' && entry.group) {
    if (/armour|armor|shield/i.test(entry.group)) return /\bshield\b/i.test(entry.fullName) ? 'Shield' : 'Armour';
    for (const [re, kind] of GROUP_KINDS) if (re.test(entry.group)) return kind;
  }
  return keywordKind(entry.fullName);
}

function keywordKind(name: string): ItemKind {
  const n = name.toLowerCase();
  if (/\b(steed|mount|horse)\b/.test(n)) return 'Companion';
  if (/\bshield\b/.test(n)) return 'Shield';
  if (/\b(potion|grenado|caltrops|elixir|oil|glue|solvent)\b/.test(n)) return 'Consumable';
  if (/\b(scroll|tome|book|cards|trilogy)\b/.test(n)) return 'Book or scroll';
  if (/\bring\b/.test(n)) return 'Ring';
  if (/\b(armou?r|plate|mail|cape|cloak|panoply|leather)\b/.test(n)) return 'Armour';
  if (/(sword|blade|spear|staff|hammer|glaive|harpoon|knife|bow|javelin|dagger|katana|wakizashi|pistol|axe|mace|saber|sabre)/.test(n)) return 'Weapon';
  return 'Wondrous item';
}

/**
 * Hangs the files from the players' own folder on the Company: a portrait for a character
 * with no NPC picture, and the chosen sheets. The tool decides which files; this only
 * attaches them, so the ledger stays a function of what it was given.
 */
export function attachCompanyFiles(
  ledger: Ledger,
  files: { portraits: Readonly<Record<string, { thumb: string; full: string }>>; sheets: Readonly<Record<string, SheetRef[]>> },
): void {
  for (const p of ledger.players) {
    const own = files.portraits[p.id];
    if (!p.portrait && own) p.portrait = { ...own, from: 'players' };
    p.sheets = files.sheets[p.id] ?? [];
  }
}
