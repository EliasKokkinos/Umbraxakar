import { describe, expect, it } from 'vitest';
import { average, cryptoRng, diceOf, formula, formulaText, modifierOf, naturalD20, parseFormula, rollFormula, withMode } from './notation';
import { maxRng, scripted } from './testing';

describe('parseFormula', () => {
  it('reads the rolls a stat block prints and a DM types', () => {
    expect(formulaText(formula('2d6+3'))).toBe('2d6 + 3');
    expect(formulaText(formula('d20 + 5'))).toBe('1d20 + 5');
    expect(formulaText(formula('4d12 + 12'))).toBe('4d12 + 12');
    expect(formulaText(formula('1d8 + 1d6 - 1'))).toBe('1d8 + 1d6 - 1');
    expect(formulaText(formula('4d6kh3'))).toBe('4d6kh3');
    expect(formulaText(formula('2d20kl1'))).toBe('2d20kl1');
    expect(formulaText(formula('d%'))).toBe('1d100');
    expect(formulaText(formula('7'))).toBe('7');
  });

  it('accepts the minus signs a PDF pastes', () => {
    expect(formulaText(formula('1d6 − 1'))).toBe('1d6 - 1');
    expect(formulaText(formula('1d6 – 1'))).toBe('1d6 - 1');
  });

  it('refuses what it cannot read, with a reason', () => {
    for (const bad of ['', 'fireball', '2d', 'd1', '0d6', '101d6', '2d6x', '1d6+', '4d6kh5', '3d20001', '2d6**2']) {
      const r = parseFormula(bad);
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
    }
  });

  it('caps the number of dice in one roll', () => {
    expect(parseFormula('100d6 + 100d6').ok).toBe(true);
    expect(parseFormula('100d6 + 100d6 + 1d6').ok).toBe(false);
  });

  it('knows the modifier and the printed average', () => {
    expect(modifierOf(formula('4d12 + 12'))).toBe(12);
    expect(average(formula('4d12 + 12'))).toBe(38);
    expect(average(formula('2d6'))).toBe(7);
    expect(average(formula('1d6 + 2'))).toBe(5);
  });
});

describe('rollFormula', () => {
  it('adds the dice and the constants', () => {
    const r = rollFormula(formula('2d6 + 3'), scripted([4, 5]));
    expect(r.total).toBe(12);
    expect(diceOf(r).map((d) => d.value)).toEqual([4, 5]);
  });

  it('subtracts a negative term', () => {
    expect(rollFormula(formula('1d8 - 1d4 - 2'), scripted([6, 3])).total).toBe(1);
  });

  it('keeps the highest or the lowest', () => {
    const high = rollFormula(formula('4d6kh3'), scripted([1, 6, 3, 5]));
    expect(high.total).toBe(14);
    expect(diceOf(high).map((d) => d.kept)).toEqual([false, true, true, true]);
    const low = rollFormula(formula('2d20kl1'), scripted([17, 4]));
    expect(low.total).toBe(4);
  });

  it('keeps the earlier die on a tie, so the result is stable', () => {
    const r = rollFormula(formula('2d20kh1'), scripted([9, 9]));
    expect(diceOf(r).map((d) => d.kept)).toEqual([true, false]);
  });

  it('doubles the dice on a critical hit and adds the modifier once', () => {
    const r = rollFormula(formula('2d6 + 3'), scripted([1, 2, 3, 4]), { crit: true });
    expect(diceOf(r)).toHaveLength(4);
    expect(r.total).toBe(13);
  });
});

describe('advantage and disadvantage', () => {
  it('turn the lone d20 into two and keep one', () => {
    expect(formulaText(withMode(formula('1d20 + 7'), 'advantage'))).toBe('2d20kh1 + 7');
    expect(formulaText(withMode(formula('1d20 + 7'), 'disadvantage'))).toBe('2d20kl1 + 7');
    expect(formulaText(withMode(formula('1d20 + 7'), 'normal'))).toBe('1d20 + 7');
  });

  it('leave a formula without a lone d20 alone', () => {
    expect(formulaText(withMode(formula('2d6 + 3'), 'advantage'))).toBe('2d6 + 3');
  });

  it('report the d20 that decided it', () => {
    const r = rollFormula(withMode(formula('1d20 + 7'), 'advantage'), scripted([3, 18]));
    expect(naturalD20(r)).toBe(18);
    expect(r.total).toBe(25);
  });
});

describe('cryptoRng', () => {
  it('only gives faces the die has, and every one of them', () => {
    const rng = cryptoRng();
    for (const sides of [2, 4, 6, 8, 10, 12, 20, 100]) {
      const seen = new Set<number>();
      for (let i = 0; i < sides * 60; i++) {
        const v = rng(sides);
        expect(v).toBeGreaterThanOrEqual(1);
        expect(v).toBeLessThanOrEqual(sides);
        seen.add(v);
      }
      expect(seen.size).toBe(sides);
    }
  });

  it('is fair to a die that does not divide 2^32', () => {
    const rng = cryptoRng();
    const counts = [0, 0, 0, 0, 0, 0];
    const n = 60_000;
    for (let i = 0; i < n; i++) counts[rng(6) - 1]++;
    for (const c of counts) expect(Math.abs(c - n / 6)).toBeLessThan(n / 6 * 0.06);
  });

  it('is what maxRng says for a quick spec', () => {
    expect(rollFormula(formula('3d6'), maxRng).total).toBe(18);
  });
});
