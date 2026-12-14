/**
 * The audience boundary for the Company, Items and Abilities pages.
 *
 * The same law as the NPC roster (`dossier/audience.ts`): **the player payload must not
 * contain a secret, not merely decline to render one.** The split happens here, before
 * anything is serialised, and `publish.spec.ts` stringifies each player payload and
 * asserts that no DM-only text survives in it.
 *
 * The redaction rules are the roster's two, applied to the new sources:
 *
 *   1. A DM-only passage is dropped: a `> [!DM]` callout, or a section, paragraph, list item
 *      or table row the archive marks as the DM's (see `markdown.ts`), and `loot.md`'s
 *      *Pending / Outstanding Loot* working list, which never reaches any payload.
 *   2. A thing the party has not found is dropped entirely: an item `loot.md` does not
 *      record, an ability nothing in the archive grants.
 *
 * `toPlayer` is written over the DM payload rather than over the parsed sources, so the DM
 * build's player preview runs the very same function in the browser. One rule, one place.
 *
 * Nothing here imports Angular.
 */

import { blockTexts } from './markdown';
import type { AbilityEntry, ItemEntry, Ledger, LedgerPayload, PlayerEntry, Ref } from './ledger';

export interface LedgerPayloads {
  players: LedgerPayload<PlayerEntry>;
  items: LedgerPayload<ItemEntry>;
  abilities: LedgerPayload<AbilityEntry>;
}

export function dmPayloads(ledger: Ledger, builtAt: Date = new Date()): LedgerPayloads {
  const date = builtAt.toISOString().slice(0, 10);
  const wrap = <T>(records: T[]): LedgerPayload<T> => ({
    audience: 'dm',
    builtAt: date,
    records,
    counts: { total: records.length, hiddenRecords: 0, hiddenBlocks: 0 },
  });
  return { players: wrap(ledger.players), items: wrap(ledger.items), abilities: wrap(ledger.abilities) };
}

/**
 * The player payloads, derived from the DM's. `npcVisible` says which NPC records the
 * players can open (those they have met), so a link to anyone else is dropped with them.
 */
export function toPlayer(dm: LedgerPayloads, npcVisible: (id: string) => boolean): LedgerPayloads {
  const items = dm.items.records.filter((i) => i.found);
  const abilities = dm.abilities.records.filter((a) => a.granted);
  const itemIds = new Set(items.map((i) => i.id));
  const abilityIds = new Set(abilities.map((a) => a.id));
  const keepItems = (refs: Ref[]) => refs.filter((r) => itemIds.has(r.id));
  const keepAbilities = (refs: Ref[]) => refs.filter((r) => abilityIds.has(r.id));
  const keepPeople = (refs: Ref[]) => refs.filter((r) => npcVisible(r.id));

  const players = dm.players.records.map((p): PlayerEntry => {
    let withheld = p.withheld;
    const preamble = p.preamble.filter((b) => !b.dmOnly);
    withheld += p.preamble.length - preamble.length;
    const sections: PlayerEntry['sections'] = [];
    for (const s of p.sections) {
      if (s.dmOnly) {
        withheld += Math.max(1, s.blocks.length);
        continue;
      }
      const blocks = s.blocks.filter((b) => !b.dmOnly);
      withheld += s.blocks.length - blocks.length;
      sections.push({ heading: s.heading, level: s.level, blocks });
    }
    const npc = p.npc && npcVisible(p.npc.id) ? p.npc : undefined;
    const { npc: _npc, portrait: _portrait, sheets: _sheets, ...rest } = p;
    // An NPC's picture only where the NPC is shown; the player's own picture always.
    const portrait = p.portrait && (p.portrait.from === 'players' || npc) ? p.portrait : undefined;
    return {
      ...rest,
      ...(npc ? { npc } : {}),
      ...(portrait ? { portrait } : {}),
      // A DM-only sheet is dropped whole: its name, its path and its existence.
      sheets: p.sheets.filter((sheet) => !sheet.dmOnly),
      preamble,
      sections,
      items: keepItems(p.items),
      abilities: keepAbilities(p.abilities),
      people: keepPeople(p.people),
      withheld,
    };
  });

  const publishedItems = items.map((i): ItemEntry => {
    const { notes, notesDmOnly, ...rest } = i;
    return {
      ...rest,
      ...(notes && !notesDmOnly ? { notes } : {}),
      grants: keepAbilities(i.grants),
      people: keepPeople(i.people),
      withheld: i.withheld + (notes && notesDmOnly ? 1 : 0),
    };
  });

  const publishedAbilities = abilities.map((a): AbilityEntry => {
    const blocks = a.blocks.filter((b) => !b.dmOnly);
    const { partOf, ...rest } = a;
    return {
      ...rest,
      blocks,
      ...(partOf && abilityIds.has(partOf.id) ? { partOf } : {}),
      grantedBy: a.grantedBy.filter((g) => (g.page === 'items' ? itemIds.has(g.id) : abilityIds.has(g.id))),
      features: keepAbilities(a.features),
      people: keepPeople(a.people),
      withheld: a.withheld + (a.blocks.length - blocks.length),
    };
  });

  const wrap = <T extends { withheld: number }>(records: T[], all: number, builtAt: string): LedgerPayload<T> => ({
    audience: 'player',
    builtAt,
    records,
    counts: {
      total: records.length,
      hiddenRecords: all - records.length,
      hiddenBlocks: records.reduce((sum, r) => sum + r.withheld, 0),
    },
  });

  return {
    players: wrap(players, dm.players.records.length, dm.players.builtAt),
    items: wrap(publishedItems, dm.items.records.length, dm.items.builtAt),
    abilities: wrap(publishedAbilities, dm.abilities.records.length, dm.abilities.builtAt),
  };
}

/**
 * Every DM-only string in the ledger, for the leak test to search the player payloads for.
 * A string the players can also read somewhere else is not a secret and is left out, as is
 * anything too short to mean anything on its own ("Legendary").
 */
export function dmOnlyLedgerText(ledger: Ledger): string[] {
  const secret: string[] = [];
  const open: string[] = [];

  for (const p of ledger.players) {
    for (const b of p.preamble) (b.dmOnly ? secret : open).push(...blockTexts(b));
    for (const s of p.sections) {
      if (s.dmOnly) secret.push(s.heading);
      for (const b of s.blocks) (s.dmOnly || b.dmOnly ? secret : open).push(...blockTexts(b));
    }
    open.push(...p.rosterNotes, ...p.meta.map((m) => m.value));
    // A DM-only sheet: its file name and its served path, which name what it is.
    for (const sheet of p.sheets) (sheet.dmOnly ? secret : open).push(sheet.fileName, sheet.href);
  }
  for (const i of ledger.items) {
    const into = i.found ? open : secret;
    if (i.notes) (i.notesDmOnly || !i.found ? secret : open).push(i.notes);
    if (!i.found) into.push(i.fullName);
    if (i.aurora) into.push(...i.aurora.blocks.flatMap(blockTexts), ...(i.aurora.sheet ? [i.aurora.sheet] : []));
  }
  for (const a of ledger.abilities) {
    const into = a.granted ? open : secret;
    if (!a.granted) into.push(a.name);
    for (const b of a.blocks) (b.dmOnly || !a.granted ? secret : open).push(...blockTexts(b));
    if (a.aurora) into.push(...a.aurora.blocks.flatMap(blockTexts), ...(a.aurora.sheet ? [a.aurora.sheet] : []));
    for (const part of a.parts) into.push(part.text, ...(part.aurora ? part.aurora.blocks.flatMap(blockTexts) : []));
  }
  for (const b of ledger.pendingLoot) secret.push(...blockTexts(b));

  const visible = open.join('\n');
  return [...new Set(secret)].filter((s) => s.trim().length >= 12 && !visible.includes(s));
}

/** The secrets a serialised payload contains, as JSON would write them. Empty is the only good answer. */
export function leaks(serialised: string, secrets: readonly string[]): string[] {
  return secrets.filter((s) => serialised.includes(JSON.stringify(s).slice(1, -1)));
}
