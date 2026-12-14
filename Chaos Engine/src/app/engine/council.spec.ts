import {
  atTable,
  bringMatter,
  occupyRefusal,
  readyMatters,
  recallCourse,
  rollChance,
  runCouncilPhase,
  setAside,
  settleMatter,
  settleOwn,
  withdrawMatter,
} from './council';
import { assign } from './assignment';
import { facilityValue } from './castle';
import { GameState, Result, isOccupied, newGame, resourceById } from './game-state';
import { endTurn } from './turn';
import { resourceView } from './views';
import { COUNCIL_RULES as R, ScriptedRng, SEED, face } from './testing';

const unwrap = (r: Result): GameState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const ready = (s: GameState) => readyMatters(s, R).map((m) => m.matter.id);
const fresh = () => newGame(SEED, R, 11);

describe('the Round Table: what is ready to bring', () => {
  it('lists manual matters, never drafts nor follow-ups not yet queued', () => {
    expect(ready(fresh())).toEqual(['envoy']);
  });

  it('brings a matter on its turn and when its condition holds', () => {
    const s = fresh();
    expect(ready({ ...s, events: { ...s.events, turn: 3 } })).toContain('festival');
    expect(readyMatters({ ...s, events: { ...s.events, turn: 4 } }, R).find((m) => m.matter.id === 'festival')!.why).toBe('Due since turn 3');
    expect(ready({ ...s, castle: { ...s.castle, treasury: 10 } })).toContain('debt');
  });

  it('lists a queued follow-up from its turn', () => {
    const s = { ...fresh(), council: { ...fresh().council, queued: [{ matterId: 'truth', readyTurn: 2 }] } };
    expect(ready(s)).not.toContain('truth');
    expect(ready({ ...s, events: { ...s.events, turn: 2 } })).toContain('truth');
  });
});

describe('the Round Table: the DM at the table', () => {
  it('brings a matter with its deadline counted from this turn, and not twice', () => {
    const s = unwrap(bringMatter(fresh(), 'envoy', R));
    expect(s.council.docket).toEqual([{ matterId: 'envoy', broughtTurn: 1, deadlineTurn: 2, asideTurn: null }]);
    expect(bringMatter(s, 'envoy', R)).toEqual({ ok: false, error: 'An envoy at the gate is already before the table' });
    expect(bringMatter(s, 'drafted', R).ok).toBe(false);
    expect(ready(s)).toEqual([]);
  });

  it('takes no more than its matters a turn; one set aside makes room, and takes it back only with room', () => {
    let s = unwrap(bringMatter(fresh(), 'envoy', R));
    s = unwrap(bringMatter(s, 'festival', R));
    expect(bringMatter(s, 'debt', R)).toEqual({ ok: false, error: 'The table takes 2 matters a turn: set one aside first' });
    s = unwrap(setAside(s, 'festival', true, R));
    expect(atTable(s).map((d) => d.matterId)).toEqual(['envoy']);
    s = unwrap(bringMatter(s, 'debt', R));
    expect(setAside(s, 'festival', false, R).ok).toBe(false);
    expect(settleMatter(s, 'festival', 'hold', R)).toEqual({ ok: false, error: 'That matter is set aside this turn: take it up again first' });
    expect(unwrap(withdrawMatter(s, 'debt')).council.docket.map((d) => d.matterId)).toEqual(['envoy', 'festival']);
  });

  it('settles on a course: pays its gold now and sends it out until it returns', () => {
    const s = unwrap(bringMatter(fresh(), 'envoy', R));
    const settled = unwrap(settleMatter(s, 'envoy', 'pay', R));
    expect(settled.castle.treasury).toBe(s.castle.treasury - 5000);
    expect(settled.council.docket).toEqual([]);
    expect(settled.council.underway).toEqual([{ matterId: 'envoy', courseId: 'pay', title: 'Pay them off', voice: 'coin', settledTurn: 1, returnTurn: 1, occupied: [], bonus: 0 }]);
    const poor = { ...s, castle: { ...s.castle, treasury: 100 } };
    expect(settleMatter(poor, 'envoy', 'pay', R)).toEqual({ ok: false, error: 'Pay them off costs 5,000 gp; the coffers hold less' });
  });

  it('ties up the course\'s resources, or those the DM sends, only when they are free', () => {
    const s = unwrap(bringMatter(fresh(), 'envoy', R));
    const out = unwrap(settleMatter(s, 'envoy', 'scout', R));
    expect(out.council.underway[0]).toMatchObject({ occupied: ['korlat'], returnTurn: 3, bonus: 1 });
    expect(isOccupied(out, 'korlat')).toBe(true);
    expect(resourceView(out, resourceById(out, 'korlat')!, R).status).toBe('On a mission');
    expect(occupyRefusal(out, 'korlat')).toBe('Korlat is busy at the castle');

    const away = unwrap(assign(s, 'bridgeburners', s.events.portals[0].id, R));
    expect(settleMatter(away, 'envoy', 'scout', R, ['bridgeburners'])).toEqual({ ok: false, error: 'Bridgeburners is in the field' });
    const locked = s.resources.find((r) => r.locked)!;
    expect(settleMatter(s, 'envoy', 'scout', R, [locked.id]).ok).toBe(false);
    expect(unwrap(settleMatter(s, 'envoy', 'scout', R, ['malazan-legion-1'])).council.underway[0].occupied).toEqual(['malazan-legion-1']);
  });

  it('settles on a course of the DM\'s own, and recalls a course with nothing back', () => {
    const s = unwrap(bringMatter(fresh(), 'envoy', R));
    expect(settleOwn(s, 'envoy', { title: ' ', text: '', turns: 1 }).ok).toBe(false);
    const own = unwrap(settleOwn(s, 'envoy', { title: 'Marry the envoy', text: '', turns: 1 }));
    expect(own.council.underway[0]).toMatchObject({ courseId: null, ownText: 'Marry the envoy', returnTurn: 2 });
    expect(unwrap(recallCourse(own, 'envoy')).council.underway).toEqual([]);
  });
});

describe('the Round Table: the reckoning', () => {
  it('a certain course returns in its turn and its effects land', () => {
    const s = unwrap(settleMatter(unwrap(bringMatter(fresh(), 'envoy', R)), 'envoy', 'pay', R));
    const { state, results } = runCouncilPhase(s, R, new ScriptedRng([]), 1);
    expect(state.castle.treasury).toBe(s.castle.treasury + 1000);
    expect(results).toEqual([{ matterId: 'envoy', courseId: 'pay', title: 'Pay them off', turn: 1, how: 'certain', text: 'The envoy leaves content.', applied: ['Gold +1000'] }]);
    expect(state.council.underway).toEqual([]);
    expect(state.council.results).toEqual(results);
  });

  it('a rolled course rolls d20 plus its bonus against the DC when it returns, and not before', () => {
    const s = unwrap(settleMatter(unwrap(bringMatter(fresh(), 'envoy', R)), 'envoy', 'scout', R));
    expect(runCouncilPhase(s, R, new ScriptedRng([]), 2).results).toEqual([]);
    const won = runCouncilPhase(s, R, new ScriptedRng([face(11, 20)]), 3);
    expect(won.results[0]).toMatchObject({ how: 'roll', roll: { d20: 11, bonus: 1, total: 12, dc: 12, success: true }, text: 'We learn the truth.' });
    expect(won.state.council.queued).toEqual([{ matterId: 'truth', readyTurn: 4 }]);
    expect(isOccupied(won.state, 'korlat')).toBe(false);
    const lost = runCouncilPhase(s, R, new ScriptedRng([face(10, 20)]), 3);
    expect(lost.results[0].roll!.success).toBe(false);
    expect(lost.state.events.civilianDeaths).toBe(s.events.civilianDeaths + 10);
  });

  it('a natural 20 always succeeds and a natural 1 always fails', () => {
    expect(rollChance(30, 0)).toBe(0.05);
    expect(rollChance(1, 5)).toBe(0.95);
    expect(rollChance(12, 1)).toBe(0.5);
  });

  it('a matter past its deadline lapses with its consequence; one set aside comes back to the table', () => {
    let s = unwrap(bringMatter(fresh(), 'envoy', R));
    s = unwrap(setAside(s, 'envoy', true, R));
    const first = runCouncilPhase(s, R, new ScriptedRng([]), 1);
    expect(first.results).toEqual([]);
    expect(first.state.council.docket[0].asideTurn).toBeNull();
    const second = runCouncilPhase(first.state, R, new ScriptedRng([]), 2);
    expect(second.results[0]).toMatchObject({ matterId: 'envoy', how: 'lapsed', text: 'The envoy leaves unanswered.' });
    expect(second.state.council.docket).toEqual([]);
    expect(ready(second.state)).not.toContain('envoy');
  });

  it('a course of the DM\'s own returns with its words and nothing else', () => {
    const s = unwrap(settleOwn(unwrap(bringMatter(fresh(), 'envoy', R)), 'envoy', { title: 'Wait', text: 'We waited.', turns: 0 }));
    const r = runCouncilPhase(s, R, new ScriptedRng([]), 1);
    expect(r.results[0]).toMatchObject({ how: 'own', text: 'We waited.', applied: [] });
    expect(r.state.castle).toEqual(s.castle);
  });

  it('runs inside the turn: logged with the turn, effects before the castle phase, boosts running down', () => {
    let s = { ...fresh(), events: { ...fresh().events, turn: 3 } };
    s = unwrap(settleMatter(unwrap(bringMatter(s, 'festival', R)), 'festival', 'hold', R));
    const base = facilityValue(s, R, 'great-hall', 'moraleRecovery');
    const next = endTurn(s, R);
    expect(next.log.at(-1)!.matters!.map((m) => m.matterId)).toEqual(['festival']);
    expect(next.castle.boosts).toEqual([{ facilityId: 'great-hall', key: 'moraleRecovery', delta: 1, turnsLeft: 1, source: 'The festival of the third turn: Hold it' }]);
    expect(facilityValue(next, R, 'great-hall', 'moraleRecovery')).toBe(base + 1);
    expect(endTurn(next, R).castle.boosts).toEqual([]);
    expect(resourceById(next, 'korlat')).toBeDefined();
  });

  it('a settled matter can bring another', () => {
    const s = unwrap(settleMatter(unwrap(bringMatter(fresh(), 'envoy', R)), 'envoy', 'pay', R));
    const after = runCouncilPhase(s, R, new ScriptedRng([]), 1).state;
    const rules = { ...R, council: { ...R.council, matters: [...R.council.matters, { ...R.council.matters[1], id: 'thanks', trigger: { kind: 'condition' as const, condition: { kind: 'settled' as const, matterId: 'envoy', courseId: 'pay' } } }] } };
    expect(readyMatters(after, rules).map((m) => m.matter.id)).toContain('thanks');
    expect(readyMatters(s, rules).map((m) => m.matter.id)).not.toContain('thanks');
  });
});
