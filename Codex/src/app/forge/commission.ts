/**
 * A commission: what the player is asking the forge for, in the terms the DM prices.
 *
 * The page edits this and prices it; `describe` renders it as the one sentence the
 * player would have typed into Discord, which is also what the Copy button copies.
 *
 * Pure, framework-free, tested. **Nothing here may import Angular.**
 */

import {
  assistantOf,
  enchanterOf,
  forgeOf,
  materialOf,
  smithOf,
  warrenOf,
  type Catalogue,
} from './catalogue';

/** An enchantment the weapon is to carry: a name for the sheet and the warren it draws on. */
export interface Effect {
  name: string;
  warrenId: string;
}

/**
 * `make` forges a new piece; `rework` remakes an existing one ("transform to
 * Longsword", "rework the Leech"); `enchant` leaves the piece as it is and only adds
 * magic — the second step of the January 2023 ruling, which was an enchant alone.
 */
export type Mode = 'make' | 'rework' | 'enchant';

export interface Commission {
  mode: Mode;
  /** What is being reworked or enchanted. Ignored for `make`. */
  sourceName: string;
  itemGroupId: string;
  itemName: string;
  /** The magic level the piece is being made or taken to. */
  magic: number;
  /** Effects already on the piece before this commission. Only new ones are priced. */
  existingEffects: number;
  forgeId: string;
  smithId: string;
  enchanterId: string;
  assistantId: string | null;
  /** Up to two: the metal and the wood, as the old app had it. */
  materialIds: string[];
  /** The new effects this commission adds. */
  effects: Effect[];
  /** A source item the enchanter studies first, e.g. "the Holy Avenger". Empty for none. */
  studySource: string;
  studyLegendary: boolean;
}

/** A plain +1 longsword with one effect: the smallest real commission. */
export function defaultCommission(c: Catalogue): Commission {
  const forge = c.forges[0];
  const group = c.items.find((g) => g.id === 'martial-melee') ?? c.items[0];
  return {
    mode: 'make',
    sourceName: '',
    itemGroupId: group.id,
    itemName: group.items.includes('longsword') ? 'longsword' : group.items[0],
    magic: 1,
    existingEffects: 0,
    forgeId: forge.id,
    smithId: c.smiths[0].id,
    enchanterId: c.enchanters[0].id,
    assistantId: null,
    materialIds: [c.materials.find((m) => m.id === 'steel')?.id ?? c.materials[0].id],
    effects: [{ name: 'an unnamed effect', warrenId: forge.warrens[0] ?? c.warrens[0].id }],
    studySource: '',
    studyLegendary: false,
  };
}

/** The most effects a piece may carry: as many as its magic level (January 2023). */
export function effectCapacity(commission: Commission): number {
  return Math.max(0, commission.magic - commission.existingEffects);
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function withArticle(noun: string): string {
  return /^[aeiou]/i.test(noun) ? `an ${noun}` : `a ${noun}`;
}

/**
 * The commission as the player would write it. One paragraph, no labels.
 *
 * > Morgran Lightforge will rework the Leech into a longsword of Magic +3, in the Castle
 * > Forge, from necromantic alloy, with Samuel Yellin enchanting and Darwin assisting,
 * > after studying the Holy Avenger. Three effects: blood-drinking by Hood, …
 */
export function describe(commission: Commission, c: Catalogue): string {
  const smith = smithOf(c, commission.smithId)?.name ?? 'The smith';
  const enchanter = enchanterOf(c, commission.enchanterId)?.name ?? 'the enchanter';
  const assistant = assistantOf(c, commission.assistantId)?.name;
  const forge = forgeOf(c, commission.forgeId)?.name ?? 'the forge';
  const materials = commission.materialIds
    .map((id) => materialOf(c, id)?.name)
    .filter((n): n is string => Boolean(n));
  const piece = `${withArticle(commission.itemName)} of Magic +${commission.magic}`;
  const source = commission.sourceName.trim() || 'the piece';

  let head: string;
  switch (commission.mode) {
    case 'make':
      head = `${smith} will make ${piece}, in ${forge}`;
      break;
    case 'rework':
      head = `${smith} will rework ${source} into ${piece}, in ${forge}`;
      break;
    case 'enchant':
      head = `${enchanter} will take ${source} to Magic +${commission.magic}, in ${forge}`;
      break;
  }
  if (commission.mode !== 'enchant' && materials.length) head += `, from ${joinNames(materials)}`;
  if (commission.mode !== 'enchant') head += `, with ${enchanter} enchanting`;
  if (assistant) head += `${commission.mode === 'enchant' ? ', with' : ' and'} ${assistant} assisting`;
  if (commission.studySource.trim()) head += `, after studying ${commission.studySource.trim()}`;
  head += '.';

  const effects = commission.effects.map((e) => {
    const warren = warrenOf(c, e.warrenId)?.name ?? 'an unknown warren';
    return `${e.name.trim() || 'an unnamed effect'} by ${warren}`;
  });
  const count = effects.length;
  const tail =
    count === 0
      ? 'No new effects.'
      : `${count === 1 ? 'One effect' : `${COUNT_WORDS[count] ?? count} effects`}: ${joinNames(effects)}.`;

  return `${head} ${tail}`;
}

const COUNT_WORDS: Record<number, string> = { 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five' };
