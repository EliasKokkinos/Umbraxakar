/**
 * Turning a press into a roll: an action, a multiattack, a check, or a typed formula.
 *
 * Every roll the DM makes is a `RollRecord`: a title for the laptop, and rows of parts. A
 * single attack is one row (to hit, then damage by type); a multiattack is a row per attack;
 * three goblins attacking is a row per goblin. That shape is what makes a battle fast: one
 * press rolls what the table would otherwise roll die by die.
 *
 * The 5e rules encoded here:
 * - A natural 20 on an attack is a critical hit: the damage dice are rolled twice, the
 *   modifiers added once. A natural 1 misses whatever the total.
 * - With a target AC, an attack hits on a total of at least the AC (a crit always hits).
 * - A saving-throw effect rolls its damage once per creature using it; the DM applies it to
 *   every target, and half of it where the stat block says so.
 * - Advantage and disadvantage apply to the d20 only.
 *
 * Pure, no Angular. The randomness is passed in, so every rule is tested with scripted dice.
 */

import { DieRoll, FormulaRoll, Rng, RollMode, diceOf, formulaText, naturalD20, parseFormula, rollFormula, withMode } from './notation';
import { ABILITY_NAMES, Ability, Monster, MonsterAction, saveBonus, signed } from './monster';

export type PartKind = 'attack' | 'check' | 'damage' | 'plain';

export interface RollPart {
  /** "To hit", "Slashing", "Dexterity save", "2d6 + 3". */
  label: string;
  kind: PartKind;
  /** The formula as rolled, with advantage written in. */
  formula: string;
  roll: FormulaRoll;
  /** The kept d20 of an attack or a check. */
  natural: number | null;
  /** Damage only: half of it, rounded down, when a save halves it. */
  half: number | null;
}

export interface RollRow {
  /** Who made it, or which attack of a multiattack: "Goblin 2", "Frost Blade 2". Null for one. */
  who: string | null;
  parts: RollPart[];
  crit: boolean;
  fumble: boolean;
  /** With a target AC: whether the attack hit. Null without an AC or without an attack. */
  hit: boolean | null;
}

export interface RollRecord {
  id: string;
  at: number;
  /** For the laptop only: "Goblin 2 · Scimitar". Never sent to the TV unless the DM shows it. */
  title: string;
  /** The rule to apply: "DC 21 Constitution save, half on a success". */
  note: string | null;
  mode: RollMode;
  vsAc: number | null;
  rows: RollRow[];
}

export interface RollOptions {
  rng: Rng;
  mode?: RollMode;
  /** The target's AC, to mark hits and misses. */
  vsAc?: number | null;
  id: string;
  at: number;
}

/** A creature using an action: its label in the fight, for the row. */
export interface Actor {
  label: string;
}

function part(label: string, kind: PartKind, text: string, rng: Rng, mode: RollMode, crit = false): RollPart | null {
  const parsed = parseFormula(text);
  if (!parsed.ok) return null;
  const f = kind === 'attack' || kind === 'check' ? withMode(parsed.formula, mode) : parsed.formula;
  const roll = rollFormula(f, rng, { crit });
  return { label, kind, formula: formulaText(f), roll, natural: kind === 'attack' || kind === 'check' ? naturalD20(roll) : null, half: null };
}

function damageLabel(type: string): string {
  return type ? type.charAt(0).toUpperCase() + type.slice(1) : 'Damage';
}

/** One use of one action: to hit, then each damage part. */
function useAction(action: MonsterAction, who: string | null, o: Required<Omit<RollOptions, 'id' | 'at'>>): RollRow {
  const parts: RollPart[] = [];
  let crit = false;
  let fumble = false;
  let hit: boolean | null = null;
  if (action.attack !== null) {
    const toHit = part('To hit', 'attack', `1d20 ${action.attack < 0 ? '-' : '+'} ${Math.abs(action.attack)}`, o.rng, o.mode);
    if (toHit) {
      parts.push(toHit);
      crit = toHit.natural === 20;
      fumble = toHit.natural === 1;
      if (o.vsAc !== null) hit = !fumble && (crit || toHit.roll.total >= o.vsAc);
    }
  }
  for (const d of action.damage) {
    const p = part(damageLabel(d.type), 'damage', d.formula, o.rng, 'normal', crit);
    if (!p) continue;
    p.roll.total = Math.max(0, p.roll.total);
    if (action.save?.half) p.half = Math.floor(p.roll.total / 2);
    parts.push(p);
  }
  return { who, parts, crit, fumble, hit };
}

export function saveNote(action: MonsterAction): string | null {
  if (!action.save) return null;
  const s = action.save;
  return `DC ${s.dc} ${ABILITY_NAMES[s.ability]} save${s.half ? ', half on a success' : ''}`;
}

/**
 * Roll an action for one or more creatures. A multiattack rolls each attack it names, as many
 * times as it names it, for each creature.
 */
export function rollAction(monster: Monster, action: MonsterAction, actors: readonly Actor[], options: RollOptions): RollRecord {
  const o = { rng: options.rng, mode: options.mode ?? 'normal', vsAc: options.vsAc ?? null };
  const many = actors.length > 1;
  const rows: RollRow[] = [];
  const uses = expand(monster, action);
  for (const actor of actors.length ? actors : [{ label: monster.name }]) {
    for (const u of uses) {
      const who = [many ? actor.label : null, u.label].filter((x): x is string => !!x).join(' · ') || null;
      rows.push(useAction(u.action, who, o));
    }
  }
  const notes = [...new Set(uses.map((u) => saveNote(u.action)).filter((n): n is string => !!n))];
  const name = actors.length === 1 ? actors[0].label : actors.length > 1 ? `${monster.name} ×${actors.length}` : monster.name;
  return { id: options.id, at: options.at, title: `${name} · ${action.name}`, note: notes.join('; ') || null, mode: o.mode, vsAc: o.vsAc, rows };
}

/** The attacks a press makes: the action itself, or what its multiattack names. */
export function expand(monster: Monster, action: MonsterAction): { action: MonsterAction; label: string | null }[] {
  if (!action.multi.length) return [{ action, label: null }];
  const out: { action: MonsterAction; label: string | null }[] = [];
  for (const ref of action.multi) {
    const target = monster.actions.find((a) => a.id === ref.action);
    if (!target || target.multi.length) continue;
    for (let i = 1; i <= ref.count; i++) out.push({ action: target, label: ref.count > 1 ? `${target.name} ${i}` : target.name });
  }
  return out.length ? out : [{ action, label: null }];
}

/** An ability check, a save or initiative: d20 plus a bonus. */
export function rollCheck(title: string, label: string, bonus: number, options: RollOptions): RollRecord {
  const mode = options.mode ?? 'normal';
  const p = part(label, 'check', `1d20 ${bonus < 0 ? '-' : '+'} ${Math.abs(bonus)}`, options.rng, mode)!;
  return {
    id: options.id,
    at: options.at,
    title,
    note: null,
    mode,
    vsAc: null,
    rows: [{ who: null, parts: [p], crit: p.natural === 20, fumble: p.natural === 1, hit: null }],
  };
}

export function rollSave(monster: Monster, ability: Ability, who: string, options: RollOptions): RollRecord {
  const bonus = saveBonus(monster, ability);
  return rollCheck(`${who} · ${ABILITY_NAMES[ability]} save ${signed(bonus)}`, `${ABILITY_NAMES[ability]} save`, bonus, options);
}

/** A formula typed by the DM. Advantage applies to its d20, if it has a single one. */
export function rollTyped(text: string, options: RollOptions): RollRecord | { error: string } {
  const parsed = parseFormula(text);
  if (!parsed.ok) return { error: parsed.error };
  const mode = options.mode ?? 'normal';
  const f = withMode(parsed.formula, mode);
  const roll = rollFormula(f, options.rng);
  const natural = naturalD20(roll);
  const isD20 = natural !== null;
  const p: RollPart = { label: formulaText(f), kind: isD20 ? 'check' : 'plain', formula: formulaText(f), roll, natural, half: null };
  return {
    id: options.id,
    at: options.at,
    title: formulaText(parsed.formula),
    note: null,
    mode,
    vsAc: null,
    rows: [{ who: null, parts: [p], crit: natural === 20, fumble: natural === 1, hit: null }],
  };
}

// ---- reading a record ----

/** The damage of a row, by type, counting only hits when the AC is known. */
export function damageTotal(record: RollRecord): { total: number; byType: { type: string; total: number }[] } {
  const byType = new Map<string, number>();
  for (const row of record.rows) {
    if (row.hit === false || (row.fumble && row.parts.some((p) => p.kind === 'attack'))) continue;
    for (const p of row.parts) {
      if (p.kind !== 'damage') continue;
      byType.set(p.label, (byType.get(p.label) ?? 0) + p.roll.total);
    }
  }
  const list = [...byType].map(([type, total]) => ({ type, total }));
  return { total: list.reduce((s, x) => s + x.total, 0), byType: list };
}

/** How many attacks hit, of how many, when the AC is known. */
export function hits(record: RollRecord): { hit: number; of: number } | null {
  const judged = record.rows.filter((r) => r.hit !== null);
  return judged.length ? { hit: judged.filter((r) => r.hit).length, of: judged.length } : null;
}

export function allDice(record: RollRecord): DieRoll[] {
  return record.rows.flatMap((r) => r.parts.flatMap((p) => diceOf(p.roll)));
}

/** One line for the log and the screen reader: "To hit 27 · Slashing 45 · Cold 18". */
export function summary(row: RollRow): string {
  return row.parts.map((p) => `${p.label} ${p.roll.total}${p.half !== null ? ` (half ${p.half})` : ''}`).join(' · ');
}
