import { GameState, Result, newGame } from './game-state';
import {
  addLedgerLine,
  ledgerTotals,
  newLedgerId,
  projectTreasury,
  removeLedgerLine,
  runway,
  settleLedger,
  settleLines,
  treasuryHistory,
  updateLedgerLine,
} from './ledger';
import { LedgerLine } from './seed-types';
import { endTurn } from './turn';
import { RULES, SEED } from './testing';

const unwrap = (r: Result): GameState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const line = (id: string, kind: LedgerLine['kind'], amount: number, extra: Partial<LedgerLine> = {}): LedgerLine => ({
  id,
  kind,
  name: id,
  amount,
  turnsLeft: null,
  ...extra,
});
const withBooks = (treasury: number, ledger: LedgerLine[]): GameState => {
  const s = newGame(SEED, RULES, 5);
  return { ...s, castle: { ...s.castle, treasury, ledger } };
};

describe('settling the books', () => {
  it('takes income first, then pays each cost in order', () => {
    const r = settleLines(1000, [line('wages', 'wage', 1500), line('wine', 'income', 800), line('press', 'upkeep', 200)]);
    expect(r.treasury).toBe(100);
    expect(r.settled).toEqual([
      { lineId: 'wine', name: 'wine', kind: 'income', delta: 800, paid: true },
      { lineId: 'wages', name: 'wages', kind: 'wage', delta: -1500, paid: true },
      { lineId: 'press', name: 'press', kind: 'upkeep', delta: -200, paid: true },
    ]);
  });

  it('leaves a cost unpaid when the coffers cannot cover it, and never goes below 0', () => {
    const r = settleLines(500, [line('mages', 'wage', 1500), line('smiths', 'wage', 400)]);
    expect(r.treasury).toBe(100);
    expect(r.settled.map((s) => [s.lineId, s.delta, s.paid])).toEqual([
      ['mages', 0, false],
      ['smiths', -400, true],
    ]);
  });

  it('ticks every line down, paid or not, and drops a line after its last turn', () => {
    const r = settleLines(0, [line('troupe', 'contract', 1000, { turnsLeft: 1 }), line('levy', 'income', 100, { turnsLeft: 3 }), line('ward', 'upkeep', 50)]);
    expect(r.lines.map((l) => [l.id, l.turnsLeft])).toEqual([
      ['levy', 2],
      ['ward', null],
    ]);
    expect(r.settled.find((s) => s.lineId === 'troupe')).toMatchObject({ paid: false, delta: 0 });
  });

  it('settles the state: treasury and remaining lines', () => {
    const { state, settled } = settleLedger(withBooks(10000, [line('wine', 'income', 2400), line('ancora', 'wage', 500, { turnsLeft: 1 })]));
    expect(state.castle.treasury).toBe(11900);
    expect(state.castle.ledger.map((l) => l.id)).toEqual(['wine']);
    expect(settled).toHaveLength(2);
  });

  it('totals a turn at the usual amounts', () => {
    expect(ledgerTotals([line('wine', 'income', 2400, { low: 0 }), line('ancora', 'wage', 500), line('press', 'upkeep', 400)])).toEqual({
      income: 2400,
      outgoing: 900,
      net: 1500,
    });
  });
});

describe('the projection', () => {
  it('runs the books forward from the current turn, ending lines when their turns run out', () => {
    const s = withBooks(171200, [
      line('wine', 'income', 2400, { low: 0 }),
      line('rats', 'income', 3000),
      line('levy', 'income', 5000),
      line('retainers', 'wage', 3550),
      line('machinery', 'upkeep', 1200),
      line('entertainers', 'contract', 1000, { turnsLeft: 1 }),
    ]);
    const p = projectTreasury(s, 3);
    expect(p.map((t) => t.turn)).toEqual([2, 3, 4]);
    expect(p.map((t) => t.treasury)).toEqual([175850, 181500, 187150]);
    // Worst case: no wine sold at all.
    expect(p.map((t) => t.low)).toEqual([173450, 176700, 179950]);
    expect(p.map((t) => t.high)).toEqual([175850, 181500, 187150]);
  });

  it('counts costs at their most and income at its least in the worst case', () => {
    const p = projectTreasury(withBooks(1000, [line('rents', 'income', 500, { low: 100, high: 800 }), line('mages', 'wage', 300, { low: 200, high: 600 })]), 1);
    expect(p[0]).toEqual({ turn: 2, treasury: 1200, low: 500, high: 1600 });
  });

  it('says how long the coffers last when the books run at a loss', () => {
    expect(runway(withBooks(1000, [line('wages', 'wage', 300)]))).toBe(3);
    expect(runway(withBooks(1000, [line('wages', 'wage', 300), line('wine', 'income', 300)]))).toBeNull();
    expect(runway(withBooks(1000, [line('troupe', 'contract', 300, { turnsLeft: 2 })]))).toBeNull();
    expect(runway(withBooks(0, [line('wages', 'wage', 1)]))).toBe(0);
  });
});

describe('the record of the coffers', () => {
  it('logs each turn\'s start and end, and starts the next turn where the last one ended', () => {
    let s = withBooks(50000, [line('wine', 'income', 2000)]);
    s = { ...s, castle: { ...s.castle, turnStartTreasury: 50000 } };
    s = endTurn(s, RULES);
    expect(s.log[0].treasury).toEqual({ start: 50000, end: 52000 });
    expect(s.log[0].ledger).toEqual([{ lineId: 'wine', name: 'wine', kind: 'income', delta: 2000, paid: true }]);
    expect(s.castle.turnStartTreasury).toBe(52000);

    // Gold spent during a turn shows in that turn's end, not its start.
    s = { ...s, castle: { ...s.castle, treasury: s.castle.treasury - 5000 } };
    s = endTurn(s, RULES);
    expect(s.log[1].treasury).toEqual({ start: 52000, end: 49000 });
    expect(treasuryHistory(s)).toEqual([
      { turn: 1, treasury: 50000 },
      { turn: 2, treasury: 52000 },
      { turn: 3, treasury: 49000 },
    ]);
    // Mid-turn, the last point is what is in the coffers now.
    s = { ...s, castle: { ...s.castle, treasury: 40000 } };
    expect(treasuryHistory(s).at(-1)).toEqual({ turn: 3, treasury: 40000 });
  });
});

describe('the DM edits the books', () => {
  const s = withBooks(0, []);

  it('adds a line with a readable, unique id', () => {
    const one = unwrap(addLedgerLine(s, { kind: 'income', name: "Tom's Winery", amount: 2400, low: 0, turnsLeft: null }));
    const two = unwrap(addLedgerLine(one, { kind: 'income', name: "Tom's Winery", amount: 100, turnsLeft: 2 }));
    expect(two.castle.ledger.map((l) => l.id)).toEqual(['tom-s-winery', 'tom-s-winery-2']);
    expect(two.castle.ledger[0]).toEqual({ id: 'tom-s-winery', kind: 'income', name: "Tom's Winery", amount: 2400, low: 0, turnsLeft: null });
    expect(newLedgerId([], '  ')).toBe('line');
    // The entertainers' contract keeps its id to itself.
    expect(newLedgerId([], 'Entertainers')).toBe('entertainers-2');
  });

  it('refuses lines that make no sense', () => {
    const bad = (input: object) => addLedgerLine(s, { kind: 'wage', name: 'Healers', amount: 450, turnsLeft: null, ...input });
    expect(bad({ name: ' ' })).toEqual({ ok: false, error: 'A ledger line needs a name' });
    expect(bad({ amount: -1 }).ok).toBe(false);
    expect(bad({ low: 500 }).ok).toBe(false);
    expect(bad({ high: 100 }).ok).toBe(false);
    expect(bad({ turnsLeft: 0 }).ok).toBe(false);
    expect(bad({ kind: 'tithe' }).ok).toBe(false);
  });

  it('changes and removes a line', () => {
    const one = unwrap(addLedgerLine(s, { kind: 'wage', name: 'Couriers', amount: 300, turnsLeft: null }));
    const changed = unwrap(updateLedgerLine(one, 'couriers', { amount: 350.4, turnsLeft: 3 }));
    expect(changed.castle.ledger[0]).toMatchObject({ id: 'couriers', amount: 350, turnsLeft: 3 });
    expect(updateLedgerLine(one, 'nobody', { amount: 1 }).ok).toBe(false);
    expect(unwrap(removeLedgerLine(changed, 'couriers')).castle.ledger).toEqual([]);
    expect(removeLedgerLine(changed, 'nobody').ok).toBe(false);
  });
});

describe('a line kept from the table', () => {
  it('keeps the mark, and drops it when the DM unticks it', () => {
    let s = newGame(SEED, RULES, 1);
    const r = addLedgerLine(s, { kind: 'wage', name: 'A spy', amount: 100, turnsLeft: null, private: true });
    if (!r.ok) throw new Error(r.error);
    s = r.state;
    expect(s.castle.ledger[0].private).toBe(true);
    const u = updateLedgerLine(s, s.castle.ledger[0].id, { private: false });
    if (!u.ok) throw new Error(u.error);
    expect('private' in u.state.castle.ledger[0]).toBe(false);
  });
});
