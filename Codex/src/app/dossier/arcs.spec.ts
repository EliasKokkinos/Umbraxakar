import { describe, expect, it } from 'vitest';
import { arcReferences, describeArc, firstArc, latestArc, numberToRoman, romanToNumber } from './arcs';

describe('romanToNumber', () => {
  it('reads every arc the campaign has run', () => {
    const arcs = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
    expect(arcs.map(romanToNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('rejects malformed numerals rather than guessing at them', () => {
    // A typo in the archive should surface as a warning, not as an entry that sorts first.
    expect(romanToNumber('IIII')).toBeNull();
    expect(romanToNumber('VX')).toBeNull();
    expect(romanToNumber('IC')).toBeNull();
    expect(romanToNumber('')).toBeNull();
    expect(romanToNumber('Arc')).toBeNull();
  });

  it('round-trips against numberToRoman', () => {
    for (let n = 1; n <= 40; n++) expect(romanToNumber(numberToRoman(n))).toBe(n);
  });
});

describe('arcReferences', () => {
  it('reads the real shapes the dossier uses', () => {
    expect(arcReferences('Arc I (future timeline — soul in ring)')).toEqual([1]);
    expect(arcReferences('Mentioned from Arc III (Meanas: "Gothos would know…")')).toEqual([3]);
    expect(arcReferences('Referenced Arc II')).toEqual([2]);
    expect(arcReferences('Lore/intelligence (Dec 2023); Arc IX (flying fortress)')).toEqual([9]);
  });

  it('keeps every arc a line names, in order', () => {
    expect(arcReferences('Arc VIII (vision) / Arc XI (discussed)')).toEqual([8, 11]);
  });

  it('counts the Prologue as arc zero so it sorts before Arc I', () => {
    expect(arcReferences('Prologue (appeared with the Vampire Lord)')).toEqual([0]);
    expect(firstArc('Prologue; later Arc II')).toBe(0);
  });

  it('does not confuse Arc I with Arc IX', () => {
    // The character class is greedy, so IX is read whole rather than as I.
    expect(arcReferences('Arc IX')).toEqual([9]);
    expect(arcReferences('Arc I and Arc IX')).toEqual([1, 9]);
  });

  it('de-duplicates a repeated arc', () => {
    expect(arcReferences('Arc XII named; Arc XII met')).toEqual([12]);
  });

  it('returns nothing for a line that names no arc', () => {
    expect(arcReferences('Permanent castle staff.')).toEqual([]);
    expect(firstArc('Permanent castle staff.')).toBeNull();
    expect(latestArc('Permanent castle staff.')).toBeNull();
  });
});

describe('firstArc and latestArc', () => {
  it('bracket an entry that spans the campaign', () => {
    const line = 'Arc II (the research captain); Arc XI (commands the Letheri fleet)';
    expect(firstArc(line)).toBe(2);
    expect(latestArc(line)).toBe(11);
  });
});

describe('describeArc', () => {
  it('names the Prologue rather than calling it Arc 0', () => {
    expect(describeArc(0)).toBe('Prologue');
    expect(describeArc(12)).toBe('Arc XII');
  });
});
