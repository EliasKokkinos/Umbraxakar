/**
 * A monster or boss as the DM keeps it: the numbers a fight needs and every action with its
 * dice set, so a roll is one press.
 *
 * Plain data, no Angular. Stored in the `bestiary` document beside the party, read back
 * through `readBestiary`, and like everything else that comes out of storage or an import
 * file it is untrusted until it has been through a reader here.
 */

import { parseFormula } from './notation';

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type Ability = (typeof ABILITIES)[number];

export const ABILITY_NAMES: Readonly<Record<Ability, string>> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

export type ActionSection = 'trait' | 'spell' | 'action' | 'bonus' | 'reaction' | 'legendary' | 'lair';

/** In the order a stat block prints them. */
export const SECTION_ORDER: readonly ActionSection[] = ['action', 'bonus', 'reaction', 'legendary', 'lair', 'spell', 'trait'];

export const SECTION_TITLES: Readonly<Record<ActionSection, string>> = {
  trait: 'Traits',
  spell: 'Spells',
  action: 'Actions',
  bonus: 'Bonus actions',
  reaction: 'Reactions',
  legendary: 'Legendary actions',
  lair: 'Lair actions',
};

export interface DamagePart {
  /** Dice notation, such as `4d12 + 12`. */
  formula: string;
  /** Lower case, such as `slashing`; empty when the stat block gives none. */
  type: string;
}

export interface SaveSpec {
  dc: number;
  ability: Ability;
  /** Half damage on a successful save. */
  half: boolean;
}

export interface MultiRef {
  /** The id of another action of the same monster. */
  action: string;
  count: number;
}

export interface MonsterAction {
  id: string;
  name: string;
  section: ActionSection;
  /** The stat block's words, for the DM to read. Never on the TV. */
  text: string;
  /** The to-hit bonus, or null if it is not an attack roll. */
  attack: number | null;
  damage: DamagePart[];
  save: SaveSpec | null;
  /** As printed: `5–6`, `6`, `after a Short or Long Rest`. Shown, not tracked. */
  recharge: string;
  /** As printed: `3/Day`, `1/Day each`. Shown, not tracked. */
  uses: string;
  /** A multiattack: which other actions it makes, and how many times. */
  multi: MultiRef[];
}

export interface Skill {
  name: string;
  bonus: number;
}

export interface Monster {
  id: string;
  name: string;
  /** Size, type and alignment, as printed. */
  meta: string;
  ac: string;
  hp: string;
  speed: string;
  /** Ability scores. */
  abilities: Record<Ability, number>;
  /** Saving throw bonuses the stat block lists; the rest use the ability modifier. */
  saves: Partial<Record<Ability, number>>;
  skills: Skill[];
  /** Initiative bonus: printed in a 2024 stat block, else the Dexterity modifier. */
  initiative: number;
  cr: string;
  /** The DM's own notes on running it. */
  notes: string;
  actions: MonsterAction[];
  updatedAt: string;
}

export interface PartyMember {
  id: string;
  name: string;
}

export interface Bestiary {
  monsters: Monster[];
  /** The player characters, by name only, for the initiative order. */
  party: PartyMember[];
}

export const MONSTER_LIMITS = { name: 120, meta: 200, short: 200, text: 4000, notes: 20_000, actions: 80, monsters: 2000, party: 20 } as const;

export function modifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

export function saveBonus(m: Monster, ability: Ability): number {
  return m.saves[ability] ?? modifier(m.abilities[ability]);
}

export function signed(n: number): string {
  return n < 0 ? `−${Math.abs(n)}` : `+${n}`;
}

/** Whether pressing the action rolls anything. */
export function rollable(action: MonsterAction): boolean {
  return action.attack !== null || action.damage.length > 0 || action.save !== null || action.multi.length > 0;
}

export function blankMonster(id: string, name: string, now: Date): Monster {
  return {
    id,
    name,
    meta: '',
    ac: '',
    hp: '',
    speed: '',
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    saves: {},
    skills: [],
    initiative: 0,
    cr: '',
    notes: '',
    actions: [],
    updatedAt: now.toISOString(),
  };
}

export function blankAction(id: string, section: ActionSection = 'action'): MonsterAction {
  return { id, name: '', section, text: '', attack: null, damage: [], save: null, recharge: '', uses: '', multi: [] };
}

// ---- readers ----

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const SECTIONS = new Set<ActionSection>(SECTION_ORDER);

function str(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function int(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
}

function readDamage(value: unknown): DamagePart | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const formula = str(v['formula'], 120).trim();
  if (!formula || !parseFormula(formula).ok) return null;
  return { formula, type: str(v['type'], 40).trim().toLowerCase() };
}

function readSave(value: unknown): SaveSpec | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (!ABILITIES.includes(v['ability'] as Ability)) return null;
  return { dc: int(v['dc'], 1, 40, 10), ability: v['ability'] as Ability, half: v['half'] === true };
}

export function readAction(value: unknown): MonsterAction | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v['id'] !== 'string' || !ID.test(v['id'])) return null;
  const multi = Array.isArray(v['multi'])
    ? v['multi'].flatMap((m) => {
        if (!m || typeof m !== 'object') return [];
        const r = m as Record<string, unknown>;
        return typeof r['action'] === 'string' && ID.test(r['action']) ? [{ action: r['action'], count: int(r['count'], 1, 10, 1) }] : [];
      })
    : [];
  return {
    id: v['id'],
    name: str(v['name'], MONSTER_LIMITS.name),
    section: SECTIONS.has(v['section'] as ActionSection) ? (v['section'] as ActionSection) : 'action',
    text: str(v['text'], MONSTER_LIMITS.text),
    attack: typeof v['attack'] === 'number' && Number.isFinite(v['attack']) ? int(v['attack'], -10, 40, 0) : null,
    damage: Array.isArray(v['damage']) ? v['damage'].map(readDamage).filter((d): d is DamagePart => !!d).slice(0, 8) : [],
    save: readSave(v['save']),
    recharge: str(v['recharge'], 60),
    uses: str(v['uses'], 60),
    multi: multi.slice(0, 12),
  };
}

export function readMonster(value: unknown): Monster | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v['id'] !== 'string' || !ID.test(v['id'])) return null;
  const name = str(v['name'], MONSTER_LIMITS.name).trim();
  if (!name) return null;
  const rawAbilities = (v['abilities'] && typeof v['abilities'] === 'object' ? v['abilities'] : {}) as Record<string, unknown>;
  const abilities = Object.fromEntries(ABILITIES.map((a) => [a, int(rawAbilities[a], 1, 30, 10)])) as Record<Ability, number>;
  const rawSaves = (v['saves'] && typeof v['saves'] === 'object' ? v['saves'] : {}) as Record<string, unknown>;
  const saves: Partial<Record<Ability, number>> = {};
  for (const a of ABILITIES) if (typeof rawSaves[a] === 'number') saves[a] = int(rawSaves[a], -10, 30, 0);
  const actions = Array.isArray(v['actions']) ? v['actions'].map(readAction).filter((a): a is MonsterAction => !!a) : [];
  const ids = new Set<string>();
  const unique = actions.filter((a) => !ids.has(a.id) && ids.add(a.id)).slice(0, MONSTER_LIMITS.actions);
  const known = new Set(unique.map((a) => a.id));
  return {
    id: v['id'],
    name,
    meta: str(v['meta'], MONSTER_LIMITS.meta),
    ac: str(v['ac'], MONSTER_LIMITS.short),
    hp: str(v['hp'], MONSTER_LIMITS.short),
    speed: str(v['speed'], MONSTER_LIMITS.short),
    abilities,
    saves,
    skills: Array.isArray(v['skills'])
      ? v['skills'].flatMap((s) => {
          if (!s || typeof s !== 'object') return [];
          const r = s as Record<string, unknown>;
          const n = str(r['name'], 40).trim();
          return n ? [{ name: n, bonus: int(r['bonus'], -10, 40, 0) }] : [];
        }).slice(0, 30)
      : [],
    initiative: int(v['initiative'], -10, 30, modifier(abilities.dex)),
    cr: str(v['cr'], 60),
    notes: str(v['notes'], MONSTER_LIMITS.notes),
    // A multiattack may only name actions the monster has.
    actions: unique.map((a) => ({ ...a, multi: a.multi.filter((m) => known.has(m.action) && m.action !== a.id) })),
    updatedAt: typeof v['updatedAt'] === 'string' && !Number.isNaN(Date.parse(v['updatedAt'])) ? v['updatedAt'] : new Date(0).toISOString(),
  };
}

export function readParty(value: unknown): PartyMember[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: PartyMember[] = [];
  for (const p of value) {
    if (!p || typeof p !== 'object') continue;
    const r = p as Record<string, unknown>;
    const name = str(r['name'], 60).trim();
    if (typeof r['id'] !== 'string' || !ID.test(r['id']) || !name || seen.has(r['id'])) continue;
    seen.add(r['id']);
    out.push({ id: r['id'], name });
  }
  return out.slice(0, MONSTER_LIMITS.party);
}

/** The stored document, made safe. A bare array is read as monsters, for hand-made files. */
export function readBestiary(value: unknown): Bestiary {
  const v = (Array.isArray(value) ? { monsters: value } : value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const monsters = Array.isArray(v['monsters']) ? v['monsters'].map(readMonster).filter((m): m is Monster => !!m) : [];
  const ids = new Set<string>();
  return {
    monsters: monsters.filter((m) => !ids.has(m.id) && ids.add(m.id)).slice(0, MONSTER_LIMITS.monsters),
    party: readParty(v['party']),
  };
}
