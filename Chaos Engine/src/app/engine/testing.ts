// Test helpers for engine specs. Not imported by production code.
import resources from '../../../data/resources.json';
import resolutionConfig from '../../../data/resolution-config.json';
import { GroupState, HeroState, resourcesFromSeed } from './resource-state';
import { Rng } from './rng';
import { ResolutionConfig, ResourcesSeed } from './seed-types';

export const CFG = resolutionConfig as unknown as ResolutionConfig;

const all = () => resourcesFromSeed(resources as unknown as ResourcesSeed);

export function hero(id: string, overrides: Partial<HeroState> = {}): HeroState {
  const r = all().find((x) => x.id === id);
  if (!r || r.kind === 'group') throw new Error(`No hero ${id}`);
  return { ...r, ...overrides };
}

export function group(id: string, overrides: Partial<GroupState> = {}): GroupState {
  const r = all().find((x) => x.id === id);
  if (!r || r.kind !== 'group') throw new Error(`No group ${id}`);
  return { ...r, ...overrides };
}

/** Rng that returns scripted floats in order, then throws if exhausted. */
export class ScriptedRng extends Rng {
  private readonly queue: number[];

  constructor(values: number[]) {
    super(0);
    this.queue = [...values];
  }

  override next(): number {
    const v = this.queue.shift();
    if (v === undefined) throw new Error('ScriptedRng exhausted');
    return v;
  }
}

/** Float that makes `rng.d(sides)` return exactly `face`. */
export const face = (value: number, sides: number) => (value - 1) / sides + 1e-6;

// ---------------------------------------------------------------- events fixtures
import eventsConfig from '../../../data/events-config.json';
import mapSeed from '../../../data/map.json';
import templesSeed from '../../../data/temples.json';
import { EventsState, PortalState, templeFromSeed } from './event-state';
import { inRect } from './geometry';
import { MapContext } from './events';
import { EventsConfig, MapDef, MapSeed, TempleSeed } from './seed-types';

export const EVENTS_CFG = eventsConfig as unknown as EventsConfig;
export const MAP: MapDef = (mapSeed as unknown as MapSeed).maps[0];

/** Stand-in for pixel land detection: every named region counts as land. */
export const REGION_LAND: MapContext = { map: MAP, isLand: (p) => MAP.regions.some((r) => inRect(p, r)) };

export function eventsState(overrides: Partial<EventsState> = {}): EventsState {
  return {
    turn: 1,
    portals: [],
    temples: (templesSeed as unknown as TempleSeed[]).map(templeFromSeed),
    civilianDeaths: 0,
    nextPortalSerial: 1,
    auraRadius: null,
    ...overrides,
  };
}

export function portal(overrides: Partial<PortalState> = {}): PortalState {
  return {
    id: 'portal-x',
    type: 'chaos-portal',
    name: 'The Test Rift of Nowhere',
    // Open sea south of Jacuruku: far from every temple.
    position: { x: 0.45, y: 0.8 },
    regionId: null,
    hidden: false,
    assigned: [],
    dmNotes: '',
    createdTurn: 1,
    lastOutcome: null,
    corruption: 1,
    difficulty: 5,
    impact: 5,
    legendary: false,
    status: 'open',
    ...overrides,
  };
}

// ---------------------------------------------------------------- full-game fixtures
import castleSeed from '../../../data/castle.json';
import commandersSeed from '../../../data/commanders.json';
import bondsSeed from '../../../data/bonds.json';
import mattersSeed from '../../../data/matters.json';
import { Rules, rulesFromSeed } from './game-state';
import { MatterSeed, MattersSeed, Seed } from './seed-types';

export const SEED = {
  commanders: commandersSeed,
  bonds: bondsSeed,
  resources,
  temples: templesSeed,
  map: mapSeed,
  eventsConfig,
  resolutionConfig,
  castle: castleSeed,
  matters: mattersSeed,
} as unknown as Seed;

export const RULES: Rules = rulesFromSeed(SEED, REGION_LAND);

// ---------------------------------------------------------------- Round Table fixtures

/** A test deck: never shipped, never canon. */
export const TEST_MATTERS: MatterSeed[] = [
  {
    id: 'envoy',
    title: 'An envoy at the gate',
    from: 'Ancora',
    text: 'An envoy asks for help.',
    trigger: { kind: 'manual' },
    deadline: 2,
    lapse: { text: 'The envoy leaves unanswered.', effects: [{ kind: 'morale', target: { tag: 'human' }, delta: -1 }] },
    courses: [
      {
        id: 'pay',
        voice: 'coin',
        title: 'Pay them off',
        pitch: 'Gold settles it.',
        cost: { gold: 5000 },
        turns: 0,
        expect: 'Settled at once',
        outcome: { kind: 'certain', text: 'The envoy leaves content.', effects: [{ kind: 'gold', amount: 1000 }] },
      },
      {
        id: 'scout',
        voice: 'whispers',
        title: 'Follow them home',
        pitch: 'Learn who sent them.',
        cost: { occupy: ['korlat'] },
        turns: 2,
        expect: 'Back in two turns',
        outcome: {
          kind: 'roll',
          dc: 12,
          bonus: 1,
          success: { text: 'We learn the truth.', effects: [{ kind: 'followUp', matterId: 'truth' }] },
          failure: { text: 'The trail goes cold.', effects: [{ kind: 'civilians', amount: 10 }] },
        },
      },
    ],
    dmNotes: 'SECRET-MATTER-NOTE',
  },
  {
    id: 'truth',
    title: 'The truth of the envoy',
    from: 'Ancora',
    text: 'What the trail revealed.',
    trigger: { kind: 'followUp' },
    deadline: null,
    lapse: { text: 'Nothing comes of it.', effects: [] },
    courses: [
      { id: 'act', voice: 'steel', title: 'Act on it', pitch: 'Strike now.', cost: {}, turns: 1, expect: 'Next turn', outcome: { kind: 'certain', text: 'Done.', effects: [] } },
    ],
  },
  {
    id: 'debt',
    title: 'The coffers run low',
    from: 'Tehol Beddict',
    text: 'We need money.',
    trigger: { kind: 'condition', condition: { kind: 'treasuryBelow', amount: 50000 } },
    deadline: 1,
    lapse: { text: 'Creditors grumble.', effects: [] },
    courses: [
      { id: 'borrow', voice: 'coin', title: 'Borrow', pitch: 'Borrow from the Moranth.', cost: {}, turns: 0, expect: 'Gold now, a debt after', outcome: { kind: 'certain', text: 'Gold, and a debt.', effects: [{ kind: 'gold', amount: 20000 }, { kind: 'ledgerLine', line: { kind: 'contract', name: 'Moranth loan', amount: 2500, turnsLeft: 10 } }] } },
    ],
  },
  {
    id: 'festival',
    title: 'The festival of the third turn',
    from: 'Tom',
    text: 'A festival.',
    trigger: { kind: 'turn', turn: 3 },
    deadline: null,
    lapse: { text: 'No festival.', effects: [] },
    courses: [
      { id: 'hold', voice: null, title: 'Hold it', pitch: 'Let them drink.', cost: { gold: 2000 }, turns: 0, expect: 'Morale', outcome: { kind: 'certain', text: 'A fine night.', effects: [{ kind: 'facility', facilityId: 'great-hall', key: 'moraleRecovery', delta: 1, turns: 2 }] } },
    ],
  },
  {
    id: 'drafted',
    title: 'A drafted matter',
    from: 'Johanna',
    text: 'Not yet approved.',
    trigger: { kind: 'manual' },
    deadline: null,
    lapse: { text: '', effects: [] },
    courses: [],
    draft: true,
  },
];

export const TEST_COUNCIL: MattersSeed = { ...(mattersSeed as unknown as MattersSeed), matters: TEST_MATTERS };
export const COUNCIL_RULES: Rules = { ...RULES, council: TEST_COUNCIL };
