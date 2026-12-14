import { applyEffect, applyEffects, describeEffect } from './effects';
import { facilityValue } from './castle';
import { GameState, newGame, resourceById } from './game-state';
import { Effect } from './seed-types';
import { COUNCIL_RULES as R, SEED, portal } from './testing';

const ctx = { source: 'A test', turn: 1 };
const run = (s: GameState, e: Effect) => {
  const r = applyEffect(s, e, R, ctx);
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

describe('effects', () => {
  const s = newGame(SEED, R, 3);

  it('moves gold, never below empty', () => {
    expect(run(s, { kind: 'gold', amount: 1500 }).state.castle.treasury).toBe(s.castle.treasury + 1500);
    expect(run(s, { kind: 'gold', amount: -1e9 }).state.castle.treasury).toBe(0);
  });

  it('puts a line on the books', () => {
    const a = run(s, { kind: 'ledgerLine', line: { kind: 'income', name: 'Scadrian rents', amount: 800, turnsLeft: null } });
    expect(a.state.castle.ledger.map((l) => l.name)).toEqual(['Scadrian rents']);
    expect(a.notes).toEqual(['On the books: Scadrian rents']);
  });

  it('sways the morale of one resource, a tag or a faction, within the limits', () => {
    const one = run(s, { kind: 'morale', target: { resourceId: 'korlat' }, delta: 5 }).state;
    expect(resourceById(one, 'korlat')!.morale).toBe(5);
    const humans = run(s, { kind: 'morale', target: { tag: 'human' }, delta: -1 });
    const before = s.resources.filter((r) => r.tags.includes('human'));
    expect(humans.notes).toEqual([`Morale -1 for ${before.length}`]);
    for (const r of before) expect(resourceById(humans.state, r.id)!.morale).toBe(Math.max(1, r.morale - 1));
    const malazans = run(s, { kind: 'morale', target: { faction: 'Malazan Empire' }, delta: 1 }).state;
    expect(resourceById(malazans, 'malazan-legion-1')!.morale).toBe(5);
    expect(run(s, { kind: 'morale', target: { tag: 'no-such-tag' }, delta: 1 }).notes).toEqual(['Morale: no one to reach']);
  });

  it('brings a resource into the Company, or takes one out of play and out of the field', () => {
    const locked = s.resources.find((r) => r.locked)!;
    expect(resourceById(run(s, { kind: 'unlock', resourceId: locked.id }).state, locked.id)!.locked).toBe(false);
    const out = run(s, { kind: 'lock', resourceId: 'korlat', reason: 'Gone north' }).state;
    expect(resourceById(out, 'korlat')).toMatchObject({ locked: true, lockReason: 'Gone north' });
  });

  it('changes the open portals of a region, or all of them, within their limits, and can close them', () => {
    const p = (id: string, regionId: string | null, status: 'open' | 'closed' = 'open') => portal({ id, regionId, status, impact: 5, difficulty: 5 });
    const world = { ...s, events: { ...s.events, portals: [p('a', 'lether'), p('b', 'genabackis'), p('c', 'lether', 'closed')] } };
    const lether = run(world, { kind: 'portals', regionId: 'lether', impact: -2, difficulty: 10 });
    expect(lether.state.events.portals.map((x) => [x.impact, x.difficulty])).toEqual([[3, R.events.portal.maxDifficulty], [5, 5], [5, 5]]);
    expect(lether.notes[0]).toBe('1 portal in lether: Impact -2, Difficulty +10');
    const closed = run(world, { kind: 'portals', close: true }).state;
    expect(closed.events.portals.map((x) => x.status)).toEqual(['closed', 'closed', 'closed']);
  });

  it('finds a temple and eases its activation', () => {
    const hidden = s.events.temples.find((t) => !t.discovered)!;
    const t = run(s, { kind: 'temple', templeId: hidden.id, discover: true, difficulty: -2 }).state.events.temples.find((x) => x.id === hidden.id)!;
    expect(t).toMatchObject({ discovered: true, hidden: false, activationDifficulty: Math.max(1, hidden.activationDifficulty - 2) });
  });

  it('counts civilians lost', () => {
    expect(run(s, { kind: 'civilians', amount: 25 }).state.events.civilianDeaths).toBe(s.events.civilianDeaths + 25);
  });

  it('queues a follow-up from the turn being reckoned', () => {
    const q = run(s, { kind: 'followUp', matterId: 'truth', inTurns: 2 }).state;
    expect(q.council.queued).toEqual([{ matterId: 'truth', readyTurn: 3 }]);
    expect(run(s, { kind: 'followUp', matterId: 'nope' }).notes).toEqual(['Follow-up: no matter nope']);
  });

  it('boosts a castle number for some castle phases', () => {
    const b = run(s, { kind: 'facility', facilityId: 'healers-hall', key: 'healSlots', delta: 1, turns: 2 }).state;
    expect(facilityValue(b, R, 'healers-hall', 'healSlots')).toBe(facilityValue(s, R, 'healers-hall', 'healSlots') + 1);
    expect(b.castle.boosts[0]).toMatchObject({ turnsLeft: 2, source: 'A test' });
    expect(applyEffect(s, { kind: 'facility', facilityId: 'healers-hall', key: 'healSlots', delta: 1, turns: 0 }, R, ctx).ok).toBe(false);
  });

  it('applies several in order, or none when one fails', () => {
    const both = applyEffects(s, [{ kind: 'gold', amount: 100 }, { kind: 'civilians', amount: 1 }], R, ctx);
    expect(both.ok && both.state.notes).toEqual(['Gold +100', 'Civilians lost +1']);
    const bad = applyEffects(s, [{ kind: 'gold', amount: 100 }, { kind: 'ledgerLine', line: { kind: 'income', name: '', amount: 1, turnsLeft: null } }], R, ctx);
    expect(bad.ok).toBe(false);
  });
});

describe('effects in plain words', () => {
  const s = newGame(SEED, R, 3);
  const say = (e: Effect) => describeEffect(e, s, R);

  it('names what the DM knows', () => {
    expect(say({ kind: 'gold', amount: -5000 })).toBe('5,000 gp out of the coffers');
    expect(say({ kind: 'ledgerLine', line: { kind: 'contract', name: 'Moranth loan', amount: 2500, turnsLeft: 10 } })).toBe('On the books: Moranth loan, −2,500 a turn, for 10 turns');
    expect(say({ kind: 'morale', target: { resourceId: 'korlat' }, delta: -1 })).toBe('Morale −1 for Korlat');
    expect(say({ kind: 'morale', target: { faction: 'Malazan Empire' }, delta: 2 })).toBe('Morale +2 for the Malazan Empire');
    expect(say({ kind: 'portals', regionId: 'lether', close: true })).toBe('Every open portal in Lether: closed');
    expect(say({ kind: 'followUp', matterId: 'truth' })).toBe('Brings The truth of the envoy, next turn');
    expect(say({ kind: 'facility', facilityId: 'healers-hall', key: 'healSlots', delta: 1, turns: 3 })).toBe("Healers' Hall: healSlots +1 for 3 turns");
    expect(say({ kind: 'civilians', amount: 25 })).toBe('25 civilians lost');
  });
});
