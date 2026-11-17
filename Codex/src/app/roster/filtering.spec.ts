import { describe, expect, it } from 'vitest';
import type { PublishedRecord } from '../dossier/audience';
import {
  EMPTY_QUERY,
  applyQuery,
  isQueryEmpty,
  matchesText,
  monogram,
  sortKey,
  standingOf,
  type RosterQuery,
} from './filtering';

function record(over: Partial<PublishedRecord> & { id: string; name: string }): PublishedRecord {
  return {
    aliases: [over.name],
    tier: 5,
    meta: [],
    firstArc: 1,
    latestArc: 1,
    met: true,
    body: [],
    withheld: 0,
    ...over,
  };
}

const SEER = record({
  id: 'the-panion-seer-thetas',
  name: 'The Panion Seer / Thetas',
  aliases: ['The Panion Seer / Thetas', 'The Panion Seer', 'Thetas'],
  epithet: 'Lich of Kolanse',
  tier: 3,
  firstArc: 5,
  latestArc: 12,
  status: 'Ascended. Holds the Warren of Light.',
  body: [{ text: 'He claimed the throne of the Warren of Light in Arc XII.', dmOnly: false }],
});
const SPOOK = record({
  id: 'lestibournes-spook',
  name: 'Lestibournes',
  aliases: ['Lestibournes'],
  epithet: '"Spook"',
  tier: 6,
  firstArc: 12,
  latestArc: 12,
});
const APOLLYON = record({
  id: 'apollyon',
  name: 'Apollyon',
  tier: 2,
  firstArc: 1,
  latestArc: 12,
  status: 'Free, active, and beyond reach.',
});
const SILCHAS = record({
  id: 'silchas-ruin',
  name: 'Silchas Ruin',
  tier: 1,
  firstArc: 1,
  latestArc: 11,
});
const ALL = [SEER, SPOOK, APOLLYON, SILCHAS];

const query = (over: Partial<RosterQuery> = {}): RosterQuery => ({ ...EMPTY_QUERY, ...over });

describe('matchesText', () => {
  it('finds someone by an alias the heading does not lead with', () => {
    // At the table nobody says "The Panion Seer". They say "Thetas".
    expect(matchesText(SEER, 'thetas')).toBe(true);
  });

  it('finds someone by their epithet', () => {
    expect(matchesText(SPOOK, 'spook')).toBe(true);
    expect(matchesText(SEER, 'lich')).toBe(true);
  });

  it('matches terms in any order and any field', () => {
    expect(matchesText(SEER, 'seer light')).toBe(true);
    expect(matchesText(SEER, 'light seer')).toBe(true);
  });

  it('requires every term, so a second word narrows rather than widens', () => {
    expect(matchesText(SEER, 'thetas dragnipur')).toBe(false);
  });

  it('treats an empty search as matching everything', () => {
    expect(matchesText(SPOOK, '')).toBe(true);
    expect(matchesText(SPOOK, '   ')).toBe(true);
  });
});

describe('standingOf', () => {
  it('reads the side off the tier the dossier already sorted them into', () => {
    expect(standingOf(APOLLYON)).toBe('Adversary');
    expect(standingOf(SEER)).toBe('Divine power');
    expect(standingOf(SILCHAS)).toBe('Ally');
    expect(standingOf(SPOOK)).toBe('Unaligned');
  });
});

describe('applyQuery', () => {
  it('orders by tier, then alphabetically, ignoring a leading article', () => {
    const out = applyQuery(ALL, query({ sort: 'tier' }));
    expect(out.map((r) => r.id)).toEqual([
      'silchas-ruin',
      'apollyon',
      'the-panion-seer-thetas',
      'lestibournes-spook',
    ]);
  });

  it('sorts by name without the article getting in the way', () => {
    const out = applyQuery([SEER, SILCHAS], query({ sort: 'name' }));
    expect(out.map((r) => r.id)).toEqual(['the-panion-seer-thetas', 'silchas-ruin']);
  });

  it('sorts earliest first and most recent first', () => {
    expect(applyQuery(ALL, query({ sort: 'first' }))[0].firstArc).toBe(1);
    expect(applyQuery(ALL, query({ sort: 'latest' }))[0].latestArc).toBe(12);
  });

  it('puts someone with no arc at the back, not the front', () => {
    const unknown = record({ id: 'x', name: 'Ancora', firstArc: null, latestArc: null });
    const out = applyQuery([unknown, SILCHAS], query({ sort: 'first' }));
    expect(out.map((r) => r.id)).toEqual(['silchas-ruin', 'x']);
  });

  it('narrows by tier', () => {
    const out = applyQuery(ALL, query({ tiers: new Set([2, 3]) }));
    expect(out.map((r) => r.id)).toEqual(['apollyon', 'the-panion-seer-thetas']);
  });

  it('narrows by standing', () => {
    const out = applyQuery(ALL, query({ standings: new Set(['Ally' as const]) }));
    expect(out.map((r) => r.id)).toEqual(['silchas-ruin']);
  });

  it('combines filters and search, narrowing each time', () => {
    const out = applyQuery(ALL, query({ text: 'thetas', tiers: new Set([3]) }));
    expect(out.map((r) => r.id)).toEqual(['the-panion-seer-thetas']);
    expect(applyQuery(ALL, query({ text: 'thetas', tiers: new Set([2]) }))).toEqual([]);
  });

  it('does not mutate the array it was given', () => {
    const order = ALL.map((r) => r.id);
    applyQuery(ALL, query({ sort: 'name' }));
    expect(ALL.map((r) => r.id)).toEqual(order);
  });
});

describe('isQueryEmpty', () => {
  it('knows when there is nothing to clear', () => {
    expect(isQueryEmpty(EMPTY_QUERY)).toBe(true);
    expect(isQueryEmpty(query({ text: ' ' }))).toBe(true);
    expect(isQueryEmpty(query({ text: 'x' }))).toBe(false);
    expect(isQueryEmpty(query({ tiers: new Set([1]) }))).toBe(false);
  });
});

describe('monogram', () => {
  it('takes two initials, past the article and the slash', () => {
    expect(monogram('Silchas Ruin')).toBe('SR');
    expect(monogram('The Panion Seer / Thetas')).toBe('PS');
    expect(monogram('Apollyon')).toBe('A');
  });

  it('ignores a word with no letters in it', () => {
    expect(monogram('Col 911')).toBe('C');
  });
});

describe('sortKey', () => {
  it('drops a leading article and nothing else', () => {
    expect(sortKey('The Crippled God')).toBe('crippled god');
    expect(sortKey('Theodore')).toBe('theodore');
  });
});
