import { describe, expect, it } from 'vitest';
import catalogueJson from '../../../public/forge.json';
import type { Catalogue } from './catalogue';
import { defaultCommission, type Commission } from './commission';
import { chance, price } from './rules';

const catalogue = catalogueJson as unknown as Catalogue;

function commission(over: Partial<Commission>): Commission {
  return { ...defaultCommission(catalogue), ...over };
}

/**
 * 10 January 2023, Morgran's channel — Nikos's unnamed longsword:
 *
 * > Step 1: Transform to Longsword: Base 10; Magic +2 weapon change 2^2 = 4; Metal
 * > infusing 4. Total: DC 18 Smithing.
 * > Step 2 (requires a mage; Darwin, average skill, does not raise or lower the
 * > difficulty): to carry a third enchantment the weapon must become a Longsword +3
 * > (already has 2 and a bonus due to the steel). Base 10; Enchant to +3: 2^3 = 8;
 * > Add 3rd magical effect = 2^3 = 8 (metal is favourable to the type of effect
 * > selected, does not raise difficulty). Total: DC 26 Smithing.
 */
describe('the January 2023 ruling', () => {
  it('prices the rework to a +2 longsword at DC 18, a smith step alone', () => {
    const ledger = price(
      commission({
        mode: 'rework',
        sourceName: "Nikos's sword",
        magic: 2,
        existingEffects: 0,
        materialIds: ['steel'],
        effects: [],
        forgeId: 'castle',
      }),
      catalogue,
    );
    expect(ledger.steps.map((s) => s.kind)).toEqual(['smith']);
    expect(ledger.steps[0].dc).toBe(18);
    expect(ledger.steps[0].lines.map((l) => l.value)).toEqual([10, 4, 4, 0]);
    expect(ledger.actions).toBe(1);
  });

  it('prices the third enchantment at DC 26, an enchant step alone, with Darwin', () => {
    const ledger = price(
      commission({
        mode: 'enchant',
        sourceName: 'the longsword',
        magic: 3,
        existingEffects: 2,
        enchanterId: 'darwin',
        materialIds: ['blackwood'],
        effects: [{ name: 'a combat stance', warrenId: 'kurald-galain' }],
        forgeId: 'castle',
      }),
      catalogue,
    );
    expect(ledger.steps.map((s) => s.kind)).toEqual(['enchant']);
    const step = ledger.steps[0];
    expect(step.dc).toBe(26);
    expect(step.lines.find((l) => l.label.startsWith('Third effect'))?.value).toBe(8);
    expect(step.lines.find((l) => l.struck && /blackwood/.test(l.label))).toBeDefined();
    // Darwin neither raises nor lowers the difficulty: no craft line at all.
    expect(step.lines.some((l) => /Darwin/.test(l.label))).toBe(false);
  });
});

/**
 * 30 March 2024, Morgran's channel — the Dark Avenger for Onos T'oolan:
 *
 * > An Enchanter must succeed on a 22+ roll to non destructively study the Holy
 * > Avenger (Needs to be Sam). The Smith must succeed on a 25 roll to craft the weapon
 * > in the Kurald Galain Forge (+2 difficulty in the Island forge). The Enchanter must
 * > succeed on a 21–30 roll to apply the effects (up to 24 – 1 effect, 27 – second,
 * > 30+ all 3 effects). You have 4 smithing actions.
 *
 * The third effect, a spell slot on a critical, is Oppon's, which neither the forge
 * nor the alloy favours. The law charges 2 for that, so the top band is 32 rather
 * than the 30 of the ruling — the one place the engine disagrees with a past ruling,
 * and it is meant to show rather than hide it.
 */
describe('the March 2024 ruling', () => {
  const darkAvenger = commission({
    mode: 'rework',
    sourceName: 'the Leech',
    itemGroupId: 'martial-melee',
    itemName: 'longsword',
    magic: 3,
    existingEffects: 0,
    enchanterId: 'yellin',
    assistantId: 'darwin',
    materialIds: ['necromantic-alloy'],
    effects: [
      { name: 'blood-drinking', warrenId: 'hood' },
      { name: 'Kurald Galain darkness', warrenId: 'kurald-galain' },
      { name: 'a spell slot on a critical', warrenId: 'oppon' },
    ],
    studySource: 'the Holy Avenger',
    studyLegendary: true,
    forgeId: 'castle',
  });

  it('takes three actions of four', () => {
    const ledger = price(darkAvenger, catalogue);
    expect(ledger.steps.map((s) => s.kind)).toEqual(['study', 'smith', 'enchant']);
    expect(ledger.actions).toBe(3);
    expect(ledger.actionsAvailable).toBe(4);
  });

  it('studies the Holy Avenger at DC 22', () => {
    const [study] = price(darkAvenger, catalogue).steps;
    expect(study.dc).toBe(22);
    expect(study.lines.map((l) => l.value)).toEqual([10, 8, 4]);
    expect(study.notes).toEqual([]);
  });

  it('smiths the blade with three slots at DC 25', () => {
    const smith = price(darkAvenger, catalogue).steps[1];
    expect(smith.dc).toBe(25);
    expect(smith.lines.map((l) => l.value)).toEqual([10, 8, 4, 3, 0]);
  });

  it('grades the enchant roll in bands three apart, with the plain +3 as the floor', () => {
    const enchant = price(darkAvenger, catalogue).steps[2];
    expect(enchant.dc).toBe(32);
    expect(enchant.bands.map((b) => b.dc)).toEqual([32, 29, 26, 23, 22]);
    expect(enchant.bands.map((b) => b.outcome)).toEqual([
      'all three effects take',
      'two of three effects take',
      'one of three effects take',
      'Magic +3 holds, no effect takes',
      'nothing takes',
    ]);
  });

  it('shows what the alloy and the forge bought, and what Oppon cost', () => {
    const enchant = price(darkAvenger, catalogue).steps[2];
    const labels = enchant.lines.map((l) => `${l.label} ${l.value}${l.struck ? ' struck' : ''}`);
    expect(labels).toContain('Hood, favoured by necromantic alloy 0 struck');
    expect(labels).toContain('Kurald Galain, favoured by the Castle Forge 0 struck');
    expect(labels).toContain('Oppon, unfavoured 2');
    expect(labels).toContain('Samuel Yellin, master enchanter -2');
  });

  it('is two harder at the Island Forge on every step but the study', () => {
    const island = price({ ...darkAvenger, forgeId: 'island' }, catalogue);
    expect(island.steps.map((s) => s.dc)).toEqual([22, 27, 36]);
  });

  it('gives the assistant to the enchanter as advantage, never to the smith', () => {
    const [, smith, enchant] = price(darkAvenger, catalogue).steps;
    expect(smith.roll.advantage).toBe(false);
    expect(enchant.roll.advantage).toBe(true);
    expect(enchant.roll.who).toBe('Samuel Yellin');
  });
});

describe('a plain +1 longsword with one effect', () => {
  it('is an afternoon of work', () => {
    const ledger = price(defaultCommission(catalogue), catalogue);
    expect(ledger.steps.map((s) => [s.kind, s.dc])).toEqual([
      ['smith', 17],
      ['enchant', 12],
    ]);
  });
});

describe('what the forge refuses', () => {
  it('will not price Chaos-beast metal and says why', () => {
    const ledger = price(
      commission({ materialIds: ['chaos-beast-metal'], effects: [] }),
      catalogue,
    );
    expect(ledger.warnings.join(' ')).toMatch(/Chaos stains/);
    // No metal infused, so no infusion line.
    expect(ledger.steps[0].lines.some((l) => /Infuse/.test(l.label))).toBe(false);
  });

  it('will not price more effects than the magic level allows', () => {
    const ledger = price(
      commission({
        magic: 1,
        effects: [
          { name: 'one', warrenId: 'kurald-galain' },
          { name: 'two', warrenId: 'kurald-galain' },
        ],
      }),
      catalogue,
    );
    expect(ledger.warnings.join(' ')).toMatch(/at most as many effects/);
    expect(ledger.steps.find((s) => s.kind === 'enchant')?.bands.map((b) => b.dc)).toEqual([
      12, 9, 8,
    ]);
  });

  it('notes when someone who is not a master is asked to study', () => {
    const ledger = price(
      commission({ enchanterId: 'darwin', studySource: 'the Holy Avenger', studyLegendary: true }),
      catalogue,
    );
    expect(ledger.steps[0].notes.join(' ')).toMatch(/Only a master enchanter/);
  });
});

describe('the odds', () => {
  it('reads Morgran at +16 against the Dark Avenger smith step as a 9', () => {
    expect(chance(25, 16)).toBeCloseTo(0.6, 5);
  });

  it('never promises certainty and never hopelessness', () => {
    expect(chance(5, 20)).toBe(0.95);
    expect(chance(40, 0)).toBe(0.05);
  });

  it('gives advantage as two tries at the same number', () => {
    expect(chance(30, 16, true)).toBeCloseTo(1 - 0.65 * 0.65, 5);
  });
});
