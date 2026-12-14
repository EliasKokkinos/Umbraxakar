/**
 * Searching, filtering and grouping the Company, Items and Abilities pages.
 *
 * One query shape for all three: free text, the toolbar's pills, the sidebar's rows, and a
 * sort. A page is a `PageSpec`: which pills and rows it offers, what its search reads, and
 * how it groups. Pills are alternatives (any of them); sidebar rows are alternatives within
 * their group and must all hold across groups, so "Legendary" and "Requires attunement"
 * together mean both.
 *
 * Pure, no Angular.
 */

import { ABILITY_KINDS, ITEM_KINDS, type AbilityEntry, type ItemEntry, type PlayerEntry } from '../archive/ledger';
import { RARITIES } from '../archive/loot';
import { blockTexts } from '../archive/markdown';
import { DIVINE_TITLES } from '../archive/players';

export type Page = 'company' | 'items' | 'abilities';
export const PAGES: readonly Page[] = ['company', 'items', 'abilities'];

export interface LedgerQuery {
  text: string;
  pills: ReadonlySet<string>;
  rows: ReadonlySet<string>;
  sort: string;
}

export function emptyQuery(sort: string): LedgerQuery {
  return { text: '', pills: new Set(), rows: new Set(), sort };
}

export function isQueryEmpty(q: LedgerQuery): boolean {
  return !q.text.trim() && !q.pills.size && !q.rows.size;
}

export interface Facet<T> {
  key: string;
  label: string;
  /** Sidebar rows only: the heading they sit under. */
  group?: string;
  test: (record: T) => boolean;
}

export interface Section<T> {
  key: string;
  label: string;
  records: T[];
}

export interface PageSpec<T> {
  page: Page;
  title: string;
  blurb: string;
  searchHint: string;
  noun: [string, string];
  sorts: { value: string; label: string }[];
  pills: (records: readonly T[]) => Facet<T>[];
  rows: (records: readonly T[]) => Facet<T>[];
  haystack: (record: T) => string;
  sections: (records: T[], sort: string) => Section<T>[];
}

export function applyQuery<T>(spec: PageSpec<T>, records: readonly T[], query: LedgerQuery): Section<T>[] {
  const pills = spec.pills(records).filter((f) => query.pills.has(f.key));
  const rows = spec.rows(records).filter((f) => query.rows.has(f.key));
  const groups = new Map<string, Facet<T>[]>();
  for (const row of rows) groups.set(row.group ?? '', [...(groups.get(row.group ?? '') ?? []), row]);
  const terms = query.text.toLowerCase().split(/\s+/).filter(Boolean);

  const kept = records.filter((r) => {
    if (pills.length && !pills.some((f) => f.test(r))) return false;
    for (const group of groups.values()) if (!group.some((f) => f.test(r))) return false;
    if (terms.length) {
      const hay = spec.haystack(r);
      if (!terms.every((t) => hay.includes(t))) return false;
    }
    return true;
  });
  return spec.sections(kept, query.sort).filter((s) => s.records.length);
}

export function countWhere<T>(records: readonly T[], facet: Facet<T>): number {
  return records.reduce((n, r) => n + (facet.test(r) ? 1 : 0), 0);
}

/** Leading articles are not how anyone alphabetises. */
export function sortKey(name: string): string {
  return name.replace(/^(?:The|A|An)\s+/i, '').replace(/^[^a-z0-9]+/i, '').toLowerCase();
}

const byName = <T extends { name: string }>(a: T, b: T) => sortKey(a.name).localeCompare(sortKey(b.name));

function groupBy<T>(records: T[], order: readonly string[], keyOf: (r: T) => string, labelOf: (k: string) => string = (k) => k): Section<T>[] {
  const keys = [...new Set(records.map(keyOf))].sort((a, b) => rank(order, a) - rank(order, b) || a.localeCompare(b));
  return keys.map((key) => ({ key, label: labelOf(key), records: records.filter((r) => keyOf(r) === key) }));
}

function rank(order: readonly string[], key: string): number {
  const i = order.indexOf(key);
  return i < 0 ? order.length : i;
}

function words(...parts: (string | undefined)[]): string {
  return parts.filter(Boolean).join('\n').toLowerCase();
}

// ---- the Company ----

export const COMPANY: PageSpec<PlayerEntry> = {
  page: 'company',
  title: 'The Company',
  blurb: 'The Iron Company: who plays whom, their divine titles, and each character’s own record.',
  searchHint: 'Search names, players, titles, deeds…',
  noun: ['character', 'characters'],
  sorts: [
    { value: 'roster', label: 'Sort: as the roster lists them' },
    { value: 'name', label: 'Sort: by name' },
  ],
  pills: () => [
    { key: 'active', label: 'Active', test: (p) => p.active },
    { key: 'fallen', label: 'Fallen', test: (p) => !p.active },
  ],
  rows: () => [
    ...DIVINE_TITLES.map((title) => ({
      key: `title:${title}`,
      label: title,
      group: 'Divine titles',
      test: (p: PlayerEntry) => p.titles.some((t) => t.title === title),
    })),
    { key: 'by:player', label: 'Played at the table', group: 'Played by', test: (p) => p.runBy === 'player' },
    { key: 'by:dm', label: 'Run by the Dungeon Master', group: 'Played by', test: (p) => p.runBy === 'dm' },
  ],
  haystack: (p) =>
    words(
      ...p.aliases,
      p.fullName,
      p.player,
      p.raceClass,
      p.status,
      p.note,
      p.god,
      ...p.titles.map((t) => t.title),
      ...p.rosterNotes,
      ...p.meta.map((m) => `${m.label} ${m.value}`),
      ...p.sections.flatMap((s) => [s.heading, ...s.blocks.flatMap(blockTexts)]),
    ),
  sections: (records, sort) => {
    const sorted = sort === 'name' ? [...records].sort(byName) : records;
    return groupBy(sorted, ['active', 'fallen'], (p) => (p.active ? 'active' : 'fallen'), (k) => (k === 'active' ? 'With the Company' : 'Fallen'));
  },
};

// ---- Items ----

const PLACE_ORDER = ['carried', 'unrecorded', 'stash', 'retired', 'prologue', 'aurora'];

export function placeLabel(place: ItemEntry['place']): string {
  switch (place) {
    case 'carried':
      return 'Carried';
    case 'unrecorded':
      return 'Projects and missing pieces';
    case 'stash':
      return 'In the party stash';
    case 'retired':
      return 'Retired or broken down';
    case 'prologue':
      return 'The Prologue party';
    case 'aurora':
      return 'In Aurora only, not in the archive';
  }
}

export const ITEMS: PageSpec<ItemEntry> = {
  page: 'items',
  title: 'Items',
  blurb: 'What the Iron Company has found, as the loot ledger records it, with the mechanics from Aurora.',
  searchHint: 'Search items, properties, stories…',
  noun: ['item', 'items'],
  sorts: [
    { value: 'place', label: 'Group: where it is' },
    { value: 'kind', label: 'Group: by kind' },
    { value: 'rarity', label: 'Group: by rarity' },
    { value: 'name', label: 'Sort: by name' },
  ],
  pills: (records) =>
    ITEM_KINDS.filter((k) => records.some((r) => r.kind === k)).map((kind) => ({ key: `kind:${kind}`, label: kind, test: (r: ItemEntry) => r.kind === kind })),
  rows: (records) => [
    ...[...RARITIES, null]
      .filter((rarity) => records.some((r) => r.rarity === rarity))
      .map((rarity) => ({
        key: `rarity:${rarity ?? 'none'}`,
        label: rarity ?? 'Not recorded',
        group: 'Rarity',
        test: (r: ItemEntry) => r.rarity === rarity,
      })),
    { key: 'tune:yes', label: 'Requires attunement', group: 'Attunement', test: (r) => r.attunement === true },
    { key: 'tune:no', label: 'No attunement', group: 'Attunement', test: (r) => r.attunement === false },
    { key: 'tune:unknown', label: 'Not recorded', group: 'Attunement', test: (r) => r.attunement === null },
  ],
  haystack: (i) =>
    words(
      i.fullName,
      i.kind,
      i.rarity ?? '',
      i.holder?.name,
      i.section,
      i.notes,
      i.aurora?.name,
      i.aurora?.sheet,
      ...(i.aurora?.facts.map((f) => f.value) ?? []),
      ...(i.aurora?.blocks.flatMap(blockTexts) ?? []),
    ),
  sections: (records, sort) => {
    if (sort === 'name') return [{ key: 'name', label: 'By name', records: [...records].sort(byName) }];
    if (sort === 'kind') return groupBy([...records].sort(byName), ITEM_KINDS, (r) => r.kind);
    if (sort === 'rarity') return groupBy([...records].sort(byName), [...RARITIES, 'Not recorded'], (r) => r.rarity ?? 'Not recorded');
    return groupBy(records, PLACE_ORDER, (r) => r.place, (k) => placeLabel(k as ItemEntry['place']));
  },
};

// ---- Abilities ----

export const PARTY = 'The Iron Company';

function holderKey(h: { name: string; id?: string }): string {
  return h.id ?? (h.name === PARTY ? 'party' : 'other');
}

export const ABILITIES: PageSpec<AbilityEntry> = {
  page: 'abilities',
  title: 'Abilities',
  blurb: 'Boons, gifts, titles, feats, spells and subclass features: what the archive grants, with the mechanics from Aurora.',
  searchHint: 'Search abilities, holders, effects…',
  noun: ['ability', 'abilities'],
  sorts: [
    { value: 'kind', label: 'Group: by kind' },
    { value: 'holder', label: 'Group: by holder' },
    { value: 'name', label: 'Sort: by name' },
  ],
  pills: (records) =>
    ABILITY_KINDS.filter((k) => records.some((r) => r.kind === k)).map((kind) => ({ key: `kind:${kind}`, label: kind, test: (r: AbilityEntry) => r.kind === kind })),
  rows: (records) => {
    const holders = new Map<string, string>();
    for (const r of records) for (const h of r.holders) if (!holders.has(holderKey(h))) holders.set(holderKey(h), holderKey(h) === 'other' ? 'Others and the old party' : h.name);
    const order = (k: string) => (k === 'party' ? 0 : k === 'other' ? 2 : 1);
    return [...holders.entries()]
      .sort(([a, la], [b, lb]) => order(a) - order(b) || sortKey(la).localeCompare(sortKey(lb)))
      .map(([key, label]) => ({ key: `holder:${key}`, label, group: 'Held by', test: (r: AbilityEntry) => r.holders.some((h) => holderKey(h) === key) }));
  },
  haystack: (a) =>
    words(
      a.name,
      a.kind,
      a.when,
      ...a.holders.map((h) => h.name),
      ...a.blocks.flatMap(blockTexts),
      ...a.parts.map((p) => p.text),
      a.aurora?.name,
      a.aurora?.sheet,
      ...(a.aurora?.blocks.flatMap(blockTexts) ?? []),
      a.partOf?.name,
    ),
  sections: (records, sort) => {
    if (sort === 'name') return [{ key: 'name', label: 'By name', records: [...records].sort(byName) }];
    if (sort === 'holder') {
      const out: Section<AbilityEntry>[] = [];
      const sorted = [...records].sort(byName);
      const keys = new Map<string, string>();
      for (const r of sorted) for (const h of r.holders.length ? r.holders : [{ name: 'Held by no one yet' }]) keys.set(holderKey(h), keys.get(holderKey(h)) ?? (holderKey(h) === 'other' ? 'Others and the old party' : h.name));
      const order = (k: string) => (k === 'party' ? 0 : k === 'other' ? 2 : 1);
      for (const [key, label] of [...keys.entries()].sort(([a, la], [b, lb]) => order(a) - order(b) || sortKey(la).localeCompare(sortKey(lb)))) {
        out.push({ key, label, records: sorted.filter((r) => (r.holders.length ? r.holders : [{ name: '' }]).some((h) => holderKey(h) === key)) });
      }
      return out;
    }
    return groupBy([...records].sort(byName), ABILITY_KINDS, (r) => r.kind, (k) => (k === 'Divine title' ? 'Divine titles' : k === 'Boon' ? 'Boons' : `${k}s`));
  },
};

export const SPECS = { company: COMPANY, items: ITEMS, abilities: ABILITIES } as const;

/** The record a URL opens in a page's panel: `/items/:id`, or null. */
export function openId(url: string, page: Page): string | null {
  const m = url.match(new RegExp(`^/${page}/([^/?#]+)`));
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

/** Which page a URL is on. */
export function pageOf(url: string): Page | 'roster' | 'forge' {
  const m = url.match(/^\/(company|items|abilities|forge)(?:[/?#]|$)/);
  return (m?.[1] as Page | 'forge' | undefined) ?? 'roster';
}
