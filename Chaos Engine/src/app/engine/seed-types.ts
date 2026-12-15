// Shapes of the JSON files in /data. Framework-free: nothing in engine/ may import Angular.

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** How a commander's story sways one resource's morale when they take command. */
export interface CommanderInfluence {
  resourceId: string;
  morale: number;
  /** Player-facing: the table shows it. */
  reason: string;
}

export interface Commander {
  id: string;
  name: string;
  player: string;
  raceClass: string;
  level: number;
  divineRole: string;
  influence?: CommanderInfluence[];
}

export interface Trait {
  id: string;
  refuseIfDifficultyAtLeastPowerPlus?: number;
}

interface ResourceBase {
  id: string;
  name: string;
  faction: string;
  power: number;
  morale: number;
  tags: string[];
  canCleanse: boolean;
  locked: boolean;
  lockReason?: string;
  traits?: Trait[];
  notes: string;
  /** Optional portrait shipped with the campaign, relative to public/ (e.g. "portraits/karsa.jpg"). */
  image?: string;
}

export interface HeroSeed extends ResourceBase {
  injuryResistance: number;
}

export type AvatarSeed = HeroSeed;

export interface GroupSeed extends ResourceBase {
  number: number;
  maxNumber: number;
  replenishable: boolean;
  recruitRate?: number;
  decimationResistance: number;
  injured: number;
  numberEstimated?: boolean;
}

export interface ResourcesSeed {
  heroes: HeroSeed[];
  avatars: AvatarSeed[];
  groups: GroupSeed[];
}

export interface TempleSeed {
  id: string;
  name: string;
  origin: 'story' | 'ally' | 'undiscovered';
  active: boolean;
  discovered: boolean;
  activationDifficulty: number;
  position: Point;
  placeholder: boolean;
  notes: string;
}

export interface LandDetection {
  mode: 'color' | 'mask';
  seaColor?: string;
  tolerance?: number;
  sampleRadiusPx?: number;
  minLandRatio?: number;
  maskAsset?: string;
}

export interface Region extends Rect {
  name: string;
}

/** Another drawing of the same map: same framing, so every position still holds. */
export interface MapStyle {
  id: string;
  name: string;
  asset: string;
}

export interface MapDef {
  id: string;
  name: string;
  source: string;
  /** The drawing land detection reads, and the one shown unless the DM picks a style. */
  asset: string;
  /** Other drawings the DM may show instead. */
  styles?: MapStyle[];
  width: number;
  height: number;
  landDetection: LandDetection;
  noSpawnZones: Rect[];
  regions: Region[];
}

export interface MapSeed {
  activeMapId: string;
  maps: MapDef[];
}

export interface EventsConfig {
  portal: {
    startingCorruption: number;
    maxCorruption: number;
    corruptionPerRound: number;
    wonBattleHaltsCorruption: boolean;
    deepCorruptionThreshold: number;
    legendaryAtCorruption: number;
    difficultySeedRange: [number, number];
    maxDifficulty: number;
    maxDifficultyLegendary: number;
    impactSeedRange: [number, number];
    maxImpact: number;
    civiliansPerImpact: number;
    casualtyVariance: [number, number];
    lostBattleCasualtyFactor: number;
    initialSeed: string;
    newPortalsPerRound: string;
    minSpacing: number;
  };
  temple: {
    total: number;
    auraRadius: number;
    corruptionCapInAura: number;
    tisteAndiiPowerBonus: number;
    bonusTag: string;
  };
  turn: { daysPerTurn: number };
  portalNames: { descriptors: string[]; nouns: string[] };
}

export interface SeverityBand {
  max: number;
  result: string;
  killed?: number;
  injured?: number;
}

export interface HarmCurve {
  base: number;
  perThreat: number;
  clamp: [number, number];
}

export interface ResolutionConfig {
  roll: { die: number; baseTarget: number; targetClamp: [number, number]; natural1: string; natural20: string };
  power: {
    minimum: number;
    supportBonusPerExtraCard: number;
    supportBonusMax: number;
    /** Each attached hero adds their effective Power divided by this, rounded up. */
    attachedHeroShare: number;
    attachedHeroBonusMax: number;
    moraleModifier: Record<string, number | null>;
    injuryPenalty: Record<'minor' | 'serious' | 'grievous', number>;
    injuryPenaltyMax: number;
    groupStrengthPenalty: { below: number; modifier: number }[];
  };
  harm: {
    won: HarmCurve;
    lost: HarmCurve;
    legendaryBonus: number;
    routBonus: number;
    heroicVictoryNoHarm: boolean;
    severityDie: number;
    heroSeverity: SeverityBand[];
    groupSeverity: SeverityBand[];
    groupMinimumLoss: number;
    heroDeath: 'dm-decides';
  };
  morale: {
    min: number;
    max: number;
    perTurnAtEvent: number;
    extraOnLoss: number;
    heroicVictoryNoLoss: boolean;
    refuseAt: number;
    routOnRefuseWhileAttached: boolean;
  };
}

export interface FacilitySeed {
  id: string;
  name: string;
  level: number;
  keeper?: string;
  levels: Record<string, Record<string, number | boolean>>;
}

export interface MilitiaTemplate {
  name: string;
  faction: string;
  power: number;
  morale: number;
  number: number;
  maxNumber: number;
  replenishable: boolean;
  decimationResistance: number;
  tags: string[];
}

export interface CastleActionsConfig {
  /** A contract in the ledger: paid each castle phase, and its morale comes only in a turn it was paid. */
  entertainers: { costPerTurn: number; durationTurns: number; moraleBonus: number };
  train: { cost: number; durationTurns: number; moraleCost: number; minMorale: number };
  heal: { costs: { serious: number; grievous: number }; grievousTurnsInSlot: number; grievousHealsTo: 'serious' };
  recruit: { costPerSoldier: number; defaultRecruitRate: number };
  militia: { cost: number; turns: number; template: MilitiaTemplate };
  forgeArms: { cost: number; powerBonus: number; oncePerGroup: boolean };
  wine: { cost: number; moraleBonus: number; liftsRefusal: boolean };
}

/** Which way a ledger line moves gold: income comes in, everything else goes out. */
export type LedgerKind = 'income' | 'wage' | 'upkeep' | 'contract';

export const LEDGER_KINDS: readonly LedgerKind[] = ['income', 'wage', 'upkeep', 'contract'];

/** A standing line in the Company's books, settled in every castle phase. */
export interface LedgerLine {
  id: string;
  kind: LedgerKind;
  name: string;
  /** Gold a turn, never negative; the kind says which way it goes. */
  amount: number;
  /** For a line that varies (wine sold, rents): the least and most it may come to in a turn. Projection only. */
  low?: number;
  high?: number;
  /** Castle phases left, counting the next; null runs until the DM removes it. */
  turnsLeft: number | null;
  /** DM-only: never shown on the table. */
  note?: string;
  /** Kept from the table: the TV folds it into "Other income" or "Other costs", so the totals still hold. */
  private?: boolean;
  /** What a retainer or a work does while its line is paid: a castle number raised (or lowered). Stops in a turn it goes unpaid. */
  boost?: LineBoost;
}

export interface LineBoost {
  facilityId: string;
  key: string;
  delta: number;
}

export interface CastleSeed {
  name: string;
  position: Point & { placeholder?: boolean };
  treasury: number;
  treasuryEstimated: boolean;
  /** Standing income and costs at the start of a new game. */
  ledger: LedgerLine[];
  showTreasuryOnTable: boolean;
  upgrade: { turnsToBuild: number; costs: Record<string, number>; operatesAtOldLevelWhileBuilding: boolean };
  facilities: FacilitySeed[];
  actions: CastleActionsConfig;
  rest: { minorTurns: number; seriousTurns: number; grievousHealsByRest: boolean };
  healerHeroSlotBonus: number;
}

/**
 * How one hero changes one group while attached to it: Power in battle, morale at the end of
 * every turn together, and losses (added to the group's threat, so + means more dead).
 */
export interface Bond {
  groupId: string;
  power: number;
  morale: number;
  losses: number;
  /** Player-facing: the table shows it. */
  reason: string;
}

/** A bond in force: the hero is riding with the group. */
export interface ActiveBond extends Bond {
  heroId: string;
  heroName: string;
}

/** Bonds by hero id. */
export type BondsSeed = Record<string, Bond[]>;

/** Everything loaded from /data, bundled. */
// ---------------------------------------------------------------- the Round Table (matters.json)

/** Who a morale effect reaches: one resource, everyone with a tag, or a whole faction. */
export type EffectTarget = { resourceId: string } | { tag: string } | { faction: string };

/**
 * What an outcome can do: a small, closed vocabulary, applied by engine/effects.ts. Anything
 * outside it is the DM's own edit.
 */
export type Effect =
  /** Gold in (+) or out (−). The coffers never go below 0. */
  | { kind: 'gold'; amount: number }
  /** A standing line on the books, for some turns or for good (turnsLeft null). */
  | { kind: 'ledgerLine'; line: { kind: LedgerKind; name: string; amount: number; turnsLeft: number | null; low?: number; high?: number; note?: string; private?: boolean; boost?: LineBoost } }
  | { kind: 'morale'; target: EffectTarget; delta: number }
  /** A resource joins the Company, or leaves play (with the reason the DM screen gives). */
  | { kind: 'unlock'; resourceId: string }
  | { kind: 'lock'; resourceId: string; reason: string }
  /** Every open portal in a region (or anywhere, with no region): Impact, Difficulty, or closed. */
  | { kind: 'portals'; regionId?: string; impact?: number; difficulty?: number; close?: boolean }
  /** New portals torn open at random, in a region or anywhere on land. */
  | { kind: 'openPortals'; count: number; regionId?: string }
  /** A temple: found (shown on the table), and its activation made easier or harder. */
  | { kind: 'temple'; templeId: string; discover?: boolean; difficulty?: number }
  /** Civilians lost (+), added to the count. */
  | { kind: 'civilians'; amount: number }
  /** Another matter becomes ready to bring, this many turns on (1 by default). */
  | { kind: 'followUp'; matterId: string; inTurns?: number }
  /** A castle number changed for some turns: e.g. +1 healSlots at the Healers' Hall for 3 turns. */
  | { kind: 'facility'; facilityId: string; key: string; delta: number; turns: number };

export type EffectKind = Effect['kind'];

/** What happens, for the players' report (text) and for the engine (effects). */
export interface OutcomeSeed {
  text: string;
  effects: Effect[];
}

/** What a course really does (DM only): certain, or a roll of d20 + the voice's bonus + the course's against a DC. */
export type CourseOutcome =
  | ({ kind: 'certain' } & OutcomeSeed)
  | { kind: 'roll'; dc: number; bonus?: number; success: OutcomeSeed; failure: OutcomeSeed };

export interface CourseSeed {
  id: string;
  /** The voice that argues for it; null for a course with no voice. */
  voice: string | null;
  title: string;
  /** The voice's case, as the table hears it. */
  pitch: string;
  cost: {
    gold?: number;
    /** Resources tied up until the course returns: occupied like training, they cannot take the field. */
    occupy?: string[];
  };
  /** Turns until it returns: 0 settles in this turn's reckoning. */
  turns: number;
  /** What the players expect of it (shown on the table). */
  expect: string;
  outcome: CourseOutcome;
}

/** When a matter is ready to bring. Nothing reaches the table on its own: the DM brings it. */
export type MatterTrigger =
  | { kind: 'manual' }
  | { kind: 'turn'; turn: number }
  | { kind: 'condition'; condition: MatterCondition }
  /** Only when another matter's outcome queues it. */
  | { kind: 'followUp' };

export type MatterCondition =
  | { kind: 'treasuryBelow'; amount: number }
  | { kind: 'treasuryAbove'; amount: number }
  /** An open portal at this corruption or more, in the region if one is named. */
  | { kind: 'portalCorruption'; atLeast: number; regionId?: string }
  | { kind: 'civiliansLost'; atLeast: number }
  /** Another matter was settled (on a particular course, if one is named). */
  | { kind: 'settled'; matterId: string; courseId?: string };

export interface MatterSeed {
  id: string;
  title: string;
  /** Who brings it to the table, e.g. "Ancora". */
  from: string;
  text: string;
  trigger: MatterTrigger;
  /** Turns the table has to decide, counting the turn it is brought; null for no deadline. */
  deadline: number | null;
  /** What happens if it lapses (DM only). */
  lapse: OutcomeSeed;
  courses: CourseSeed[];
  dmNotes?: string;
  /** May be brought again once settled or lapsed. */
  repeatable?: boolean;
  /** Proposed from the archive and not yet approved by the DM: never ready to bring. */
  draft?: boolean;
}

/** A seat at the Round Table. */
export interface VoiceSeed {
  id: string;
  name: string;
  /** Who speaks it, e.g. "Tehol Beddict"; for the commander's voice, how the table names them. */
  speaker: string;
  /** Spoken by whoever holds command this turn. */
  commander?: boolean;
  /** Added to every roll of a course this voice argues. */
  bonus: number;
}

export interface MattersSeed {
  settings: {
    /** Matters at the table in one turn (set-aside matters do not count). */
    perTurn: number;
    /** A soft timer for the phase, in minutes; null for none. */
    timerMinutes: number | null;
  };
  voices: VoiceSeed[];
  matters: MatterSeed[];
}

export interface Seed {
  commanders: Commander[];
  bonds: BondsSeed;
  resources: ResourcesSeed;
  temples: TempleSeed[];
  map: MapSeed;
  eventsConfig: EventsConfig;
  resolutionConfig: ResolutionConfig;
  castle: CastleSeed;
  matters: MattersSeed;
}

/** File name in /data for each Seed key. */
export const SEED_FILES: Record<keyof Seed, string> = {
  commanders: 'commanders.json',
  bonds: 'bonds.json',
  resources: 'resources.json',
  temples: 'temples.json',
  map: 'map.json',
  eventsConfig: 'events-config.json',
  resolutionConfig: 'resolution-config.json',
  castle: 'castle.json',
  matters: 'matters.json',
};
