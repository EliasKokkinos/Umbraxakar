import { describe, expect, it } from 'vitest';
import { parseStatBlock } from './statblock';
import { ARCHIVE_BLOCK, PLAIN_2014, PLAIN_2024 } from './testing';

const named = (r: ReturnType<typeof parseStatBlock>, name: string) => r.monster.actions.find((a) => a.name === name)!;

describe('the archive markdown shape', () => {
  const r = parseStatBlock(ARCHIVE_BLOCK);
  const m = r.monster;

  it('reads the name from the stat block, not the lore', () => {
    expect(m.name).toBe('Rime Warden, Keeper of the Pale Gate');
    expect(m.meta).toBe('Large Construct (Ice), Lawful Neutral');
  });

  it('reads the header tables', () => {
    expect(m.ac).toBe('19 (rime plate)');
    expect(m.hp).toBe('168 (16d10 + 80)');
    expect(m.speed).toBe('30 ft.');
    expect(m.abilities).toEqual({ str: 22, dex: 12, con: 20, int: 8, wis: 14, cha: 6 });
    expect(m.saves).toEqual({ str: 11, con: 10 });
    expect(m.skills).toEqual([{ name: 'Athletics', bonus: 11 }, { name: 'Perception', bonus: 7 }]);
    expect(m.cr).toBe('12');
    expect(m.initiative).toBe(1);
  });

  it('reads an attack with two kinds of damage', () => {
    const maul = named(r, 'Rime Maul');
    expect(maul.section).toBe('action');
    expect(maul.attack).toBe(11);
    expect(maul.damage).toEqual([
      { formula: '3d8 + 6', type: 'bludgeoning' },
      { formula: '2d6', type: 'cold' },
    ]);
    expect(maul.save).toBeNull();
  });

  it('never reads flavour in a quote as the attack', () => {
    expect(named(r, 'Rime Maul').damage.some((d) => d.formula === '2d4')).toBe(false);
  });

  it('reads a recharge and a save for half, across its bullet lines', () => {
    const breath = named(r, 'Frost Breath');
    expect(breath.recharge).toBe('5–6');
    expect(breath.save).toEqual({ dc: 17, ability: 'con', half: true });
    expect(breath.damage).toEqual([{ formula: '10d8', type: 'cold' }]);
  });

  it('counts the multiattack by its first alternative', () => {
    const multi = named(r, 'Multiattack');
    expect(multi.multi).toEqual([{ action: named(r, 'Rime Maul').id, count: 2 }]);
  });

  it('reads traits with dice, uses, and the spells that roll', () => {
    expect(named(r, 'Gate-Bound').uses).toBe('3/Day');
    expect(named(r, 'Chill Field').damage).toEqual([{ formula: '2d6', type: 'cold' }]);
    const bolt = named(r, 'Frost bolt');
    expect(bolt.section).toBe('spell');
    expect(bolt.damage).toEqual([{ formula: '3d8', type: '' }]);
    expect(r.monster.actions.some((a) => /mist step|hail/i.test(a.name))).toBe(false);
  });

  it('reads legendary actions with their cost, and skips the introduction', () => {
    const legendary = m.actions.filter((a) => a.section === 'legendary');
    expect(legendary.map((a) => [a.name, a.uses])).toEqual([
      ['Stamp', '1 Action'],
      ['Shard Volley', '2 Actions'],
    ]);
    expect(named(r, 'Shard Volley').attack).toBe(7);
  });

  it('keeps the encounter notes, and nothing after them', () => {
    expect(m.notes).toContain('never moves more than 30 feet');
    expect(m.actions.some((a) => /frost bolt/i.test(a.name) && a.section !== 'spell')).toBe(false);
    expect(m.notes).not.toContain('Further Reading');
  });

  it('has nothing to warn about', () => {
    expect(r.warnings).toEqual([]);
  });
});

describe('a 2014 block pasted as plain text', () => {
  const r = parseStatBlock(PLAIN_2014);

  it('reads the header', () => {
    expect(r.monster.name).toBe('Bog Raider');
    expect(r.monster.ac).toBe('15 (leather armor, shield)');
    expect(r.monster.hp).toBe('7 (2d6)');
    expect(r.monster.abilities.dex).toBe(14);
    expect(r.monster.initiative).toBe(2);
    expect(r.monster.cr).toBe('1/4');
    expect(r.monster.skills).toEqual([{ name: 'Stealth', bonus: 6 }]);
  });

  it('reads the traits before the Actions line and the actions after it', () => {
    expect(named(r, 'Slippery Escape').section).toBe('trait');
    expect(named(r, 'Hook Knife')).toMatchObject({ section: 'action', attack: 4, damage: [{ formula: '1d6 + 2', type: 'slashing' }] });
    expect(named(r, 'Sling').damage).toEqual([{ formula: '1d4 + 2', type: 'bludgeoning' }]);
  });

  it('counts "two attacks with its hook knife"', () => {
    expect(named(r, 'Multiattack').multi).toEqual([{ action: named(r, 'Hook Knife').id, count: 2 }]);
  });
});

describe('a 2024 block', () => {
  const r = parseStatBlock(PLAIN_2024);

  it('reads the printed initiative and the save column', () => {
    expect(r.monster.ac).toBe('14');
    expect(r.monster.initiative).toBe(4);
    expect(r.monster.abilities).toEqual({ str: 14, dex: 15, con: 13, int: 3, wis: 12, cha: 6 });
    expect(r.monster.saves).toEqual({ dex: 4 });
    expect(r.monster.cr).toBe('2');
  });

  it('reads Attack Roll and Saving Throw wording', () => {
    expect(named(r, 'Bite')).toMatchObject({
      attack: 4,
      damage: [
        { formula: '1d10 + 2', type: 'piercing' },
        { formula: '1d6', type: 'fire' },
      ],
    });
    expect(named(r, 'Ember Breath')).toMatchObject({ recharge: '6', save: { dc: 12, ability: 'dex', half: true }, damage: [{ formula: '4d6', type: 'fire' }] });
  });
});

describe('a paste that is not a stat block', () => {
  it('gives an empty monster and says what is missing, never throws', () => {
    const r = parseStatBlock('Remember to buy snacks.');
    expect(r.monster.actions).toEqual([]);
    expect(r.warnings.length).toBeGreaterThan(1);
  });

  it('survives an empty paste', () => {
    expect(() => parseStatBlock('')).not.toThrow();
  });
});
