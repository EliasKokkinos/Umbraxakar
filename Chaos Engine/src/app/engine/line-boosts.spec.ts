import { facilityValue } from './castle';
import { chooseCommander } from './commanders';
import { applyEffect, describeEffect } from './effects';
import { GameState, Result, newGame } from './game-state';
import { regionAt } from './geometry';
import { addLedgerLine, lineInForce, updateLedgerLine } from './ledger';
import { Rng } from './rng';
import { boostProblems, validateSeed } from './seed-validation';
import { tableTreasury } from './table-view';
import { RULES as R, SEED } from './testing';
import { endTurn } from './turn';

const unwrap = (r: Result): GameState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const healer = { kind: 'wage' as const, name: 'A healer from John’s drive', amount: 1500, turnsLeft: null, boost: { facilityId: 'healers-hall', key: 'healSlots', delta: 1 } };
const slots = (s: GameState) => facilityValue(s, R, 'healers-hall', 'healSlots');

describe('lines in the books that do something', () => {
  it('raises a castle number while the line is paid, from the turn it is hired', () => {
    const s = newGame(SEED, R, 3);
    const before = slots(s);
    const hired = unwrap(addLedgerLine(s, healer));
    expect(slots(hired)).toBe(before + 1);
    const paid = endTurn(unwrap(chooseCommander(hired, 'morgran', R)), R);
    expect(lineInForce(paid, paid.castle.ledger[0])).toBe(true);
    expect(slots(paid)).toBe(before + 1);
  });

  it('stops in a turn the wage goes unpaid, and comes back when it is paid again', () => {
    let s = unwrap(addLedgerLine(newGame(SEED, R, 3), healer));
    const before = slots(s) - 1;
    s = { ...s, castle: { ...s.castle, treasury: 0 } };
    s = endTurn(unwrap(chooseCommander(s, 'morgran', R)), R);
    expect(lineInForce(s, s.castle.ledger[0])).toBe(false);
    expect(slots(s)).toBe(before);
    s = { ...s, castle: { ...s.castle, treasury: 10000 } };
    s = endTurn(unwrap(chooseCommander(s, 'morgran', R)), R);
    expect(slots(s)).toBe(before + 1);
  });

  it('is changed and taken off with the line', () => {
    const s = unwrap(addLedgerLine(newGame(SEED, R, 3), healer));
    const id = s.castle.ledger[0].id;
    const none = unwrap(updateLedgerLine(s, id, { boost: undefined }));
    expect(none.castle.ledger[0].boost).toBeUndefined();
    expect(addLedgerLine(s, { ...healer, name: 'Bad', boost: { ...healer.boost, delta: 0 } }).ok).toBe(false);
  });

  it('shows on the TV in words, except for a line kept from the table', () => {
    let s = unwrap(addLedgerLine(newGame(SEED, R, 3), healer));
    s = unwrap(addLedgerLine(s, { kind: 'upkeep', name: 'A secret press', amount: 500, turnsLeft: null, private: true, boost: { facilityId: 'winery', key: 'casksPerTurn', delta: 1 } }));
    const t = tableTreasury(s, R);
    expect(t.lines.find((l) => l.name === healer.name)?.boost).toBe('Healers’ Hall: healing slots +1'.replace('’', "'"));
    const json = JSON.stringify(t);
    expect(json).not.toContain('casks');
    expect(json).not.toContain('A secret press');
  });

  it('is checked in the seed and in matters', () => {
    expect(boostProblems({ facilityId: 'healers-hall', key: 'healSlots', delta: 1 }, SEED.castle.facilities)).toEqual([]);
    expect(boostProblems({ facilityId: 'nowhere', key: 'healSlots', delta: 1 }, SEED.castle.facilities)).toEqual(['boost names unknown facility nowhere']);
    expect(boostProblems({ facilityId: 'winery', key: 'healSlots', delta: 0 }, SEED.castle.facilities)).toHaveLength(2);
    const bad = { ...SEED, castle: { ...SEED.castle, ledger: [{ id: 'x', ...healer, boost: { facilityId: 'forge', key: 'nothing', delta: 1 } }] } };
    expect(validateSeed(bad)).toContain('Ledger line x: boost: forge has no number nothing');
  });

  it('reads plainly when a matter puts one on the books', () => {
    const s = newGame(SEED, R, 3);
    expect(describeEffect({ kind: 'ledgerLine', line: healer }, s, R)).toBe(
      "On the books: A healer from John’s drive, −1,500 a turn, for good; while paid, Healers' Hall: healing slots +1",
    );
  });
});

describe('new portals as an effect', () => {
  const s = newGame(SEED, R, 3);
  const open = (st: GameState) => st.events.portals.filter((p) => p.status === 'open').length;

  it('tears open portals on land, rolling the reckoning’s dice when given', () => {
    const rng = new Rng(99);
    const r = applyEffect(s, { kind: 'openPortals', count: 2 }, R, { source: 'test', turn: 1, rng });
    if (!r.ok) throw new Error(r.error);
    expect(open(r.state.state) - open(s)).toBe(2);
    expect(r.state.state.rngState).toBe(s.rngState);
    expect(r.state.notes).toEqual(['2 new portals']);
  });

  it('rolls from the game’s own dice without them, and keeps to a region when named', () => {
    const r = applyEffect(s, { kind: 'openPortals', count: 2, regionId: 'lether' }, R, { source: 'test', turn: 1 });
    if (!r.ok) throw new Error(r.error);
    const created = r.state.state.events.portals.slice(s.events.portals.length);
    expect(created).toHaveLength(2);
    for (const p of created) expect(regionAt(p.position, R.map.map.regions)?.id).toBe('lether');
    expect(r.state.state.rngState).not.toBe(s.rngState);
    expect(describeEffect({ kind: 'openPortals', count: 2, regionId: 'lether' }, s, R)).toBe('2 new portals torn open in Lether');
  });
});
