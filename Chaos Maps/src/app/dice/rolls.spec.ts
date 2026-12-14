import { describe, expect, it } from 'vitest';
import { Monster, blankMonster } from './monster';
import { parseStatBlock } from './statblock';
import { damageTotal, expand, hits, rollAction, rollCheck, rollSave, rollTyped, summary } from './rolls';
import { ARCHIVE_BLOCK, PLAIN_2014, scripted } from './testing';

function monster(text: string): Monster {
  return { ...parseStatBlock(text).monster, id: 'm1', updatedAt: new Date(0).toISOString() };
}

const warden = monster(ARCHIVE_BLOCK);
const raider = monster(PLAIN_2014);
const act = (m: Monster, name: string) => m.actions.find((a) => a.name === name)!;
const opts = (dice: number[], extra: object = {}) => ({ rng: scripted(dice), id: 'r1', at: 0, ...extra });

describe('rolling an attack', () => {
  it('rolls to hit, then each kind of damage', () => {
    // d20 14 → 25; 3d8 = 2+3+4 (+6) = 15; 2d6 = 1+5 = 6
    const r = rollAction(warden, act(warden, 'Rime Maul'), [{ label: 'Rime Warden' }], opts([14, 2, 3, 4, 1, 5]));
    expect(r.title).toBe('Rime Warden · Rime Maul');
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].who).toBeNull();
    expect(summary(r.rows[0])).toBe('To hit 25 · Bludgeoning 15 · Cold 6');
    expect(r.rows[0].crit).toBe(false);
  });

  it('doubles the damage dice on a natural 20', () => {
    const dice = [20, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
    const r = rollAction(warden, act(warden, 'Rime Maul'), [{ label: 'W' }], opts(dice));
    expect(r.rows[0].crit).toBe(true);
    expect(r.rows[0].parts[1].roll.terms[0].dice).toHaveLength(6);
    expect(r.rows[0].parts[1].roll.total).toBe(12); // six 1s + 6, the modifier once
    expect(r.rows[0].parts[2].roll.total).toBe(4);
  });

  it('marks a natural 1 a miss, whatever the total, and a hit against an AC', () => {
    const miss = rollAction(warden, act(warden, 'Rime Maul'), [{ label: 'W' }], opts([1, 8, 8, 8, 6, 6], { vsAc: 5 }));
    expect(miss.rows[0]).toMatchObject({ fumble: true, hit: false });
    const hit = rollAction(warden, act(warden, 'Rime Maul'), [{ label: 'W' }], opts([5, 1, 1, 1, 1, 1], { vsAc: 16 }));
    expect(hit.rows[0].hit).toBe(true); // 5 + 11 = 16 meets 16
    const short = rollAction(warden, act(warden, 'Rime Maul'), [{ label: 'W' }], opts([4, 1, 1, 1, 1, 1], { vsAc: 16 }));
    expect(short.rows[0].hit).toBe(false);
  });

  it('rolls with advantage on the d20 only', () => {
    const r = rollAction(raider, act(raider, 'Hook Knife'), [{ label: 'Bog Raider' }], opts([3, 17, 6], { mode: 'advantage' }));
    expect(r.rows[0].parts[0]).toMatchObject({ formula: '2d20kh1 + 4', natural: 17 });
    expect(r.rows[0].parts[0].roll.total).toBe(21);
    expect(r.rows[0].parts[1].roll.total).toBe(8);
  });
});

describe('a multiattack and a group', () => {
  it('rolls each attack the multiattack names', () => {
    const multi = act(warden, 'Multiattack');
    expect(expand(warden, multi).map((u) => u.label)).toEqual(['Rime Maul 1', 'Rime Maul 2']);
    const r = rollAction(warden, multi, [{ label: 'W' }], opts([10, 1, 1, 1, 1, 1, 12, 2, 2, 2, 2, 2]));
    expect(r.rows.map((row) => row.who)).toEqual(['Rime Maul 1', 'Rime Maul 2']);
  });

  it('rolls once per creature for a group, and sums only the hits', () => {
    const knife = act(raider, 'Hook Knife');
    const actors = [{ label: 'Bog Raider 1' }, { label: 'Bog Raider 2' }, { label: 'Bog Raider 3' }];
    const r = rollAction(raider, knife, actors, opts([15, 3, 2, 1, 18, 6], { vsAc: 16 }));
    expect(r.title).toBe('Bog Raider ×3 · Hook Knife');
    expect(r.rows.map((row) => [row.who, row.hit])).toEqual([
      ['Bog Raider 1', true],
      ['Bog Raider 2', false],
      ['Bog Raider 3', true],
    ]);
    expect(hits(r)).toEqual({ hit: 2, of: 3 });
    expect(damageTotal(r)).toEqual({ total: 13, byType: [{ type: 'Slashing', total: 13 }] });
  });

  it('a multiattack for a group rolls every attack of every creature', () => {
    const r = rollAction(raider, act(raider, 'Multiattack'), [{ label: 'A' }, { label: 'B' }], opts([5, 1, 5, 1, 5, 1, 5, 1]));
    expect(r.rows.map((row) => row.who)).toEqual(['A · Hook Knife 1', 'A · Hook Knife 2', 'B · Hook Knife 1', 'B · Hook Knife 2']);
  });
});

describe('a saving throw effect', () => {
  it('rolls the damage, gives the half and states the rule', () => {
    const r = rollAction(warden, act(warden, 'Frost Breath'), [{ label: 'W' }], opts([5, 5, 5, 5, 5, 5, 5, 5, 5, 5]));
    expect(r.note).toBe('DC 17 Constitution save, half on a success');
    expect(r.rows[0].parts).toHaveLength(1);
    expect(r.rows[0].parts[0]).toMatchObject({ label: 'Cold', half: 25 });
    expect(r.rows[0].parts[0].roll.total).toBe(50);
    expect(r.rows[0].hit).toBeNull();
  });
});

describe('checks, saves and typed rolls', () => {
  it('rolls a save with the listed bonus, or the modifier', () => {
    expect(rollSave(warden, 'str', 'W', opts([10])).rows[0].parts[0].roll.total).toBe(21);
    expect(rollSave(warden, 'dex', 'W', opts([10])).rows[0].parts[0].roll.total).toBe(11);
    expect(rollSave(warden, 'cha', 'W', opts([10])).title).toBe('W · Charisma save −2');
  });

  it('rolls a check with disadvantage', () => {
    const r = rollCheck('Initiative', 'Initiative', 3, opts([15, 4], { mode: 'disadvantage' }));
    expect(r.rows[0].parts[0].roll.total).toBe(7);
  });

  it('rolls what the DM types, and refuses what is not a roll', () => {
    const r = rollTyped('2d6+3', opts([2, 6]));
    expect('rows' in r && r.rows[0].parts[0].roll.total).toBe(11);
    expect('error' in rollTyped('lots', opts([]))).toBe(true);
  });

  it('handles a monster with no actions', () => {
    const empty = blankMonster('x', 'Nothing', new Date(0));
    expect(empty.initiative).toBe(0);
  });
});
