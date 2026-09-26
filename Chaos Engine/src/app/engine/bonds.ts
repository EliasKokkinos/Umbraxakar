// Bonds: how a hero changes one particular group when they ride with it. Uruk lends a Letheri
// host his terrible strength, but the men fear the K'Chain beside them and die the faster for it.
import { GameState, Result, Rules, attachedTo, fail, ok, resourceById } from './game-state';
import { clampMorale } from './morale';
import { ActiveBond, Bond } from './seed-types';

/** What the DM may set, per bond. Morale is a change at the end of every turn together. */
export const BOND_RANGES = { power: [-3, 3], morale: [-2, 2], losses: [-2, 2] } as const;
export type BondEffect = keyof typeof BOND_RANGES;

/** The DM's bonds for a hero if they have written them, otherwise the archive's. */
export function bondsOf(state: GameState, heroId: string, rules: Rules): Bond[] {
  return state.heroBonds[heroId] ?? rules.bonds[heroId] ?? [];
}

/** Has the DM rewritten this hero's bonds? */
export function isBondsEdited(state: GameState, heroId: string): boolean {
  return heroId in state.heroBonds;
}

export function bondBetween(state: GameState, heroId: string, groupId: string, rules: Rules): Bond | undefined {
  return bondsOf(state, heroId, rules).find((b) => b.groupId === groupId);
}

/** The bonds in force on a group: one for each attached hero who has one with it. */
export function activeBonds(state: GameState, groupId: string, rules: Rules): ActiveBond[] {
  return attachedTo(state, groupId).flatMap((h) => {
    const b = bondBetween(state, h.id, groupId, rules);
    return b ? [{ ...b, heroId: h.id, heroName: h.name }] : [];
  });
}

/** Every bond with a group, attached or not: what the DM sees on the group. */
export function bondsWithGroup(state: GameState, groupId: string, rules: Rules): ActiveBond[] {
  return state.resources
    .filter((r) => r.kind !== 'group')
    .flatMap((h) => {
      const b = bondBetween(state, h.id, groupId, rules);
      return b ? [{ ...b, heroId: h.id, heroName: h.name }] : [];
    });
}

export const isNeutral = (b: Pick<Bond, BondEffect>) => b.power === 0 && b.morale === 0 && b.losses === 0;

// ---------------------------------------------------------------- the DM writes the bonds

function writeBonds(state: GameState, heroId: string, bonds: Bond[]): GameState {
  return { ...state, heroBonds: { ...state.heroBonds, [heroId]: bonds } };
}

/** Adds a bond between a hero and a group, or changes the one they have. */
export function setBond(state: GameState, heroId: string, bond: Bond, rules: Rules): Result {
  const hero = resourceById(state, heroId);
  if (!hero || hero.kind === 'group') return fail(`No hero ${heroId}`);
  const group = resourceById(state, bond.groupId);
  if (!group || group.kind !== 'group') return fail(`No group ${bond.groupId}`);
  for (const [effect, [lo, hi]] of Object.entries(BOND_RANGES) as [BondEffect, readonly [number, number]][]) {
    const v = bond[effect];
    if (!Number.isInteger(v) || v < lo || v > hi) return fail(`${effect[0].toUpperCase() + effect.slice(1)} must be ${lo} to +${hi}`);
  }
  if (isNeutral(bond)) return fail('A bond must change something: Power, morale or losses');
  const reason = bond.reason.trim();
  if (!reason) return fail('Give a reason: the table shows it');

  const next: Bond = { groupId: bond.groupId, power: bond.power, morale: bond.morale, losses: bond.losses, reason };
  const current = bondsOf(state, heroId, rules);
  const at = current.findIndex((b) => b.groupId === bond.groupId);
  return ok(writeBonds(state, heroId, at < 0 ? [...current, next] : current.map((b, i) => (i === at ? next : b))));
}

export function removeBond(state: GameState, heroId: string, groupId: string, rules: Rules): Result {
  const current = bondsOf(state, heroId, rules);
  if (!current.some((b) => b.groupId === groupId)) return fail('They have no bond with that group');
  return ok(writeBonds(state, heroId, current.filter((b) => b.groupId !== groupId)));
}

/** Back to the archive's bonds for this hero. */
export function resetBonds(state: GameState, heroId: string): Result {
  if (!isBondsEdited(state, heroId)) return fail('Their bonds are already the archive’s');
  const { [heroId]: _dropped, ...rest } = state.heroBonds;
  return ok({ ...state, heroBonds: rest });
}

/** A resource leaves the game: no bond of theirs, or with them, stays behind. */
export function forgetBonds(state: GameState, resourceId: string): GameState {
  const heroBonds = Object.fromEntries(
    Object.entries(state.heroBonds)
      .filter(([heroId]) => heroId !== resourceId)
      .map(([heroId, list]) => [heroId, list.filter((b) => b.groupId !== resourceId)]),
  );
  return { ...state, heroBonds };
}

// ---------------------------------------------------------------- the turn's end

export interface BondMorale {
  groupId: string;
  heroId: string;
  delta: number;
}

/** At the end of each turn, every group feels the heroes riding with it. */
export function applyBondMorale(state: GameState, rules: Rules): { state: GameState; changes: BondMorale[] } {
  const changes: BondMorale[] = [];
  const resources = state.resources.map((r) => {
    if (r.kind !== 'group') return r;
    const bonds = activeBonds(state, r.id, rules).filter((b) => b.morale !== 0);
    if (!bonds.length) return r;
    bonds.forEach((b) => changes.push({ groupId: r.id, heroId: b.heroId, delta: b.morale }));
    return { ...r, morale: clampMorale(r.morale + bonds.reduce((acc, b) => acc + b.morale, 0), rules.resolution) };
  });
  return { state: { ...state, resources }, changes };
}
