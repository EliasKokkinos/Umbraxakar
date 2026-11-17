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

/** One line of a step's ledger. */
export interface Line {
  label: string;
  /** `2³`, shown before the value where the number has a power behind it. */
  formula?: string;
  value: number;
  /** A favoured thing: shown struck, worth nothing, so the player sees what it bought. */
  struck?: boolean;
}

/** One band of a graded roll: reach this DC and this is what the piece becomes. */
export interface Band {
  dc: number;
  outcome: string;
}

export interface Roll {
  who: string;
  bonus: number;
  advantage: boolean;
  flat: number;
  /** The d20 face needed for the top DC. */
  needs: number;
  /** Probability of reaching the top DC, 0–1. */
  chance: number;
  /** Probability of reaching each band, top first. */
  bandChances: number[];
}

export type StepKind = 'study' | 'smith' | 'enchant';

export interface Step {
  kind: StepKind;
  title: string;
  lines: Line[];
  dc: number;
  /** Enchant steps are graded; the first band is the top DC. */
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
      { label: 'Base', value: rules.base },
      {
        label: `${newEffects === 1 ? 'One effect' : `${capitalise(COUNT[newEffects] ?? String(newEffects))} effects`} to learn`,
        formula: power(newEffects),
        value: 2 ** newEffects,
      },
    ];
    if (commission.studyLegendary) lines.push({ label: 'Legendary source', value: rules.legendarySource });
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
      bands: [],
      roll: rollFor(enchanter.name, ladderTotal(enchanter.ladder), assistant ? rules : null, [dc]),
      notes,
    });
  }

  // ---- Smith ----
  if (commission.mode !== 'enchant') {
    const verb = commission.mode === 'rework' ? 'Rework to' : 'Make at';
    const lines: Line[] = [
      { label: 'Base', value: rules.base },
      { label: `${verb} Magic +${magic}`, formula: power(magic), value: 2 ** magic },
    ];
    const metal = materials.find((m) => m.kind === 'metal');
    if (metal) lines.push({ label: `Infuse ${metal.name}`, value: rules.metalInfusion });
    if (newEffects > 0) {
      lines.push({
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
      bands: [],
      roll: rollFor(smith.name, ladderTotal(smith.ladder), null, [dc]),
      notes: [],
    });
  }

  // ---- Enchant ----
  if (newEffects > 0 || commission.mode === 'enchant') {
    const lines: Line[] = [
      { label: 'Base', value: rules.base },
      { label: `Enchant to Magic +${magic}`, formula: power(magic), value: 2 ** magic },
    ];
    effects.forEach((effect, i) => {
      const k = commission.existingEffects + i + 1;
      const warren = warrenOf(c, effect.warrenId);
      const warrenName = warren?.name ?? 'an unknown warren';
      const by = favouredBy(effect.warrenId, forge, materials);
      lines.push({
        label: `${capitalise(ordinal(k))} effect, ${warrenName}`,
        formula: power(k),
        value: 2 ** k,
      });
      if (by) {
        lines.push({ label: `${warrenName}, favoured by ${by}`, value: 0, struck: true });
      } else {
        lines.push({ label: `${warrenName}, unfavoured`, value: rules.unfavoured });
      }
    });
    lines.push(forgeLine(forge));
    if (enchanter.craft !== 0) {
      lines.push({
        label: `${enchanter.name}, ${enchanter.master ? 'master enchanter' : 'enchanter'}`,
        value: enchanter.craft,
      });
    }
    const dc = total(lines);

    const bands: Band[] = [];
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
      bands.push({ dc: bandDc, outcome });
    }
    const lowest = bands[bands.length - 1].dc;
    bands.push({ dc: lowest - 1, outcome: 'nothing takes' });

    steps.push({
      kind: 'enchant',
      title: assistant
        ? `Enchant · ${enchanter.name}, ${assistant.name} assisting`
        : `Enchant · ${enchanter.name}`,
      lines,
      dc,
      bands,
      roll: rollFor(
        enchanter.name,
        ladderTotal(enchanter.ladder),
        assistant ? rules : null,
        bands.slice(0, -1).map((b) => b.dc),
      ),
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
    ? { label: `${capitalise(forge.name)}, favoured`, value: 0, struck: true }
    : { label: capitalise(forge.name), value: forge.difficulty };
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
    needs: Math.max(1, top - bonus - flat),
    chance: chance(top, bonus + flat, advantage),
    bandChances: dcs.map((dc) => chance(dc, bonus + flat, advantage)),
  };
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
