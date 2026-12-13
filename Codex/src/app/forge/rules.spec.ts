import { describe, expect, it } from 'vitest';
import catalogueJson from '../../../public/forge.json';
import type { Catalogue } from './catalogue';
import { defaultCommission, type Commission } from './commission';
import { chance, dieFaces, price, rollName } from './rules';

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

  it('never asks for a natural 1, which always fails, and agrees with its own chance', () => {
    // Morgran at +16 against DC 17 would "need a 1", but a 1 fails: the face is 2, at 95%.
    const [smith, enchant] = price(defaultCommission(catalogue), catalogue).steps;
    expect(smith.roll.needs).toBe(2);
    expect(smith.roll.chance).toBe(0.95);
    expect(enchant.roll.needs).toBe(2);
  });

  it('asks for no more than a natural 20, which always succeeds', () => {
    // Darwin (+12) taking a piece to +3 at the Island Forge with three unfavoured effects.
    const ledger = price(
      commission({
        mode: 'enchant',
        sourceName: 'a blade',
        magic: 3,
        enchanterId: 'darwin',
        forgeId: 'island',
        effects: [
          { name: 'one', warrenId: 'oppon' },
          { name: 'two', warrenId: 'oppon' },
          { name: 'three', warrenId: 'oppon' },
        ],
      }),
      catalogue,
    );
    const enchant = ledger.steps[0];
    expect(enchant.dc).toBe(40);
    expect(enchant.roll.needs).toBe(20);
    expect(enchant.roll.chance).toBe(0.05);
  });
});

describe('the bands and what each is worth', () => {
  const darkAvenger = commission({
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
  });

  it('gives the chance of landing in each band, the floor included, and they sum to one', () => {
    const enchant = price(darkAvenger, catalogue).steps[2];
    // With advantage: 32 needs a 16 (43.75%), 29 a 13 (64%), 26 a 10 (79.75%), 23 a 7 (91%).
    const expected = [0.4375, 0.64 - 0.4375, 0.7975 - 0.64, 0.91 - 0.7975, 0.09];
    enchant.bands.forEach((b, i) => expect(b.chance).toBeCloseTo(expected[i], 10));
    expect(enchant.bands.reduce((s, b) => s + b.chance, 0)).toBeCloseTo(1, 10);
    expect(enchant.bands.map((b) => Boolean(b.floor))).toEqual([false, false, false, false, true]);
  });

  it('shows a band the roll cannot land in as nothing, rather than repeating the one above', () => {
    const enchant = price(defaultCommission(catalogue), catalogue).steps[1];
    expect(enchant.bands.map((b) => [b.dc, b.outcome, b.chance])).toEqual([
      [12, 'the effect takes', 0.95],
      [9, 'Magic +1 holds, no effect takes', 0],
      [8, 'nothing takes', expect.closeTo(0.05, 10)],
    ]);
  });

  it('gives a study and a smith roll two bands, made or not', () => {
    const [study, smith] = price(darkAvenger, catalogue).steps;
    expect(study.bands.map((b) => [b.dc, b.outcome])).toEqual([
      [22, 'the source is learned'],
      [21, 'it fails'],
    ]);
    expect(smith.bands.map((b) => [b.dc, b.outcome])).toEqual([
      [25, 'the piece is made'],
      [24, 'it fails'],
    ]);
    expect(smith.bands[0].chance).toBeCloseTo(0.6, 10);
    expect(smith.bands[1].chance).toBeCloseTo(0.4, 10);
  });

  it('lays the d20 out so each band weighs exactly its chance', () => {
    for (const k of [defaultCommission(catalogue), darkAvenger]) {
      for (const step of price(k, catalogue).steps) {
        const faces = dieFaces(step);
        expect(faces).toHaveLength(20);
        expect(faces[0].band).toBe(step.bands.length - 1); // a natural 1 always fails
        expect(faces[19].band).toBe(0); // a natural 20 always reaches the top
        step.bands.forEach((band, i) => {
          const weight = faces.filter((f) => f.band === i).reduce((s, f) => s + f.weight, 0);
          expect(weight).toBeCloseTo(band.chance, 10);
        });
      }
    }
  });

  it('weighs the faces by the higher of two dice under advantage', () => {
    const enchant = price(darkAvenger, catalogue).steps[2];
    const faces = dieFaces(enchant);
    expect(faces[0].weight).toBeCloseTo(1 / 400, 10);
    expect(faces[19].weight).toBeCloseTo(39 / 400, 10);
  });
});

describe('what a favour saved', () => {
  it('carries the waived surcharge and who waived it on a favoured warren', () => {
    const enchant = price(defaultCommission(catalogue), catalogue).steps[1];
    const favour = enchant.lines.find((l) => l.kind === 'favour');
    expect(favour).toMatchObject({ struck: true, value: 0, waived: 2, favouredBy: 'the Castle Forge', effect: 0 });
  });

  it('waives nothing on an unfavoured warren or on a forge whose difficulty is already nothing', () => {
    const enchant = price(
      commission({ effects: [{ name: 'luck', warrenId: 'oppon' }] }),
      catalogue,
    ).steps[1];
    const favour = enchant.lines.find((l) => l.kind === 'favour');
    expect(favour).toMatchObject({ value: 2 });
    expect(favour?.waived).toBeUndefined();
    const forge = enchant.lines.find((l) => l.kind === 'forge');
    expect(forge).toMatchObject({ struck: true, value: 0 });
    expect(forge?.waived).toBeUndefined();
  });

  it('names every line by what it prices', () => {
    const [smith, enchant] = price(defaultCommission(catalogue), catalogue).steps;
    expect(smith.lines.map((l) => l.kind)).toEqual(['base', 'magic', 'metal', 'slots', 'forge']);
    expect(enchant.lines.map((l) => l.kind)).toEqual(['base', 'magic', 'effect', 'favour', 'forge', 'craft']);
  });
});

describe('the name of each roll', () => {
  it('calls a study a study, not an enchant', () => {
    expect(rollName('study')).toBe('Studying');
    expect(rollName('smith')).toBe('Smithing');
    expect(rollName('enchant')).toBe('Enchanting');
  });
});
