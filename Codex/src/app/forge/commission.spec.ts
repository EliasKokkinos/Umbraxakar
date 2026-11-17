import { describe, expect, it } from 'vitest';
import catalogueJson from '../../../public/forge.json';
import type { Catalogue } from './catalogue';
import { defaultCommission, describe as describeCommission, effectCapacity } from './commission';

const catalogue = catalogueJson as unknown as Catalogue;

describe('describe', () => {
  it('writes the default commission the way a player would', () => {
    expect(describeCommission(defaultCommission(catalogue), catalogue)).toBe(
      'Morgran Lightforge will make a longsword of Magic +1, in the Castle Forge, from steel, with Samuel Yellin enchanting. One effect: an unnamed effect by Draconus\'s Warren.',
    );
  });

  it('writes the Dark Avenger', () => {
    const text = describeCommission(
      {
        ...defaultCommission(catalogue),
        mode: 'rework',
        sourceName: 'the Leech',
        magic: 3,
        assistantId: 'darwin',
        materialIds: ['necromantic-alloy'],
        effects: [
          { name: 'blood-drinking', warrenId: 'hood' },
          { name: 'Kurald Galain darkness', warrenId: 'kurald-galain' },
          { name: 'a spell slot on a critical', warrenId: 'oppon' },
        ],
        studySource: 'the Holy Avenger',
        studyLegendary: true,
      },
      catalogue,
    );
    expect(text).toBe(
      'Morgran Lightforge will rework the Leech into a longsword of Magic +3, in the Castle Forge, from necromantic alloy, with Samuel Yellin enchanting and Darwin assisting, after studying the Holy Avenger. Three effects: blood-drinking by Hood, Kurald Galain darkness by Kurald Galain and a spell slot on a critical by Oppon.',
    );
  });

  it('writes an enchant-only commission from the enchanter, not the smith', () => {
    const text = describeCommission(
      {
        ...defaultCommission(catalogue),
        mode: 'enchant',
        sourceName: "Nikos's sword",
        magic: 3,
        existingEffects: 2,
        enchanterId: 'darwin',
        effects: [{ name: 'a combat stance', warrenId: 'kurald-galain' }],
      },
      catalogue,
    );
    expect(text).toBe(
      "Darwin will take Nikos's sword to Magic +3, in the Castle Forge. One effect: a combat stance by Kurald Galain.",
    );
  });

  it('uses an article that fits the item', () => {
    const text = describeCommission(
      { ...defaultCommission(catalogue), itemGroupId: 'martial-ranged', itemName: 'harpoon', effects: [] },
      catalogue,
    );
    expect(text).toMatch(/make a harpoon/);
    const armour = describeCommission(
      { ...defaultCommission(catalogue), itemGroupId: 'light-armour', itemName: 'armour of leather', effects: [] },
      catalogue,
    );
    expect(armour).toMatch(/make an armour of leather/);
  });
});

describe('effectCapacity', () => {
  it('is the magic level less what is already on the piece', () => {
    const base = defaultCommission(catalogue);
    expect(effectCapacity({ ...base, magic: 3, existingEffects: 0 })).toBe(3);
    expect(effectCapacity({ ...base, magic: 3, existingEffects: 2 })).toBe(1);
    expect(effectCapacity({ ...base, magic: 1, existingEffects: 2 })).toBe(0);
  });
});
