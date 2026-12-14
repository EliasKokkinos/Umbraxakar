import { describe, expect, it } from 'vitest';
import { IdPool, bestMatch, matchScore } from './names';

describe('matchScore', () => {
  it('joins the spellings the two sources actually use', () => {
    expect(matchScore('Gloam Cape', 'Gloam (Cape)')).toBe(4);
    expect(matchScore("Warden's Oath", 'Wardens Oath')).toBe(4);
    expect(matchScore('Company Sigil', 'Sigil of the Company')).toBe(3);
    expect(matchScore('Ember Lance (+2, Reach)', 'Ember Lance')).toBe(2);
    expect(matchScore('Shield Anvil — Bear the Weight', 'Shield Anvil')).toBe(2);
    expect(matchScore('Custom Spell — Wickfire', 'Wickfire')).toBe(2);
    expect(matchScore('Tidewarden (Fullmetal Cloak)', 'Tidewarden')).toBe(2);
  });

  it('refuses a name that only resembles another', () => {
    expect(matchScore('Gloamcloak', 'Gloam Cloak')).toBe(0);
    expect(matchScore('Chosen of the Tide', 'Mark of the Tide')).toBe(0);
    expect(matchScore('Spear +2', 'Spear of Oaths')).toBe(0);
    expect(matchScore('Ebb and Flood', 'Rings of the Tide')).toBe(0);
  });

  it('does not let "of" or "the" alone make a prefix', () => {
    expect(matchScore('The Rose', 'The')).toBe(0);
  });
});

describe('bestMatch', () => {
  const names = ["Widow's Kiss (Shortsword)", "Widow's Kiss (Longsword)"];

  it('prefers the element whose whole name the archive spells out', () => {
    const m = bestMatch("Widow's Kiss (Longsword, Legendary)", names, (n) => n);
    expect(m).toMatchObject({ kind: 'one', value: "Widow's Kiss (Longsword)" });
    const s = bestMatch("Widow's Kiss (Shortsword +2)", names, (n) => n);
    expect(s).toMatchObject({ kind: 'one', value: "Widow's Kiss (Shortsword)" });
  });

  it('joins nothing when two candidates tie', () => {
    expect(bestMatch("Widow's Kiss", names, (n) => n).kind).toBe('ambiguous');
  });
});

describe('IdPool', () => {
  it('gives the second of a name its fuller name, then a counter', () => {
    const pool = new IdPool();
    expect(pool.claim('Winged Boots')).toBe('winged-boots');
    expect(pool.claim('Winged Boots', 'Winged Boots')).toBe('winged-boots-2');
    expect(pool.claim("Widow's Kiss")).toBe('widows-kiss');
    expect(pool.claim("Widow's Kiss", "Widow's Kiss (Shortsword +2)")).toBe('widows-kiss-shortsword-2');
  });
});
