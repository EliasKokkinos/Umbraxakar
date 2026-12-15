// The deck as shipped in data/matters.json: every matter works, and a matter marked as a draft
// waits for the DM.
import { bringMatter, readyMatters, settleMatter } from './council';
import { applyEffects } from './effects';
import { GameState, Rules, newGame } from './game-state';
import { MatterSeed, OutcomeSeed } from './seed-types';
import { validateSeed } from './seed-validation';
import { RULES, SEED } from './testing';

const deck = RULES.council.matters;
const approved = (m: MatterSeed): Rules => ({
  ...RULES,
  council: { ...RULES.council, matters: deck.map((x) => (x.id === m.id ? { ...x, draft: false } : x)) },
});

describe('the deck as shipped', () => {
  it('validates', () => {
    expect(validateSeed(SEED)).toEqual([]);
  });

  it('holds a draft back from the table, even when its condition is met', () => {
    const asDrafts: Rules = { ...RULES, council: { ...RULES.council, matters: deck.map((m) => ({ ...m, draft: true })) } };
    let s = newGame(SEED, asDrafts, 2);
    s = { ...s, castle: { ...s.castle, treasury: 1000 } };
    expect(readyMatters(s, asDrafts)).toEqual([]);
    for (const m of deck) expect(bringMatter(s, m.id, asDrafts).ok).toBe(false);
  });

  it('ships no drafts: every matter is the DM’s to bring', () => {
    expect(deck.filter((m) => m.draft).map((m) => m.id)).toEqual([]);
  });

  describe.each(deck.map((m) => [m.id, m] as const))('%s, once approved', (_id, m) => {
    const rules = approved(m);
    // Brought straight onto the docket, as the DM would bring it or another matter would.
    const atTable = (): GameState => {
      const s = newGame(SEED, rules, 5);
      const brought = bringMatter(s, m.id, rules);
      if (brought.ok) return brought.state;
      return { ...s, council: { ...s.council, docket: [{ matterId: m.id, broughtTurn: 1, deadlineTurn: null, asideTurn: null }] } };
    };

    it('can be settled on every course', () => {
      for (const c of m.courses) {
        const settled = settleMatter(atTable(), m.id, c.id, rules);
        expect(settled.ok ? '' : settled.error).toBe('');
      }
    });

    it('applies every outcome and its lapse', () => {
      const outcomes: OutcomeSeed[] = [m.lapse, ...m.courses.flatMap((c) => (c.outcome.kind === 'certain' ? [c.outcome] : [c.outcome.success, c.outcome.failure]))];
      for (const o of outcomes) {
        const applied = applyEffects(newGame(SEED, rules, 5), o.effects, rules, { source: m.title, turn: 1 });
        expect(applied.ok ? '' : applied.error).toBe('');
      }
    });

    it('speaks to the table in words, never in ids', () => {
      const words = [m.title, m.from, m.text, ...m.courses.flatMap((c) => [c.title, c.pitch, c.expect])];
      for (const w of words) expect(w).not.toMatch(/[a-z]+-[a-z]+-?\d|\[P\]|TODO/);
    });
  });
});
