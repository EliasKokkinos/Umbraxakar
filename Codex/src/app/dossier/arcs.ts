/**
 * Reading arc references out of the dossier's prose.
 *
 * The archive numbers its arcs in Roman in prose and zero-padded Arabic in filenames,
 * and an entry states where someone turned up in whatever shape the sentence wanted:
 * `Arc I (future timeline — soul in ring)`, `Mentioned from Arc III`, `Referenced Arc II`,
 * `Arc VIII (vision) / Arc XI (discussed)`, `Lore/intelligence (Dec 2023); Arc IX`.
 *
 * Sorting the roster by when someone appeared means turning all of that into a number.
 * The Prologue is 0, which is why these functions return numbers rather than strings —
 * `Prologue` sorts before `Arc I` only if it is allowed to be zero.
 */

/** An arc's position in the chronicle. 0 is the Prologue. */
export type ArcNumber = number;

/** Arcs run I to XII so far; L is here so the numeral reader is not a special case. */
const ROMAN_VALUE: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };

/** Beyond this an "arc" is a typo or a year, not a chapter of the campaign. */
const MAX_PLAUSIBLE_ARC = 99;

/**
 * Standard subtractive Roman numerals. Returns null for anything that is not one,
 * rather than a silent zero — a bad numeral is a typo in the archive and should surface
 * as a warning, not as an entry that sorts to the front.
 */
export function romanToNumber(roman: string): number | null {
  if (!/^[IVXLC]+$/i.test(roman)) return null;

  const letters = roman.toUpperCase().split('');
  let total = 0;
  for (let i = 0; i < letters.length; i++) {
    const value = ROMAN_VALUE[letters[i]];
    const next = i + 1 < letters.length ? ROMAN_VALUE[letters[i + 1]] : 0;
    total += value < next ? -value : value;
  }

  // Round-tripping rejects IIII, VX, IC and friends without a table of valid forms.
  return total > 0 && total <= MAX_PLAUSIBLE_ARC && numberToRoman(total) === roman.toUpperCase()
    ? total
    : null;
}

export function numberToRoman(value: number): string {
  const table: [number, string][] = [
    [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let left = value;
  let out = '';
  for (const [n, numeral] of table) {
    while (left >= n) {
      out += numeral;
      left -= n;
    }
  }
  return out;
}

/**
 * Every arc this text refers to, in the order it names them, de-duplicated.
 * `Prologue` counts as arc 0 wherever it appears.
 */
export function arcReferences(text: string): ArcNumber[] {
  const found: ArcNumber[] = [];

  for (const match of text.matchAll(/\bPrologue\b|\bArc\s+([IVXLC]+)\b/gi)) {
    const numeral = match[1];
    const arc = numeral === undefined ? 0 : romanToNumber(numeral);
    if (arc !== null && !found.includes(arc)) found.push(arc);
  }

  return found;
}

/** The earliest arc this text names, or null if it names none. */
export function firstArc(text: string): ArcNumber | null {
  const arcs = arcReferences(text);
  return arcs.length ? Math.min(...arcs) : null;
}

/** The latest arc this text names, or null if it names none. */
export function latestArc(text: string): ArcNumber | null {
  const arcs = arcReferences(text);
  return arcs.length ? Math.max(...arcs) : null;
}

/** `0` reads as "Prologue", everything else as "Arc VII". */
export function describeArc(arc: ArcNumber): string {
  return arc === 0 ? 'Prologue' : `Arc ${numberToRoman(arc)}`;
}
