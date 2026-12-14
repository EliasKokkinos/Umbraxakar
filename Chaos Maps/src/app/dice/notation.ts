/**
 * Dice notation: reading a formula and rolling it.
 *
 * Pure functions over plain data, like the grid engine, so every rule here is tested without
 * a browser. **Nothing in `src/app/dice/` may import Angular.**
 *
 * A formula is a sum of terms: dice (`2d6`, `d20`, `d%`), dice keeping their highest or lowest
 * (`4d6kh3`, `2d20kl1`) and whole numbers (`+5`, `-1`). That covers every roll a 5e stat block
 * prints and everything a DM types in a hurry. Anything else is refused with a reason, never
 * guessed at.
 */

export interface DiceTerm {
  kind: 'dice';
  sign: 1 | -1;
  count: number;
  sides: number;
  /** Keep only the highest or lowest `n` of the dice rolled. */
  keep?: { which: 'high' | 'low'; n: number };
}

export interface ConstTerm {
  kind: 'const';
  sign: 1 | -1;
  value: number;
}

export type Term = DiceTerm | ConstTerm;

export interface Formula {
  terms: Term[];
}

/** One die as it fell. `kept` is false for a die dropped by advantage or `kh`/`kl`. */
export interface DieRoll {
  sides: number;
  value: number;
  kept: boolean;
}

export interface TermRoll {
  term: Term;
  dice: DieRoll[];
  subtotal: number;
}

export interface FormulaRoll {
  formula: Formula;
  terms: TermRoll[];
  total: number;
}

/** A die: given its number of sides, a whole number from 1 to that many. */
export type Rng = (sides: number) => number;

export const DICE_LIMITS = { count: 100, sides: 1000, totalDice: 200, constant: 10_000, length: 200 } as const;

export type ParseResult = { ok: true; formula: Formula } | { ok: false; error: string };

const TERM = /^(\d*)d(\d+|%)(?:(kh|kl)(\d+))?$/i;

/** Read a formula such as `2d6 + 3`, `d20+5`, `4d6kh3` or `1d8 + 1d6 - 1`. */
export function parseFormula(text: string): ParseResult {
  const source = text.replace(/\s+/g, '').replace(/[−–—]/g, '-');
  if (!source) return { ok: false, error: 'Type a roll, such as 2d6+3.' };
  if (source.length > DICE_LIMITS.length) return { ok: false, error: 'That roll is too long.' };
  const tokens = source.match(/[+-]?[^+-]+/g);
  if (!tokens || tokens.join('') !== source) return { ok: false, error: `"${text}" is not a roll.` };

  const terms: Term[] = [];
  let dice = 0;
  for (const token of tokens) {
    const sign: 1 | -1 = token.startsWith('-') ? -1 : 1;
    const body = token.replace(/^[+-]/, '');
    if (/^\d+$/.test(body)) {
      const value = Number(body);
      if (value > DICE_LIMITS.constant) return { ok: false, error: `${value} is too large.` };
      terms.push({ kind: 'const', sign, value });
      continue;
    }
    const m = TERM.exec(body);
    if (!m) return { ok: false, error: `"${body}" is not a die. Write it like 2d6 or d20.` };
    const count = m[1] ? Number(m[1]) : 1;
    const sides = m[2] === '%' ? 100 : Number(m[2]);
    if (count < 1 || count > DICE_LIMITS.count) return { ok: false, error: `Roll between 1 and ${DICE_LIMITS.count} dice at a time.` };
    if (sides < 2 || sides > DICE_LIMITS.sides) return { ok: false, error: `A die needs between 2 and ${DICE_LIMITS.sides} sides.` };
    const term: DiceTerm = { kind: 'dice', sign, count, sides };
    if (m[3]) {
      const n = Number(m[4]);
      if (n < 1 || n > count) return { ok: false, error: `Keep between 1 and ${count} of ${count}d${sides}.` };
      term.keep = { which: m[3].toLowerCase() === 'kh' ? 'high' : 'low', n };
    }
    dice += count;
    terms.push(term);
  }
  if (dice > DICE_LIMITS.totalDice) return { ok: false, error: `At most ${DICE_LIMITS.totalDice} dice in one roll.` };
  return { ok: true, formula: { terms } };
}

/** A formula known to be valid, for presets written in code and in specs. */
export function formula(text: string): Formula {
  const parsed = parseFormula(text);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.formula;
}

/** The formula written out the way a stat block prints it: `2d6 + 3`, `2d20kh1 + 5`. */
export function formulaText(f: Formula): string {
  return f.terms
    .map((t, i) => {
      const body =
        t.kind === 'const'
          ? String(t.value)
          : `${t.count}d${t.sides}${t.keep ? (t.keep.which === 'high' ? 'kh' : 'kl') + t.keep.n : ''}`;
      if (i === 0) return t.sign < 0 ? `-${body}` : body;
      return `${t.sign < 0 ? ' - ' : ' + '}${body}`;
    })
    .join('');
}

/** The constant part of a formula: the `+5` in `d20 + 5`. */
export function modifierOf(f: Formula): number {
  return f.terms.reduce((sum, t) => (t.kind === 'const' ? sum + t.sign * t.value : sum), 0);
}

/** The average result, as a stat block prints it before the brackets (rounded down). */
export function average(f: Formula): number {
  let sum = 0;
  for (const t of f.terms) {
    if (t.kind === 'const') sum += t.sign * t.value;
    else if (!t.keep) sum += t.sign * t.count * ((t.sides + 1) / 2);
    else sum += t.sign * t.keep.n * ((t.sides + 1) / 2); // close enough for a hint; never used in a rule
  }
  return Math.floor(sum);
}

/**
 * Roll a formula.
 *
 * `crit` doubles the dice of every dice term, the 5e rule for a critical hit: roll the attack's
 * damage dice twice and add the modifiers once.
 */
export function rollFormula(f: Formula, rng: Rng, options: { crit?: boolean } = {}): FormulaRoll {
  const terms: TermRoll[] = f.terms.map((term) => {
    if (term.kind === 'const') return { term, dice: [], subtotal: term.sign * term.value };
    const count = options.crit && !term.keep ? term.count * 2 : term.count;
    const dice: DieRoll[] = [];
    for (let i = 0; i < count; i++) dice.push({ sides: term.sides, value: clampDie(rng(term.sides), term.sides), kept: true });
    if (term.keep) markKept(dice, term.keep);
    const sum = dice.reduce((s, d) => (d.kept ? s + d.value : s), 0);
    return { term, dice, subtotal: term.sign * sum };
  });
  return { formula: f, terms, total: terms.reduce((s, t) => s + t.subtotal, 0) };
}

function clampDie(value: number, sides: number): number {
  return Number.isInteger(value) && value >= 1 && value <= sides ? value : 1;
}

/** Keep the highest (or lowest) n; ties keep the earlier die, so the result is stable. */
function markKept(dice: DieRoll[], keep: { which: 'high' | 'low'; n: number }): void {
  const order = dice
    .map((d, i) => ({ d, i }))
    .sort((a, b) => (keep.which === 'high' ? b.d.value - a.d.value : a.d.value - b.d.value) || a.i - b.i);
  const kept = new Set(order.slice(0, keep.n).map((o) => o.i));
  dice.forEach((d, i) => (d.kept = kept.has(i)));
}

/** Every die in a roll, in order. */
export function diceOf(roll: FormulaRoll): DieRoll[] {
  return roll.terms.flatMap((t) => t.dice);
}

export type RollMode = 'normal' | 'advantage' | 'disadvantage';

/**
 * The same formula rolled with advantage or disadvantage: its first single d20 becomes
 * `2d20kh1` or `2d20kl1`. A formula without a lone d20 is returned unchanged.
 */
export function withMode(f: Formula, mode: RollMode): Formula {
  if (mode === 'normal') return f;
  const at = f.terms.findIndex((t) => t.kind === 'dice' && t.sides === 20 && t.count === 1 && !t.keep && t.sign > 0);
  if (at < 0) return f;
  const terms = f.terms.slice();
  terms[at] = { kind: 'dice', sign: 1, count: 2, sides: 20, keep: { which: mode === 'advantage' ? 'high' : 'low', n: 1 } };
  return { terms };
}

/** The d20 that decided a roll (the kept one), or null if it has none. */
export function naturalD20(roll: FormulaRoll): number | null {
  for (const t of roll.terms) {
    if (t.term.kind !== 'dice' || t.term.sides !== 20) continue;
    const kept = t.dice.filter((d) => d.kept);
    if (kept.length === 1) return kept[0].value;
  }
  return null;
}

/**
 * A fair die from the browser's crypto source.
 *
 * Rejection sampling, so every face is exactly as likely: `value % sides` alone would favour
 * the low faces of any die whose size does not divide 2^32. `getRandomValues` works on plain
 * http, which the Umbrel is.
 */
export function cryptoRng(): Rng {
  const buffer = new Uint32Array(64);
  let at = buffer.length;
  const next = () => {
    if (at >= buffer.length) {
      globalThis.crypto.getRandomValues(buffer);
      at = 0;
    }
    return buffer[at++];
  };
  return (sides: number) => {
    const limit = Math.floor(0x1_0000_0000 / sides) * sides;
    let x = next();
    while (x >= limit) x = next();
    return (x % sides) + 1;
  };
}
