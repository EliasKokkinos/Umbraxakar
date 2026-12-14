import { describe, expect, it } from 'vitest';
import {
  EMPTY_FIGHT,
  Fight,
  addMonsters,
  addParty,
  current,
  readFight,
  ready,
  remove,
  rollInitiative,
  setDown,
  setInitiative,
  startFight,
  step,
  turnOrder,
} from './fight';
import { Monster, blankMonster } from './monster';
import { scripted } from './testing';

function mon(id: string, name: string, initiative: number): Monster {
  return { ...blankMonster(id, name, new Date(0)), initiative };
}

const raider = mon('raider', 'Bog Raider', 2);
const warden = mon('warden', 'Rime Warden', 1);
let n = 0;
const newId = () => `c${++n}`;

function fightWith(): Fight {
  let f = addMonsters(EMPTY_FIGHT, raider, 3, { shared: true, rng: scripted([]), newId });
  f = addMonsters(f, warden, 1, { shared: true, rng: scripted([]), newId });
  return addParty(f, [{ id: 'p1', name: 'Morrow' }, { id: 'p2', name: 'Ilse' }], newId);
}

describe('choosing who is in the fight', () => {
  it('numbers a group, leaves a lone monster unnumbered, and adds the party once', () => {
    let f = fightWith();
    expect(f.combatants.map((c) => c.name)).toEqual(['Bog Raider 1', 'Bog Raider 2', 'Bog Raider 3', 'Rime Warden', 'Morrow', 'Ilse']);
    f = addParty(f, [{ id: 'p1', name: 'Morrow' }], newId);
    expect(f.combatants).toHaveLength(6);
  });

  it('carries the numbering on when more arrive, and numbers a lone one when a second joins', () => {
    let f = fightWith();
    f = addMonsters(f, raider, 2, { shared: false, rng: scripted([]), newId });
    expect(f.combatants.filter((c) => c.monsterId === 'raider').map((c) => c.name)).toEqual([
      'Bog Raider 1', 'Bog Raider 2', 'Bog Raider 3', 'Bog Raider 4', 'Bog Raider 5',
    ]);
    f = addMonsters(f, warden, 1, { shared: true, rng: scripted([]), newId });
    expect(f.combatants.filter((c) => c.monsterId === 'warden').map((c) => c.name)).toEqual(['Rime Warden 1', 'Rime Warden 2']);
  });

  it('shows a shared group as one row', () => {
    const rows = turnOrder(rollInitiative(fightWith(), scripted([10, 5])));
    expect(rows.map((r) => r.label)).toContain('Bog Raider ×3');
  });
});

describe('initiative', () => {
  it('rolls once for a group and once for each other monster, and leaves the party to call theirs', () => {
    const f = rollInitiative(fightWith(), scripted([10, 5]));
    const init = Object.fromEntries(f.combatants.map((c) => [c.name, c.initiative]));
    expect(init).toEqual({ 'Bog Raider 1': 12, 'Bog Raider 2': 12, 'Bog Raider 3': 12, 'Rime Warden': 6, Morrow: null, Ilse: null });
    expect(ready(f)).toBe(false);
  });

  it('sorts highest first, breaks ties by bonus, and lists the waiting last', () => {
    let f = rollInitiative(fightWith(), scripted([10, 11]));
    const morrow = f.combatants.find((c) => c.name === 'Morrow')!;
    f = setInitiative(f, morrow.id, 12);
    expect(turnOrder(f).map((r) => `${r.label} ${r.initiative}`)).toEqual(['Bog Raider ×3 12', 'Rime Warden 12', 'Morrow 12', 'Ilse null']);
  });

  it('gives the party a tie on equal bonus', () => {
    const goblin = mon('g', 'Grub', 0);
    let f = addMonsters(EMPTY_FIGHT, goblin, 1, { shared: true, rng: scripted([]), newId });
    f = addParty(f, [{ id: 'p', name: 'Zed' }], newId);
    f = rollInitiative(f, scripted([9]));
    f = setInitiative(f, f.combatants[1].id, 9);
    expect(turnOrder(f).map((r) => r.label)).toEqual(['Zed', 'Grub']);
  });

  it('moves a whole group when one of it is set', () => {
    let f = rollInitiative(fightWith(), scripted([10, 5]));
    f = setInitiative(f, f.combatants[1].id, 3);
    expect(f.combatants.slice(0, 3).map((c) => c.initiative)).toEqual([3, 3, 3]);
  });

  it('rolls newcomers at once when the fight has started', () => {
    let f = startFight(fightWith(), scripted([10, 5]));
    f = addMonsters(f, warden, 1, { shared: true, rng: scripted([17]), newId });
    expect(f.combatants.at(-1)!.initiative).toBe(18);
  });
});

describe('turns', () => {
  function started(): Fight {
    let f = rollInitiative(fightWith(), scripted([10, 5]));
    for (const c of f.combatants.filter((x) => x.kind === 'pc')) f = setInitiative(f, c.id, c.name === 'Morrow' ? 15 : 2);
    return startFight(f, scripted([]));
  }

  it('starts at the top, steps down, and wraps into the next round', () => {
    let f = started();
    expect([f.round, current(f)!.label]).toEqual([1, 'Morrow']);
    f = step(f, 1);
    expect(current(f)!.label).toBe('Bog Raider ×3');
    f = step(step(f, 1), 1);
    expect(current(f)!.label).toBe('Ilse');
    f = step(f, 1);
    expect([f.round, current(f)!.label]).toEqual([2, 'Morrow']);
    f = step(f, -1);
    expect([f.round, current(f)!.label]).toEqual([1, 'Ilse']);
  });

  it('never steps back before the first turn', () => {
    const f = started();
    expect(step(f, -1)).toBe(f);
  });

  it('skips a creature that is down, and a group only when all of it is', () => {
    let f = started();
    const warden1 = f.combatants.find((c) => c.name === 'Rime Warden')!;
    f = setDown(f, warden1.id, true);
    f = step(step(f, 1), 1);
    expect(current(f)!.label).toBe('Ilse');
    let g = started();
    g = setDown(g, g.combatants[0].id, true);
    expect(current(step(g, 1))!.label).toBe('Bog Raider ×3');
  });

  it('keeps the turn where it is when someone joins or leaves', () => {
    let f = step(started(), 1);
    const holder = current(f)!.key;
    f = addMonsters(f, warden, 2, { shared: true, rng: scripted([20]), newId });
    expect(f.turn).toBe(holder);
    f = remove(f, f.combatants.find((c) => c.name === 'Morrow')!.id);
    expect(f.turn).toBe(holder);
  });

  it('passes the turn on when its only holder is removed', () => {
    let f = started();
    const morrow = f.combatants.find((c) => c.name === 'Morrow')!;
    f = remove(f, morrow.id);
    expect(current(f)!.label).toBe('Bog Raider ×3');
  });
});

describe('readFight', () => {
  it('reads back what it wrote', () => {
    const f = startFight(rollInitiative(fightWith(), scripted([10, 5])), scripted([]));
    expect(readFight(JSON.parse(JSON.stringify(f)))).toEqual(f);
  });

  it('drops what it cannot trust', () => {
    expect(readFight(null)).toEqual(EMPTY_FIGHT);
    const f = readFight({ combatants: [{ id: '../x', name: 'Bad' }, { id: 'ok', name: '  ' }, { id: 'a', name: 'Fine', initiative: 'NaN' }], round: 3, turn: 'c:nope' });
    expect(f.combatants.map((c) => [c.name, c.initiative])).toEqual([['Fine', null]]);
    expect([f.round, f.turn]).toEqual([0, null]);
  });
});
