/**
 * Searching, filtering and ordering the roster.
 *
 * Pure functions over the published records, framework-free, so the behaviour the DM
 * leans on mid-session — typing half a name and getting the right person — can be
 * tested without a browser. **Nothing in this file may import Angular.**
 *
 * The search matters more than it looks. At the table nobody remembers "Lestibournes";
 * they remember "Spook". Nobody remembers "The Panion Seer"; they remember "the lich"
 * or "Thetas". So the haystack is every alias, the epithet, the status, the role and
 * the body — not just the heading.
 */

import type { PublishedRecord } from '../dossier/audience';

export type SortOrder = 'tier' | 'name' | 'first' | 'latest';

/** Whose side someone is on, as far as the roster is concerned. */
export type Standing = 'Ally' | 'Adversary' | 'Divine power' | 'Unaligned';

export interface RosterQuery {
  text: string;
  tiers: ReadonlySet<number>;
  standings: ReadonlySet<Standing>;
  sort: SortOrder;
}

export const EMPTY_QUERY: RosterQuery = {
  text: '',
  tiers: new Set(),
  standings: new Set(),
  sort: 'tier',
};

export function isQueryEmpty(query: RosterQuery): boolean {
  return !query.text.trim() && query.tiers.size === 0 && query.standings.size === 0;
}

/**
 * Standing is read from the tier, which is how the dossier already groups people:
 * Tier II is the antagonists and Tier III is the gods. Tiers I, IV and V hold the
 * people the Iron Company works with. Tier VI is too mixed to claim a side.
 */
export function standingOf(record: PublishedRecord): Standing {
  switch (record.tier) {
    case 2:
      return 'Adversary';
    case 3:
      return 'Divine power';
    case 6:
      return 'Unaligned';
    default:
      return 'Ally';
  }
}

/** Everything about a record worth matching a search against. */
export function haystack(record: PublishedRecord): string {
  return [
    ...record.aliases,
    record.epithet ?? '',
    record.status ?? '',
    record.role ?? '',
    ...record.meta.map((m) => `${m.label} ${m.value}`),
    ...record.body.map((p) => p.text),
  ]
    .join('\n')
    .toLowerCase();
}

/**
 * Every whitespace-separated term must appear somewhere in the record. "seer light"
 * finds the Panion Seer; the terms do not have to be adjacent or in order, because
 * nobody recalls a dossier in the order it was written.
 */
export function matchesText(record: PublishedRecord, text: string): boolean {
  const terms = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;

  const hay = haystack(record);
  return terms.every((term) => hay.includes(term));
}

/** A record's position in sort order. Someone with no arc sorts last, not first. */
function arcKey(arc: number | null): number {
  return arc === null ? Number.MAX_SAFE_INTEGER : arc;
}

/** Leading articles are not how anyone alphabetises a cast list. */
export function sortKey(name: string): string {
  return name.replace(/^The\s+/i, '').toLowerCase();
}

const COMPARATORS: Record<SortOrder, (a: PublishedRecord, b: PublishedRecord) => number> = {
  tier: (a, b) => a.tier - b.tier || sortKey(a.name).localeCompare(sortKey(b.name)),
  name: (a, b) => sortKey(a.name).localeCompare(sortKey(b.name)),
  first: (a, b) =>
    arcKey(a.firstArc) - arcKey(b.firstArc) || sortKey(a.name).localeCompare(sortKey(b.name)),
  latest: (a, b) =>
    arcKey(b.latestArc) - arcKey(a.latestArc) || sortKey(a.name).localeCompare(sortKey(b.name)),
};

export function applyQuery(
  records: readonly PublishedRecord[],
  query: RosterQuery,
): PublishedRecord[] {
  const text = query.text.trim();

  const kept = records.filter((record) => {
    if (query.tiers.size && !query.tiers.has(record.tier)) return false;
    if (query.standings.size && !query.standings.has(standingOf(record))) return false;
    return matchesText(record, text);
  });

  return kept.sort(COMPARATORS[query.sort]);
}

/** The initials a portrait falls back to when there is no picture. */
export function monogram(name: string): string {
  return name
    .replace(/^The\s+/i, '')
    .split(/[\s/]+/)
    .filter((word) => /[a-z]/i.test(word))
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('');
}
