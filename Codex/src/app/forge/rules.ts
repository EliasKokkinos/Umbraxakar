/**
 * The law of the forge: a commission in, a ledger of rolls out.
 *
 * The arithmetic is the DM's. Every step is a d20 check against 10 plus its components,
 * each component a line the player can read. The January 2023 formula (base 10, two to
 * the power of the magic level, 4 to infuse a metal, two to the power of each effect's
 * ordinal, an enchanter's craft) is the engine; the March 2024 ruling contributes the
 * study step, the effect slots the smith must leave, and the graded enchant roll with
 * its bands three apart. `rules.spec.ts` holds both rulings verbatim and the engine
 * reproduces every number in them.
 *
 * Pure, framework-free, tested. **Nothing here may import Angular.**
 */

import {
  assistantOf,
  enchanterOf,
  forgeOf,
  ladderTotal,
  materialOf,
  smithOf,
  warrenOf,
  type Catalogue,
  type Forge,
  type Material,
} from './catalogue';
import type { Commission } from './commission';

/** What a line prices, so a page can group and word it without parsing the label. */
export type LineKind =
  | 'base'
  | 'magic'
  | 'learn'
  | 'legendary'
  | 'metal'
  | 'slots'
  | 'effect'
  | 'favour'
  | 'forge'
  | 'craft';

/** One line of a step's ledger. */
export interface Line {
  kind: LineKind;
  label: string;
  /** `2³`, shown before the value where the number has a power behind it. */
  formula?: string;
  value: number;
  /** A favoured thing: shown struck, worth nothing, so the player sees what it bought. */
  struck?: boolean;
  /**
   * What the favour saved: the surcharge the line would have carried unfavoured. Set on a
   * struck warren line (`rules.unfavoured`); absent where nothing was waived, as at a forge
   * whose own difficulty is already nothing.
   */
  waived?: number;
  /** Who did the favouring, the material or the forge, on a struck warren line. */
  favouredBy?: string;
  /** On an effect's cost and on its favour line: the index of the effect in the commission. */
  effect?: number;
}

/**
 * One band of a roll: reach this DC and this is what the piece becomes. A graded enchant
 * has a band per number of effects that take; a study or smith roll has two, made or not.
 * The last band is always the floor, everything under the band above it.
 */
export interface Band {
  dc: number;
  outcome: string;
  /** The chance of landing in this band and no higher, 0–1. A step's bands sum to 1. */
  chance: number;
  /** True for the floor band: anything under the lowest DC. */
  floor?: boolean;
}

export interface Roll {
  who: string;
  bonus: number;
  advantage: boolean;
  flat: number;
  /**
   * The d20 face needed for the top DC: never below 2, because a natural 1 always fails,
   * and never above 20, because a natural 20 always succeeds. It agrees with `chance`.
   */
  needs: number;
  /** Probability of reaching the top DC, 0–1. */
  chance: number;
  /** Probability of reaching each band, top first: cumulative, so it falls as the bands rise. */
  bandChances: number[];
}

export type StepKind = 'study' | 'smith' | 'enchant';

export interface Step {
  kind: StepKind;
  title: string;
  lines: Line[];
  dc: number;
  /** The top DC first, the floor last. An enchant is graded; a study or smith is made or not. */
  bands: Band[];
  roll: Roll;
  notes: string[];
}

export interface Ledger {
  steps: Step[];
  actions: number;
  actionsAvailable: number;
  warnings: string[];
}

const SUPERSCRIPT = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];
function power(n: number): string {
  return `2${String(n)
    .split('')
    .map((d) => SUPERSCRIPT[Number(d)])
    .join('')}`;
}

/** The noun for a step's roll: the study step is a study, not an enchant. */
export function rollName(kind: StepKind): string {
  return kind === 'study' ? 'Studying' : kind === 'smith' ? 'Smithing' : 'Enchanting';
}

/** P(d20 + bonus ≥ dc), with a natural 20 always enough and a natural 1 never. */
export function chance(dc: number, bonus: number, advantage = false): number {
  const needs = dc - bonus;
  const single = needs <= 2 ? 0.95 : needs > 20 ? 0.05 : (21 - needs) / 20;
  return advantage ? 1 - (1 - single) * (1 - single) : single;
}

function ordinal(n: number): string {
  return ['first', 'second', 'third', 'fourth', 'fifth'][n - 1] ?? `${n}th`;
}

/**
 * What makes an effect's warren free. The material is credited before the forge, as the
 * January 2023 ruling credited blackwood for Kurald Galain at a forge that favours it too.
 */
function favouredBy(warrenId: string, forge: Forge, materials: Material[]): string | null {
  const material = materials.find((m) => m.favours.includes(warrenId));
  if (material) return material.name;
  return forge.warrens.includes(warrenId) ? forge.name : null;
}

/** The commission as the ledger prices it. */
export function price(commission: Commission, c: Catalogue): Ledger {
  const rules = c.rules;
  const warnings: string[] = [];

  const forge = forgeOf(c, commission.forgeId) ?? c.forges[0];
  const smith = smithOf(c, commission.smithId) ?? c.smiths[0];
  const enchanter = enchanterOf(c, commission.enchanterId) ?? c.enchanters[0];
  const assistant = assistantOf(c, commission.assistantId);

  const materials: Material[] = [];
  for (const id of commission.materialIds) {
    const material = materialOf(c, id);
    if (!material) continue;
    if (!material.usable) {
      warnings.push(
        material.standing === 'unusable'
          ? `${capitalise(material.name)} is unusable. Chaos stains; the forge refuses it.`
          : `${capitalise(material.name)} is not for the forge.`,
      );
      continue;
    }
    materials.push(material);
  }

  const magic = Math.min(Math.max(1, commission.magic), rules.maxMagic);
  const capacity = Math.max(0, magic - commission.existingEffects);
  let effects = commission.effects;
  if (effects.length > capacity) {
    warnings.push(
      `A piece carries at most as many effects as its magic level. Magic +${magic} with ${commission.existingEffects} already on it leaves room for ${capacity}; the last ${effects.length - capacity} are not priced.`,
    );
    effects = effects.slice(0, capacity);
  }
  const newEffects = effects.length;

  const steps: Step[] = [];

  // ---- Study ----
  if (commission.studySource.trim()) {
    const lines: Line[] = [
      { kind: 'base', label: 'Base', value: rules.base },
      {
        kind: 'learn',
        label: `${newEffects === 1 ? 'One effect' : `${capitalise(COUNT[newEffects] ?? String(newEffects))} effects`} to learn`,
        formula: power(newEffects),
        value: 2 ** newEffects,
      },
    ];
    if (commission.studyLegendary) {
      lines.push({ kind: 'legendary', label: 'Legendary source', value: rules.legendarySource });
    }
    const notes: string[] = [];
    if (!enchanter.master) {
      notes.push(`Only a master enchanter may study a source. ${enchanter.name} is not one; this step needs Samuel Yellin or his like.`);
    }
    const dc = total(lines);
    steps.push({
      kind: 'study',
      title: `Study · ${enchanter.name} · ${commission.studySource.trim()}`,
      lines,
      dc,
      ...madeOrNot(
        dc,
        'the source is learned',
        rollFor(enchanter.name, ladderTotal(enchanter.ladder), assistant ? rules : null, [dc]),
      ),
      notes,
    });
  }

  // ---- Smith ----
  if (commission.mode !== 'enchant') {
    const verb = commission.mode === 'rework' ? 'Rework to' : 'Make at';
    const lines: Line[] = [
      { kind: 'base', label: 'Base', value: rules.base },
      { kind: 'magic', label: `${verb} Magic +${magic}`, formula: power(magic), value: 2 ** magic },
    ];
    const metal = materials.find((m) => m.kind === 'metal');
    if (metal) lines.push({ kind: 'metal', label: `Infuse ${metal.name}`, value: rules.metalInfusion });
    if (newEffects > 0) {
      lines.push({
        kind: 'slots',
        label: newEffects === 1 ? 'One effect slot' : `${capitalise(COUNT[newEffects] ?? String(newEffects))} effect slots`,
        value: rules.slotCost * newEffects,
      });
    }
    lines.push(forgeLine(forge));
    const dc = total(lines);
    steps.push({
      kind: 'smith',
      title: `Smith · ${smith.name} · ${forge.name}`,
      lines,
      dc,
      ...madeOrNot(dc, 'the piece is made', rollFor(smith.name, ladderTotal(smith.ladder), null, [dc])),
      notes: [],
    });
  }

  // ---- Enchant ----
  if (newEffects > 0 || commission.mode === 'enchant') {
    const lines: Line[] = [
      { kind: 'base', label: 'Base', value: rules.base },
      { kind: 'magic', label: `Enchant to Magic +${magic}`, formula: power(magic), value: 2 ** magic },
    ];
    effects.forEach((effect, i) => {
      const k = commission.existingEffects + i + 1;
      const warren = warrenOf(c, effect.warrenId);
      const warrenName = warren?.name ?? 'an unknown warren';
      const by = favouredBy(effect.warrenId, forge, materials);
      lines.push({
        kind: 'effect',
        effect: i,
        label: `${capitalise(ordinal(k))} effect, ${warrenName}`,
        formula: power(k),
        value: 2 ** k,
      });
      if (by) {
        lines.push({
          kind: 'favour',
          effect: i,
          label: `${warrenName}, favoured by ${by}`,
          value: 0,
          struck: true,
          waived: rules.unfavoured,
          favouredBy: by,
        });
      } else {
        lines.push({ kind: 'favour', effect: i, label: `${warrenName}, unfavoured`, value: rules.unfavoured });
      }
    });
    lines.push(forgeLine(forge));
    if (enchanter.craft !== 0) {
      lines.push({
        kind: 'craft',
        label: `${enchanter.name}, ${enchanter.master ? 'master enchanter' : 'enchanter'}`,
        value: enchanter.craft,
      });
    }
    const dc = total(lines);

    const graded: { dc: number; outcome: string }[] = [];
    for (let n = newEffects; n >= 0; n--) {
      const bandDc = dc - rules.bandStep * (newEffects - n);
      const outcome =
        n === newEffects && n > 0
          ? newEffects === 1
            ? 'the effect takes'
            : `all ${COUNT[newEffects] ?? newEffects} effects take`
          : n > 0
            ? `${COUNT[n] ?? n} of ${COUNT[newEffects] ?? newEffects} effects take`
            : `Magic +${magic} holds, no effect takes`;
      graded.push({ dc: bandDc, outcome });
    }
    const roll = rollFor(
      enchanter.name,
      ladderTotal(enchanter.ladder),
      assistant ? rules : null,
      graded.map((b) => b.dc),
    );

    steps.push({
      kind: 'enchant',
      title: assistant
        ? `Enchant · ${enchanter.name}, ${assistant.name} assisting`
        : `Enchant · ${enchanter.name}`,
      lines,
      dc,
      bands: withChances(graded, 'nothing takes', roll),
      roll,
      notes: [],
    });
  }

  return {
    steps,
    actions: steps.length,
    actionsAvailable: rules.actionsPerDowntime,
    warnings,
  };
}

const COUNT: Record<number, string> = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five' };

function forgeLine(forge: Forge): Line {
  return forge.difficulty === 0
    ? { kind: 'forge', label: `${capitalise(forge.name)}, favoured`, value: 0, struck: true }
    : { kind: 'forge', label: capitalise(forge.name), value: forge.difficulty };
}

/**
 * The bands of a roll with the chance of landing in each, the floor included. `graded`
 * holds the reachable bands, top first; the floor is everything under the lowest of them.
 */
function withChances(graded: { dc: number; outcome: string }[], floor: string, roll: Roll): Band[] {
  const reach = roll.bandChances;
  const bands: Band[] = graded.map((b, i) => ({ ...b, chance: reach[i] - (i > 0 ? reach[i - 1] : 0) }));
  const lowest = graded[graded.length - 1].dc;
  bands.push({ dc: lowest - 1, outcome: floor, chance: 1 - reach[reach.length - 1], floor: true });
  return bands;
}

/** A study or a smith roll: one DC, made or not. */
function madeOrNot(dc: number, made: string, roll: Roll): { bands: Band[]; roll: Roll } {
  return { bands: withChances([{ dc, outcome: made }], 'it fails', roll), roll };
}

/** One face of the d20 and the band it lands in. */
export interface Face {
  face: number;
  /** Index into the step's bands; the floor band is the last. */
  band: number;
  /** How often this face is the one that counts: 1/20, or (2f - 1)/400 with advantage. */
  weight: number;
}

/**
 * The twenty faces of the die as this roll reads them: a natural 1 always lands in the
 * floor, a natural 20 always in the top band, and every other face where its total falls.
 * With advantage the higher of two dice counts, so face f comes up 2f - 1 times in 400.
 * Each band's faces weigh exactly its `chance`, which is what lets a page draw the die.
 */
export function dieFaces(step: Step): Face[] {
  const { roll, bands } = step;
  const bonus = roll.bonus + roll.flat;
  const dcs = bands.filter((b) => !b.floor).map((b) => b.dc);
  const floor = bands.length - 1;
  return Array.from({ length: 20 }, (_, i) => {
    const face = i + 1;
    let band = floor;
    if (face === 20) band = 0;
    else if (face > 1) {
      const at = dcs.findIndex((dc) => face + bonus >= dc);
      if (at >= 0) band = at;
    }
    return { face, band, weight: roll.advantage ? (2 * face - 1) / 400 : 1 / 20 };
  });
}

function total(lines: Line[]): number {
  return lines.reduce((sum, l) => sum + l.value, 0);
}

function rollFor(
  who: string,
  bonus: number,
  assistedBy: Catalogue['rules'] | null,
  dcs: number[],
): Roll {
  const advantage = assistedBy?.assistant === 'advantage';
  const flat = assistedBy?.assistant === 'flat' ? assistedBy.assistantFlat : 0;
  const top = dcs[0];
  return {
    who,
    bonus,
    advantage,
    flat,
    needs: Math.min(20, Math.max(2, top - bonus - flat)),
    chance: chance(top, bonus + flat, advantage),
    bandChances: dcs.map((dc) => chance(dc, bonus + flat, advantage)),
  };
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
