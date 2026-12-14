/**
 * The fight on the table: who is in it, and whose turn it is.
 *
 * The DM chooses which monsters and how many are actually in this fight, adds more when the
 * second wave arrives, and the party joins by name with the initiative each player called
 * out. Monsters roll their own initiative; identical monsters added together may share one
 * roll and one turn (the 5e DMG's way to keep a big fight moving), which is the default.
 *
 * The turn is held as a key, not an index, so adding or removing a creature mid-fight never
 * moves it. A creature marked down stays in the list (it may get up) and is skipped.
 *
 * There is deliberately no hit-point tracking: the DM keeps those where they always have.
 * Pure, no Angular.
 */

import { Rng } from './notation';
import { Monster, PartyMember } from './monster';

export interface Combatant {
  id: string;
  kind: 'monster' | 'pc';
  /** "Goblin 2", "Morgran". */
  name: string;
  monsterId: string | null;
  /** Creatures sharing one initiative and one turn share a group id. */
  group: string | null;
  initiative: number | null;
  /** Breaks ties, highest first. */
  bonus: number;
  down: boolean;
}

export interface Fight {
  combatants: Combatant[];
  /** 0 before the first turn. */
  round: number;
  /** The key of the row whose turn it is (`turnKey`), or null before the fight starts. */
  turn: string | null;
}

export const EMPTY_FIGHT: Fight = { combatants: [], round: 0, turn: null };

export const FIGHT_LIMITS = { combatants: 60, perAdd: 20 } as const;

/** One row of the turn order: a creature, or a group taking its turn together. */
export interface TurnRow {
  key: string;
  label: string;
  initiative: number | null;
  members: Combatant[];
  kind: 'monster' | 'pc';
  down: boolean;
}

export function turnKey(c: Combatant): string {
  return c.group ? `g:${c.group}` : `c:${c.id}`;
}

/**
 * The turn order. Highest initiative first; ties go to the higher bonus, then to the party
 * (a 5e table convention the DM can override by editing a number), then by name. Creatures
 * still waiting for an initiative are listed last, in the order they joined.
 */
export function turnOrder(fight: Fight): TurnRow[] {
  const rows = new Map<string, TurnRow>();
  for (const c of fight.combatants) {
    const key = turnKey(c);
    const row = rows.get(key);
    if (row) row.members.push(c);
    else rows.set(key, { key, label: c.name, initiative: c.initiative, members: [c], kind: c.kind, down: false });
  }
  const list = [...rows.values()];
  for (const r of list) {
    r.down = r.members.every((m) => m.down);
    if (r.members.length > 1) r.label = `${baseName(r.members[0].name)} ×${r.members.length}`;
  }
  const joined = new Map(list.map((r, i) => [r.key, i]));
  return list.sort((a, b) => {
    if (a.initiative === null || b.initiative === null) {
      if (a.initiative === null && b.initiative === null) return joined.get(a.key)! - joined.get(b.key)!;
      return a.initiative === null ? 1 : -1;
    }
    return (
      b.initiative - a.initiative ||
      b.members[0].bonus - a.members[0].bonus ||
      (a.kind === b.kind ? 0 : a.kind === 'pc' ? -1 : 1) ||
      a.label.localeCompare(b.label) ||
      joined.get(a.key)! - joined.get(b.key)!
    );
  });
}

/** "Goblin 3" → "Goblin". */
export function baseName(name: string): string {
  return name.replace(/\s+\d+$/, '');
}

/**
 * Add `count` of a monster. Numbering carries on from any already in the fight ("Goblin 4"
 * after three), and a lone unnumbered one becomes "Goblin 1" when a second joins. Once the
 * fight has started, the newcomers roll initiative at once.
 */
export function addMonsters(
  fight: Fight,
  monster: Monster,
  count: number,
  options: { shared: boolean; rng: Rng; newId: () => string },
): Fight {
  const room = FIGHT_LIMITS.combatants - fight.combatants.length;
  const n = Math.max(0, Math.min(count, FIGHT_LIMITS.perAdd, room));
  if (!n) return fight;

  const same = fight.combatants.filter((c) => c.monsterId === monster.id);
  let combatants = fight.combatants;
  const numbers = same.map((c) => Number(/\s(\d+)$/.exec(c.name)?.[1] ?? 0));
  let next = Math.max(0, ...numbers) + 1;
  if (same.length === 1 && numbers[0] === 0) {
    combatants = combatants.map((c) => (c.id === same[0].id ? { ...c, name: `${monster.name} 1` } : c));
    next = 2;
  }
  const numbered = same.length > 0 || n > 1;
  const group = options.shared && n > 1 ? options.newId() : null;
  const started = fight.round > 0;
  const shared = started && group ? roll(monster.initiative, options.rng) : null;
  const added: Combatant[] = [];
  for (let i = 0; i < n; i++) {
    added.push({
      id: options.newId(),
      kind: 'monster',
      name: numbered ? `${monster.name} ${next + i}` : monster.name,
      monsterId: monster.id,
      group,
      initiative: started ? (shared ?? roll(monster.initiative, options.rng)) : null,
      bonus: monster.initiative,
      down: false,
    });
  }
  return { ...fight, combatants: [...combatants, ...added] };
}

function roll(bonus: number, rng: Rng): number {
  return rng(20) + bonus;
}

/** Add the party by name, skipping anyone already in. */
export function addParty(fight: Fight, party: readonly PartyMember[], newId: () => string): Fight {
  const present = new Set(fight.combatants.filter((c) => c.kind === 'pc').map((c) => c.name.toLowerCase()));
  const room = FIGHT_LIMITS.combatants - fight.combatants.length;
  const added = party
    .filter((p) => !present.has(p.name.toLowerCase()))
    .slice(0, Math.max(0, room))
    .map<Combatant>((p) => ({ id: newId(), kind: 'pc', name: p.name, monsterId: null, group: null, initiative: null, bonus: 0, down: false }));
  return added.length ? { ...fight, combatants: [...fight.combatants, ...added] } : fight;
}

/** Roll for every monster still without an initiative; a group rolls once. */
export function rollInitiative(fight: Fight, rng: Rng): Fight {
  const byGroup = new Map<string, number>();
  const combatants = fight.combatants.map((c) => {
    if (c.kind !== 'monster' || c.initiative !== null) return c;
    if (c.group) {
      if (!byGroup.has(c.group)) {
        const already = fight.combatants.find((o) => o.group === c.group && o.initiative !== null);
        byGroup.set(c.group, already?.initiative ?? roll(c.bonus, rng));
      }
      return { ...c, initiative: byGroup.get(c.group)! };
    }
    return { ...c, initiative: roll(c.bonus, rng) };
  });
  return { ...fight, combatants };
}

/** Set a creature's initiative (a player calls theirs out); a group moves together. */
export function setInitiative(fight: Fight, id: string, value: number | null): Fight {
  const target = fight.combatants.find((c) => c.id === id);
  if (!target) return fight;
  const v = value === null || !Number.isFinite(value) ? null : Math.max(-10, Math.min(60, Math.round(value)));
  return {
    ...fight,
    combatants: fight.combatants.map((c) => (c.id === id || (target.group && c.group === target.group) ? { ...c, initiative: v } : c)),
  };
}

/** Whether everyone has an initiative, so the first turn can be given. */
export function ready(fight: Fight): boolean {
  return fight.combatants.length > 0 && fight.combatants.every((c) => c.initiative !== null);
}

/** Begin round 1 at the top of the order. Monsters without an initiative roll first. */
export function startFight(fight: Fight, rng: Rng): Fight {
  const rolled = rollInitiative(fight, rng);
  const first = turnOrder(rolled).find((r) => !r.down && r.initiative !== null);
  return first ? { ...rolled, round: 1, turn: first.key } : rolled;
}

/** The next turn, skipping rows that are down or still waiting; wrapping starts a new round. */
export function step(fight: Fight, delta: 1 | -1): Fight {
  if (fight.round === 0) return fight;
  const order = turnOrder(fight).filter((r) => r.initiative !== null);
  const live = order.filter((r) => !r.down || r.key === fight.turn);
  if (!live.length) return fight;
  let at = order.findIndex((r) => r.key === fight.turn);
  let round = fight.round;
  for (let i = 0; i < order.length; i++) {
    at += delta;
    if (at >= order.length) {
      at = 0;
      round++;
    } else if (at < 0) {
      if (round <= 1) return fight; // nothing before the first turn
      at = order.length - 1;
      round--;
    }
    if (!order[at].down) return { ...fight, round, turn: order[at].key };
  }
  return fight;
}

export function setDown(fight: Fight, id: string, down: boolean): Fight {
  return { ...fight, combatants: fight.combatants.map((c) => (c.id === id ? { ...c, down } : c)) };
}

/** Take a creature out. If it held the turn alone, the turn passes on first. */
export function remove(fight: Fight, id: string): Fight {
  const target = fight.combatants.find((c) => c.id === id);
  if (!target) return fight;
  let f = fight;
  const key = turnKey(target);
  const alone = fight.combatants.filter((c) => turnKey(c) === key).length === 1;
  if (alone && fight.turn === key) {
    const moved = step(fight, 1);
    f = moved.turn === key ? { ...fight, turn: null } : moved;
  }
  const combatants = f.combatants.filter((c) => c.id !== id);
  return combatants.length ? { ...f, combatants } : EMPTY_FIGHT;
}

/** The creatures of the row whose turn it is. */
export function current(fight: Fight): TurnRow | null {
  return turnOrder(fight).find((r) => r.key === fight.turn) ?? null;
}

// ---- storage ----

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** A fight read back from this browser's storage, made safe. */
export function readFight(value: unknown): Fight {
  if (!value || typeof value !== 'object') return EMPTY_FIGHT;
  const v = value as Record<string, unknown>;
  const combatants: Combatant[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(v['combatants']) ? v['combatants'] : []) {
    if (!raw || typeof raw !== 'object') continue;
    const c = raw as Record<string, unknown>;
    const name = typeof c['name'] === 'string' ? c['name'].trim().slice(0, 80) : '';
    if (typeof c['id'] !== 'string' || !ID.test(c['id']) || seen.has(c['id']) || !name) continue;
    seen.add(c['id']);
    const num = (x: unknown, min: number, max: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(min, Math.min(max, Math.round(x))) : null);
    combatants.push({
      id: c['id'],
      kind: c['kind'] === 'pc' ? 'pc' : 'monster',
      name,
      monsterId: typeof c['monsterId'] === 'string' && ID.test(c['monsterId']) ? c['monsterId'] : null,
      group: typeof c['group'] === 'string' && ID.test(c['group']) ? c['group'] : null,
      initiative: num(c['initiative'], -10, 60),
      bonus: num(c['bonus'], -10, 30) ?? 0,
      down: c['down'] === true,
    });
    if (combatants.length >= FIGHT_LIMITS.combatants) break;
  }
  const fight: Fight = { combatants, round: 0, turn: null };
  const round = typeof v['round'] === 'number' && Number.isInteger(v['round']) && v['round'] > 0 ? Math.min(v['round'], 999) : 0;
  const turn = typeof v['turn'] === 'string' ? v['turn'] : null;
  if (round && turn && turnOrder(fight).some((r) => r.key === turn)) return { ...fight, round, turn };
  return fight;
}
