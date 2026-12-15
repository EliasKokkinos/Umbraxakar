import { chooseCommander } from './commanders';
import { bringMatter, settleMatter, settleOwn } from './council';
import { GameState, Result, Rules, newGame } from './game-state';
import { tableView } from './table-view';
import { COUNCIL_RULES, SEED, TEST_MATTERS } from './testing';
import { endTurn } from './turn';

const unwrap = (r: Result): GameState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const R = COUNCIL_RULES;
const commanders = SEED.commanders;
const atTheTable = (s: GameState, matterId: string | null, rules: Rules = R) => tableView(s, rules, commanders, { pending: null, revealed: [], showReport: false, council: { matterId } });

/** Everything the DM knows of the test deck that the table must never be told before its time. */
const SECRETS = [
  'SECRET-MATTER-NOTE',
  'The envoy leaves unanswered', // the lapse
  'The envoy leaves content', // outcomes, before they return
  'We learn the truth',
  'The trail goes cold',
  'The truth of the envoy', // matters still in the deck
  'The coffers run low',
  'The festival of the third turn',
  ...TEST_MATTERS.filter((m) => m.draft).map((m) => m.title),
];
const KEYS = ['"dc"', '"bonus"', '"outcome"', '"lapse"', '"effects"', '"dmNotes"', '"trigger"', '"chance"'];

describe('tableView: the Round Table', () => {
  const brought = unwrap(bringMatter(newGame(SEED, R, 4), 'envoy', R));

  it('is not on the table while the DM is away from it', () => {
    expect(tableView(brought, R, commanders).council).toBeNull();
  });

  it('shows the matter in hand: its words, its deadline, each course’s pitch and price', () => {
    const c = atTheTable(brought, 'envoy').council!;
    expect(c.inHand).toMatchObject({ title: 'An envoy at the gate', from: 'Ancora', text: 'An envoy asks for help.', deadline: 2, aside: false, settled: false });
    expect(c.inHand!.courses).toEqual([
      expect.objectContaining({ voice: 'Coin', title: 'Pay them off', pitch: 'Gold settles it.', gold: 5000, away: [], turns: 0, expect: 'Settled at once', chosen: false }),
      expect.objectContaining({ voice: 'Whispers', title: 'Follow them home', away: ['Korlat'], turns: 2, chosen: false }),
    ]);
    expect(c.matters.map((m) => m.title)).toEqual(['An envoy at the gate']);
  });

  it('never carries what a course really does, the lapse, the notes or the deck', () => {
    for (const id of ['envoy', null, 'truth', 'debt']) {
      const json = JSON.stringify(atTheTable(brought, id).council);
      for (const secret of [...SECRETS, ...KEYS]) expect(json).not.toContain(secret);
    }
  });

  it('shows no matter the table has not been brought, even when the DM reads it', () => {
    expect(atTheTable(brought, 'debt').council!.inHand).toBeNull();
    expect(atTheTable(newGame(SEED, R, 4), 'envoy').council).toMatchObject({ inHand: null, matters: [], underway: [], settled: [] });
  });

  it('marks the chosen course and lists it underway, still without its outcome', () => {
    const s = unwrap(settleMatter(brought, 'envoy', 'scout', R));
    const c = atTheTable(s, 'envoy').council!;
    expect(c.inHand).toMatchObject({ settled: true });
    expect(c.inHand!.courses.map((x) => x.chosen)).toEqual([false, true]);
    expect(c.underway).toEqual([{ matter: 'An envoy at the gate', course: 'Follow them home', voice: 'Whispers', returnsIn: 2, away: ['Korlat'] }]);
    const json = JSON.stringify(c);
    for (const secret of [...SECRETS, ...KEYS]) expect(json).not.toContain(secret);
  });

  it('adds a course of the table’s own as a marked card', () => {
    const s = unwrap(settleOwn(brought, 'envoy', { title: 'Marry the envoy', text: 'A wedding in spring.', turns: 1 }));
    const own = atTheTable(s, 'envoy').council!.inHand!.courses.at(-1)!;
    expect(own).toMatchObject({ id: '', title: 'Marry the envoy', chosen: true, turns: 1 });
    expect(JSON.stringify(atTheTable(s, 'envoy').council)).not.toContain('A wedding in spring');
  });

  it('speaks for Steel with the commander’s name once they take command', () => {
    let s = newGame(SEED, R, 4);
    s = { ...s, council: { ...s.council, docket: [{ matterId: 'truth', broughtTurn: 1, deadlineTurn: null, asideTurn: null }] } };
    expect(atTheTable(s, 'truth').council!.inHand!.courses[0]).toMatchObject({ voice: 'Steel', speaker: 'The commander' });
    s = unwrap(chooseCommander(s, 'morgran', R));
    expect(atTheTable(s, 'truth').council!.inHand!.courses[0].speaker).toBe('Morgran Lightforge');
  });

  it('never names a locked resource a course would tie up', () => {
    const rules: Rules = {
      ...R,
      council: { ...R.council, matters: R.council.matters.map((m) => (m.id === 'envoy' ? { ...m, courses: m.courses.map((c) => ({ ...c, cost: { ...c.cost, occupy: ['tom-the-beholder'] } })) } : m)) },
    };
    const s = unwrap(bringMatter(newGame(SEED, rules, 4), 'envoy', rules));
    const json = JSON.stringify(atTheTable(s, 'envoy', rules).council);
    expect(json).not.toContain('Tom the Beholder');
    expect(json).not.toContain('tom-the-beholder');
  });

  it('tells what came of a matter at the last reckoning, in the players’ words, in the report too', () => {
    let s = unwrap(settleMatter(brought, 'envoy', 'pay', R));
    s = endTurn(unwrap(chooseCommander(s, 'morgran', R)), R);
    const view = tableView(s, R, commanders, { pending: null, revealed: [], showReport: true, council: { matterId: null } });
    const told = [{ matter: 'An envoy at the gate', course: 'Pay them off', text: 'The envoy leaves content.' }];
    expect(view.council!.settled).toEqual(told);
    expect(view.report!.matters).toEqual(told);
  });

  it('says only that the moment passed when a matter lapses', () => {
    let s = brought;
    for (const _ of [1, 2]) s = endTurn(unwrap(chooseCommander(s, 'morgran', R)), R);
    const view = tableView(s, R, commanders, { pending: null, revealed: [], showReport: true, council: { matterId: null } });
    expect(view.council!.settled).toEqual([{ matter: 'An envoy at the gate', course: 'The moment passed', text: '' }]);
    expect(view.report!.matters).toEqual(view.council!.settled);
    expect(JSON.stringify(view)).not.toContain('The envoy leaves unanswered');
  });
});
