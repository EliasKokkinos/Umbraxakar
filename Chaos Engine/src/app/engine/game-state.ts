import { BattleResult } from './battle';
import { EventState, EventsState, templeFromSeed } from './event-state';
import { EventPhaseReport, MapContext, initialPortalCount, seedPortals } from './events';
import { canDeploy } from './morale';
import { effectivePower } from './power';
import { HeroState, ResourceState, resourcesFromSeed } from './resource-state';
import { Rng } from './rng';
import type { LedgerSettlement } from './ledger';
import { Bond, BondsSeed, CastleSeed, Commander, CommanderInfluence, EventsConfig, LedgerLine, MapDef, MattersSeed, ResolutionConfig, Seed } from './seed-types';

export const GAME_STATE_VERSION = 10;

/** A hero in the Healers' Hall: occupies a slot and the hero until done. */
export interface Treatment {
  resourceId: string;
  severity: 'serious' | 'grievous';
  turnsLeft: number;
}

export type Project =
  | { kind: 'militia'; turnsLeft: number }
  | { kind: 'forge'; groupId: string; turnsLeft: number }
  | { kind: 'upgrade'; facilityId: string; toLevel: number; turnsLeft: number };

/** A castle number changed for some turns by an outcome: added to the facility's value at its level. */
export interface FacilityBoost {
  facilityId: string;
  key: string;
  delta: number;
  /** Castle phases it still counts for. */
  turnsLeft: number;
  /** What brought it, for the DM. */
  source: string;
}

export interface CastleState {
  treasury: number;
  /** The coffers when this turn began, after the last castle phase: the Treasury chart's latest point. */
  turnStartTreasury: number;
  /** Standing income and costs, settled in every castle phase (engine/ledger.ts). */
  ledger: LedgerLine[];
  showTreasuryOnTable: boolean;
  facilities: Record<string, number>;
  casksServed: number;
  /** Resources training this turn; they skip castle morale recovery. */
  training: string[];
  treatments: Treatment[];
  /** Recruitment ordered this turn: group id → soldiers. */
  recruits: Record<string, number>;
  projects: Project[];
  nextMilitiaSerial: number;
  boosts: FacilityBoost[];
}

export interface TurnLogEntry {
  turn: number;
  commanderId: string | null;
  battles: Record<string, BattleResult>;
  events: EventPhaseReport;
  civilianDeaths: number;
  routed: string[];
  completed: string[];
  /** Morale each group took from the heroes riding with it at the turn's end. */
  bondMorale?: { groupId: string; heroId: string; delta: number }[];
  /** The coffers when the turn began and when it ended (absent in turns logged before v8). */
  treasury?: { start: number; end: number };
  /** How the books were settled in the castle phase. */
  ledger?: LedgerSettlement[];
  /** Matters settled or lapsed in this turn's reckoning. */
  matters?: MatterResult[];
}

// ---------------------------------------------------------------- the Round Table

/** A matter brought to the table, awaiting the table's decision. */
export interface DocketEntry {
  matterId: string;
  broughtTurn: number;
  /** The last turn to decide; past it the matter lapses in that turn's reckoning. Null for none. */
  deadlineTurn: number | null;
  /** The turn the DM set it aside, when it was: it does not count at the table that turn. */
  asideTurn: number | null;
}

/** A course the table settled on, out in the world until it returns. */
export interface UnderwayCourse {
  matterId: string;
  /** Null for a course of the DM's own. */
  courseId: string | null;
  title: string;
  voice: string | null;
  settledTurn: number;
  /** It returns, and is resolved, in this turn's reckoning. */
  returnTurn: number;
  /** Resources tied up until it returns. */
  occupied: string[];
  /** The bonus to its roll, fixed when it was settled (the voice's and the course's). */
  bonus: number;
  /** A course of the DM's own: what the players will hear when it returns. Its effects are the DM's edits. */
  ownText?: string;
}

/** How a matter ended: a course returned, or the matter lapsed. */
export interface MatterResult {
  matterId: string;
  courseId: string | null;
  title: string;
  /** The turn it was resolved in. */
  turn: number;
  how: 'certain' | 'roll' | 'own' | 'lapsed';
  roll?: { d20: number; bonus: number; total: number; dc: number; success: boolean };
  /** For the players' report. */
  text: string;
  /** What the engine did, for the DM. */
  applied: string[];
}

export interface CouncilState {
  docket: DocketEntry[];
  underway: UnderwayCourse[];
  results: MatterResult[];
  /** Matters an outcome has queued, ready to bring from a turn on. */
  queued: { matterId: string; readyTurn: number }[];
}

export const EMPTY_COUNCIL: MattersSeed = { settings: { perTurn: 2, timerMinutes: 10 }, voices: [], matters: [] };

export interface GameState {
  version: number;
  rngState: number;
  commanderId: string | null;
  /** The turn the current commander took command; null before anyone has. */
  commanderTurn: number | null;
  /** The sway applied when the current commander took command, as it stood then. */
  commandSway: CommanderInfluence[] | null;
  /** The DM's own sway for a commander, replacing the archive's (the seed) for that commander. */
  commanderInfluence: Record<string, CommanderInfluence[]>;
  /** Which drawing of the map both screens show; null is the map's own. */
  mapStyle: string | null;
  /** The DM's own bonds for a hero, replacing the archive's (the seed) for that hero. */
  heroBonds: Record<string, Bond[]>;
  resources: ResourceState[];
  events: EventsState;
  castle: CastleState;
  council: CouncilState;
  log: TurnLogEntry[];
}

/** Static rules and map, passed to every engine operation. */
export interface Rules {
  resolution: ResolutionConfig;
  events: EventsConfig;
  castle: CastleSeed;
  commanders: Commander[];
  bonds: BondsSeed;
  /** The Round Table's voices, settings and deck. */
  council: MattersSeed;
  map: MapContext;
}

export function rulesFromSeed(seed: Seed, map: MapContext): Rules {
  return { resolution: seed.resolutionConfig, events: seed.eventsConfig, castle: seed.castle, commanders: seed.commanders, bonds: seed.bonds ?? {}, council: seed.matters ?? EMPTY_COUNCIL, map };
}

export type Result<T = GameState> = { ok: true; state: T } | { ok: false; error: string };
export const ok = <T>(state: T): Result<T> => ({ ok: true, state });
export const fail = <T = GameState>(error: string): Result<T> => ({ ok: false, error });

// ---------------------------------------------------------------- lookups

export function resourceById(state: GameState, id: string): ResourceState | undefined {
  return state.resources.find((r) => r.id === id);
}

export function allEvents(state: GameState): EventState[] {
  return [...state.events.portals, ...state.events.temples];
}

export function eventById(state: GameState, id: string): EventState | undefined {
  return allEvents(state).find((e) => e.id === id);
}

/** Heroes attached to a host card. */
export function attachedTo(state: GameState, hostId: string): HeroState[] {
  return state.resources.filter((r): r is HeroState => r.kind !== 'group' && r.attachedTo === hostId);
}

/** The event a resource (or the card it is attached to) is assigned to, if any. */
export function eventOf(state: GameState, resourceId: string): EventState | undefined {
  const r = resourceById(state, resourceId);
  const hostId = r?.attachedTo ?? resourceId;
  return allEvents(state).find((e) => e.assigned.includes(hostId));
}

export function isAtCastle(state: GameState, resourceId: string): boolean {
  return !eventOf(state, resourceId);
}

export function isOccupied(state: GameState, resourceId: string): boolean {
  return (
    state.castle.training.includes(resourceId) ||
    state.castle.treatments.some((t) => t.resourceId === resourceId) ||
    state.council.underway.some((u) => u.occupied.includes(resourceId))
  );
}

/** Groups that could be sent to an event right now (used for the opening portal count). */
export function deployableHosts(state: GameState, rules: Rules): ResourceState[] {
  return state.resources.filter((r) => {
    if (r.kind !== 'group') return false;
    const power = effectivePower(r, { cfg: rules.resolution, attached: attachedTo(state, r.id) }).total;
    return canDeploy(r, 1, power, rules.resolution).ok && !isOccupied(state, r.id);
  });
}

// ---------------------------------------------------------------- new game

function castleFromSeed(c: CastleSeed): CastleState {
  return {
    treasury: c.treasury,
    turnStartTreasury: c.treasury,
    ledger: (c.ledger ?? []).map((l) => ({ ...l })),
    showTreasuryOnTable: c.showTreasuryOnTable,
    facilities: Object.fromEntries(c.facilities.map((f) => [f.id, f.level])),
    casksServed: 0,
    training: [],
    treatments: [],
    recruits: {},
    projects: [],
    nextMilitiaSerial: 1,
    boosts: [],
  };
}

/** A fresh session: seed data plus the initial portals (deployable resources + 1d6). */
export function newGame(seed: Seed, rules: Rules, rngSeed: number): GameState {
  const rng = new Rng(rngSeed);
  const events: EventsState = {
    turn: 1,
    portals: [],
    temples: seed.temples.map(templeFromSeed),
    civilianDeaths: 0,
    nextPortalSerial: 1,
    auraRadius: null,
  };
  const state: GameState = {
    version: GAME_STATE_VERSION,
    rngState: rng.state,
    commanderId: null,
    commanderTurn: null,
    commandSway: null,
    commanderInfluence: {},
    mapStyle: null,
    heroBonds: {},
    resources: resourcesFromSeed(seed.resources),
    events,
    castle: castleFromSeed(seed.castle),
    council: { docket: [], underway: [], results: [], queued: [] },
    log: [],
  };
  const count = initialPortalCount(deployableHosts(state, rules).length, rng, rules.events);
  const seeded = seedPortals(events, count, rules.map, rng, rules.events);
  return { ...state, events: seeded.state, rngState: rng.state };
}

/** The map as the screens draw it: the DM's chosen style, or the map's own drawing. */
export function shownMap(state: Pick<GameState, 'mapStyle'>, map: MapDef): MapDef {
  const style = map.styles?.find((st) => st.id === state.mapStyle);
  return style ? { ...map, asset: style.asset } : map;
}
