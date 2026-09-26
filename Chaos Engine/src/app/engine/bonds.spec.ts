import { assign, attach } from './assignment';
import { resolveBattle } from './battle';
import {
  activeBonds,
  applyBondMorale,
  bondBetween,
  bondsOf,
  bondsWithGroup,
  isBondsEdited,
  removeBond,
  resetBonds,
  setBond,
} from './bonds';
import { removeResource, updateResource } from './dm-edits';
import { GameState, Result, newGame, resourceById } from './game-state';
import { currentOdds } from './odds';
import { ScriptedRng, RULES, SEED, face, portal } from './testing';
import { tableView } from './table-view';
import { battleInputFor, endTurn } from './turn';
import { bondEffects, lastTurnReport, resourceView } from './views';

const unwrap = (r: Result): GameState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const game = () => newGame(SEED, RULES, 21);
const view = (s: GameState, id: string) => resourceView(s, resourceById(s, id)!, RULES);
const morale = (s: GameState, id: string) => resourceById(s, id)!.morale;

/** A session with one portal of known difficulty, far from any temple. */
const withPortal = (difficulty: number) => {
  const s = game();
  return { ...s, events: { ...s.events, portals: [portal({ id: 'p', difficulty })] } };
};

describe('the archive’s bonds', () => {
  it('seeds Uruk as a terror to the Letheri: stronger, but frightened and bleeding', () => {
    expect(bondBetween(game(), 'uruk', 'letheri-army-1', RULES)).toMatchObject({ power: 2, morale: -1, losses: 1 });
    expect(bondBetween(game(), 'uruk', 'bridgeburners', RULES)).toBeUndefined();
  });
});

describe('a bond in force', () => {
  it('adds its Power to the group, named for the hero, beyond the capped share', () => {
    let s = withPortal(6);
    s = unwrap(attach(s, 'uruk', 'letheri-army-1'));
    const v = view(s, 'letheri-army-1');
    expect(v.power.parts).toContainEqual({ label: 'With Uruk', value: 2 });
    // Uruk lends his usual share, and the bond comes on top of it.
    expect(v.power.parts).toContainEqual({ label: 'Attached heroes', value: view(s, 'uruk').lends });
    const calm = view(unwrap(removeBond(s, 'uruk', 'letheri-army-1', RULES)), 'letheri-army-1');
    expect(v.power.total).toBe(calm.power.total + 2);
    expect(view(s, 'uruk').bond).toMatchObject({ power: 2, morale: -1, losses: 1 });

    s = unwrap(assign(s, 'letheri-army-1', 'p', RULES));
    const input = battleInputFor(s, s.events.portals[0], RULES);
    expect(input.cards[0].bonds!.map((b) => b.heroId)).toEqual(['uruk']);
    expect(currentOdds(s, 'p', RULES)!.eventPower).toBe(8);
  });

  it('weighs its losses on the group’s harm roll, and only the group’s', () => {
    let s = withPortal(9);
    s = unwrap(attach(s, 'uruk', 'letheri-army-1'));
    s = unwrap(assign(s, 'letheri-army-1', 'p', RULES));
    const withBond = resolveBattle(battleInputFor(s, s.events.portals[0], RULES), new ScriptedRng([face(10, 20), 0.99, 0.99]), RULES.resolution);
    const calm = unwrap(removeBond(s, 'uruk', 'letheri-army-1', RULES));
    const without = resolveBattle(battleInputFor(calm, calm.events.portals[0], RULES), new ScriptedRng([face(10, 20), 0.99, 0.99]), RULES.resolution);
    const threat = (b: typeof withBond, id: string) => b.harm.find((h) => h.resourceId === id)!.threat;
    expect(threat(withBond, 'letheri-army-1')).toBe(threat(without, 'letheri-army-1') + 1);
    expect(threat(withBond, 'uruk')).toBe(threat(without, 'uruk'));
  });

  it('moves the group’s morale at every turn’s end, and the report says so', () => {
    let s = game();
    s = unwrap(attach(s, 'uruk', 'letheri-army-1'));
    const before = morale(s, 'letheri-army-1');
    // At the castle: +1 rest, -1 for Uruk.
    s = endTurn(s, RULES);
    expect(morale(s, 'letheri-army-1')).toBe(Math.min(5, before + 1) - 1);
    expect(s.log.at(-1)!.bondMorale).toEqual([{ groupId: 'letheri-army-1', heroId: 'uruk', delta: -1 }]);
    expect(lastTurnReport(s, RULES)!.bonds).toEqual(['Letheri Army: Northern Host: morale −1 with Uruk']);
  });

  it('never drives morale out of its range', () => {
    let s = unwrap(attach(game(), 'uruk', 'letheri-army-1'));
    s = unwrap(updateResource(s, 'letheri-army-1', { morale: 1 }));
    expect(morale(applyBondMorale(s, RULES).state, 'letheri-army-1')).toBe(1);
  });

  it('does nothing while the hero is elsewhere', () => {
    const s = game();
    expect(activeBonds(s, 'letheri-army-1', RULES)).toEqual([]);
    expect(applyBondMorale(s, RULES).changes).toEqual([]);
    expect(view(s, 'letheri-army-1').power.parts.some((p) => p.label.startsWith('With'))).toBe(false);
  });
});

describe('the DM rewrites the bonds', () => {
  const bond = { groupId: 'bridgeburners', power: 1, morale: 1, losses: -1, reason: '  They drank together at Goss.  ' };

  it('adds, changes and removes a hero’s bonds, and restores the archive’s', () => {
    let s = unwrap(setBond(game(), 'uruk', bond, RULES));
    expect(isBondsEdited(s, 'uruk')).toBe(true);
    expect(bondBetween(s, 'uruk', 'bridgeburners', RULES)).toEqual({ ...bond, reason: 'They drank together at Goss.' });
    // The archive's other bonds are kept alongside.
    expect(bondsOf(s, 'uruk', RULES).length).toBe(bondsOf(game(), 'uruk', RULES).length + 1);

    s = unwrap(setBond(s, 'uruk', { ...bond, power: 3 }, RULES));
    expect(bondBetween(s, 'uruk', 'bridgeburners', RULES)!.power).toBe(3);
    s = unwrap(removeBond(s, 'uruk', 'letheri-army-1', RULES));
    expect(bondBetween(s, 'uruk', 'letheri-army-1', RULES)).toBeUndefined();

    s = unwrap(resetBonds(s, 'uruk'));
    expect(bondsOf(s, 'uruk', RULES)).toEqual(bondsOf(game(), 'uruk', RULES));
    expect(resetBonds(s, 'uruk').ok).toBe(false);
  });

  it('keeps to the ranges and to heroes with groups', () => {
    const s = game();
    const bad = (patch: object, hero = 'uruk') => setBond(s, hero, { ...bond, ...patch }, RULES);
    expect(bad({ power: 4 })).toEqual({ ok: false, error: 'Power must be -3 to +3' });
    expect(bad({ morale: -3 }).ok).toBe(false);
    expect(bad({ losses: 1.5 }).ok).toBe(false);
    expect(bad({ power: 0, morale: 0, losses: 0 })).toEqual({ ok: false, error: 'A bond must change something: Power, morale or losses' });
    expect(bad({ reason: ' ' })).toEqual({ ok: false, error: 'Give a reason: the table shows it' });
    expect(bad({ groupId: 'karsa-orlong' }).ok).toBe(false);
    expect(bad({}, 'bridgeburners').ok).toBe(false);
  });

  it('lists every bond with a group, for the group’s page', () => {
    expect(bondsWithGroup(game(), 'bluerose-1', RULES).map((b) => b.heroId).sort()).toEqual(
      ['anomander-rake', 'korlat', 'silchas-ruin', 'trull-sengar'].sort(),
    );
  });

  it('forgets every bond of, or with, a resource the DM removes', () => {
    let s = unwrap(setBond(game(), 'uruk', bond, RULES));
    s = unwrap(removeResource(s, 'bridgeburners'));
    expect(bondBetween(s, 'uruk', 'bridgeburners', RULES)).toBeUndefined();
    s = unwrap(setBond(s, 'korlat', { ...bond, groupId: 'letheri-fleet' }, RULES));
    s = unwrap(removeResource(s, 'korlat'));
    expect(s.heroBonds['korlat']).toBeUndefined();
  });
});

describe('bonds on the table', () => {
  it('shows the players every bond between heroes and groups they can see, and none with the locked', () => {
    const v = tableView(game(), RULES, RULES.commanders);
    expect(v.bonds['uruk']['letheri-army-1']).toMatchObject({ power: 2, morale: -1, losses: 1 });
    // The Githyanki are locked away; Anomander too.
    expect(v.bonds['uruk']['githyanki']).toBeUndefined();
    expect(v.bonds['anomander-rake']).toBeUndefined();
  });

  it('reads as short phrases, good and bad told apart', () => {
    expect(bondEffects({ power: 2, morale: -1, losses: 1 })).toEqual([
      { effect: 'power', text: 'Power +2', good: true },
      { effect: 'morale', text: 'Morale −1 a turn', good: false },
      { effect: 'losses', text: 'More losses', good: false },
    ]);
    expect(bondEffects({ power: 0, morale: 0, losses: -2 })).toEqual([{ effect: 'losses', text: 'Far fewer losses', good: true }]);
  });
});
