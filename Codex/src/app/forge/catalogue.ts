/**
 * The Forge's catalogue: who smiths, who enchants, which forge, which warrens, which
 * materials — and the numbers the DM may want to change without a build.
 *
 * The data lives in `public/forge.json` and is fetched at runtime, so a ruling made at
 * the table on a Tuesday can be on the page by Wednesday without anyone opening an
 * editor. These are the types it must satisfy, the lookups over it, and a validator
 * that refuses a catalogue which breaks the house rules.
 *
 * Pure, framework-free, tested. **Nothing here may import Angular.**
 */

export interface Warren {
  id: string;
  name: string;
  aspect: string;
}

export interface Forge {
  id: string;
  name: string;
  place: string;
  /** Warrens the forge favours: an enchantment drawn from one costs nothing extra. */
  warrens: string[];
  /** Added to every step priced at this forge. The Island Forge is +2 (March 2024). */
  difficulty: number;
  note?: string;
}

/** One rung of a skill ladder, the way Morgran's sheet writes Blacksmithing. */
export interface Rung {
  name: string;
  bonus: number;
}

export interface Smith {
  id: string;
  name: string;
  recordId: string | null;
  ladder: Rung[];
  note?: string;
}

export interface Enchanter {
  id: string;
  name: string;
  recordId: string | null;
  /** Only a master may study a source item (March 2024). */
  master: boolean;
  /** Added to the enchant step's DC. A master lowers it; an average mage leaves it (January 2023). */
  craft: number;
  ladder: Rung[];
  note?: string;
}

export interface Assistant {
  id: string;
  name: string;
  recordId: string | null;
}

export type MaterialKind = 'metal' | 'wood' | 'leather' | 'bone' | 'other';

export type MaterialStanding =
  | 'common'
  | 'fine'
  | 'peoples'
  | 'rare'
  | 'legendary'
  | 'held'
  | 'spent'
  | 'not-for-the-forge'
  | 'unusable';

export interface Material {
  id: string;
  name: string;
  kind: MaterialKind;
  standing: MaterialStanding;
  /** Warrens this material is favourable to: blackwood to Kurald Galain, the alloy to Hood. */
  favours: string[];
  /** False for anything the forge refuses: otataral, and everything Chaos has touched. */
  usable: boolean;
  note?: string;
}

export interface ItemGroup {
  id: string;
  name: string;
  kind: 'weapon' | 'armour';
  items: string[];
}

export interface Rules {
  /** Every step starts here. 10, in both of the DM's rulings. */
  base: number;
  /** Working a new metal into the piece. 4, January 2023. */
  metalInfusion: number;
  /** Per effect slot the smith must leave in the blade. 1, from the Dark Avenger's 25. */
  slotCost: number;
  /** An effect from a warren nothing favours, or a forge that favours nothing. 2, the Island Forge's price. */
  unfavoured: number;
  /** Studying a legendary source. 4, from the Dark Avenger's 22. */
  legendarySource: number;
  /** Each enchant band below the top is this much easier. 3, the 24 / 27 / 30 of March 2024. */
  bandStep: number;
  /** How an assistant helps the enchanter's roll. */
  assistant: 'advantage' | 'flat';
  assistantFlat: number;
  actionsPerDowntime: number;
  maxMagic: number;
}

export interface Catalogue {
  title: string;
  asOf: string;
  rules: Rules;
  warrens: Warren[];
  forges: Forge[];
  smiths: Smith[];
  enchanters: Enchanter[];
  assistants: Assistant[];
  materials: Material[];
  items: ItemGroup[];
  /** Decisions and proposals still open, shown to the DM and to no one else in prose. */
  open: string[];
}

export function ladderTotal(ladder: Rung[]): number {
  return ladder.reduce((sum, rung) => sum + rung.bonus, 0);
}

export function warrenOf(c: Catalogue, id: string): Warren | undefined {
  return c.warrens.find((w) => w.id === id);
}
export function forgeOf(c: Catalogue, id: string): Forge | undefined {
  return c.forges.find((f) => f.id === id);
}
export function smithOf(c: Catalogue, id: string): Smith | undefined {
  return c.smiths.find((s) => s.id === id);
}
export function enchanterOf(c: Catalogue, id: string): Enchanter | undefined {
  return c.enchanters.find((e) => e.id === id);
}
export function assistantOf(c: Catalogue, id: string | null): Assistant | undefined {
  return id === null ? undefined : c.assistants.find((a) => a.id === id);
}
export function materialOf(c: Catalogue, id: string): Material | undefined {
  return c.materials.find((m) => m.id === id);
}
export function itemGroupOf(c: Catalogue, id: string): ItemGroup | undefined {
  return c.items.find((g) => g.id === id);
}

/** `Kurald Galain (Darkness)`, the way the old app named them. */
export function warrenLabel(w: Warren): string {
  return `${w.name} (${w.aspect})`;
}

const CHAOS = /\bchaos\b/i;

/**
 * The house rules the data must keep, whoever edits it.
 *
 * Returns a list of problems; an empty list is a catalogue the page may load. The
 * material called "Chaos-beast metal" is allowed to exist — the players need to see
 * that it is refused — but it must be marked unusable, and no warren may be Chaos.
 */
export function validateCatalogue(c: Catalogue): string[] {
  const problems: string[] = [];
  const warrenIds = new Set(c.warrens.map((w) => w.id));

  for (const w of c.warrens) {
    if (CHAOS.test(w.name) || CHAOS.test(w.aspect) || CHAOS.test(w.id)) {
      problems.push(`Warren "${w.name}": Chaos is not a warren an enchantment may draw on.`);
    }
  }
  for (const f of c.forges) {
    for (const id of f.warrens) {
      if (!warrenIds.has(id)) problems.push(`Forge "${f.name}" favours unknown warren "${id}".`);
    }
  }
  for (const m of c.materials) {
    for (const id of m.favours) {
      if (!warrenIds.has(id)) problems.push(`Material "${m.name}" favours unknown warren "${id}".`);
    }
    if (CHAOS.test(m.name) && m.usable) {
      problems.push(`Material "${m.name}" is Chaos-touched and must be unusable.`);
    }
    if (m.standing === 'unusable' && m.usable) {
      problems.push(`Material "${m.name}" has standing "unusable" but is marked usable.`);
    }
  }
  if (c.smiths.length === 0) problems.push('No smith.');
  if (c.enchanters.length === 0) problems.push('No enchanter.');
  if (c.forges.length === 0) problems.push('No forge.');
  if (!c.enchanters.some((e) => e.master)) {
    problems.push('No master enchanter: nothing could ever be studied.');
  }
  for (const group of c.items) {
    if (group.items.length === 0) problems.push(`Item group "${group.name}" is empty.`);
  }
  if (c.rules.maxMagic < 1) problems.push('rules.maxMagic must be at least 1.');
  if (c.rules.bandStep < 1) problems.push('rules.bandStep must be at least 1.');

  return problems;
}
