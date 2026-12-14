import commanders from '../../../data/commanders.json';
import resources from '../../../data/resources.json';
import temples from '../../../data/temples.json';
import map from '../../../data/map.json';
import eventsConfig from '../../../data/events-config.json';
import resolutionConfig from '../../../data/resolution-config.json';
import castle from '../../../data/castle.json';
import matters from '../../../data/matters.json';
import { TEST_MATTERS } from './testing';
import { MattersSeed, Seed } from './seed-types';
import { validateMatters, validateSeed } from './seed-validation';

const realSeed = {
  commanders,
  resources,
  temples,
  map,
  eventsConfig,
  resolutionConfig,
  castle,
  matters,
} as unknown as Seed;

describe('the Round Table deck', () => {
  const ctx = {
    resourceIds: new Set([...resources.heroes, ...resources.avatars, ...resources.groups].map((r) => r.id)),
    templeIds: new Set(temples.map((t) => t.id)),
    regionIds: new Set(map.maps.flatMap((m) => m.regions.map((r) => r.id))),
    castle: castle as unknown as Seed['castle'],
  };
  const deck = (changes: Partial<MattersSeed> = {}) => ({ ...(matters as unknown as MattersSeed), matters: TEST_MATTERS, ...changes });

  it('passes with the shipped voices and the test deck', () => {
    expect(validateMatters(deck(), ctx)).toEqual([]);
  });

  it('catches what a matter names that does not exist, and outcomes that change nothing', () => {
    const [envoy, ...rest] = TEST_MATTERS;
    const broken = {
      ...envoy,
      courses: [
        { ...envoy.courses[0], voice: 'mystery', cost: { occupy: ['nobody'] } },
        {
          ...envoy.courses[1],
          outcome: {
            kind: 'roll' as const,
            dc: 40,
            success: { text: '', effects: [{ kind: 'followUp' as const, matterId: 'nowhere' }, { kind: 'facility' as const, facilityId: 'forge', key: 'casks', delta: 1, turns: 1 }] },
            failure: { text: '', effects: [{ kind: 'portals' as const }] },
          },
        },
      ],
    };
    expect(validateMatters(deck({ matters: [broken, ...rest] }), ctx)).toEqual([
      'Matter envoy/pay: unknown voice mystery',
      'Matter envoy/pay: occupies unknown resource nobody',
      'Matter envoy/scout: DC out of 2..30',
      'Matter envoy/scout success: followUp names unknown matter nowhere',
      'Matter envoy/scout success: facility: forge has no number casks',
      'Matter envoy/scout failure: portals changes nothing',
    ]);
  });
});

describe('seed data in /data', () => {
  it('passes validation', () => {
    expect(validateSeed(realSeed)).toEqual([]);
  });

  it('has the six level-17 commanders and no DM-run characters', () => {
    expect(realSeed.commanders.map((c) => c.id)).toEqual([
      'morgran',
      'imogen',
      'darwin',
      'neldor-andarist',
      'onos-toolan',
      'col',
    ]);
    expect(realSeed.commanders.every((c) => c.level === 17)).toBe(true);
  });

  it('starts with five active temples', () => {
    expect(realSeed.temples.filter((t) => t.active)).toHaveLength(5);
  });
});

describe('validateSeed', () => {
  const clone = (): Seed => structuredClone(realSeed);

  it('reports duplicate ids', () => {
    const seed = clone();
    seed.resources.heroes[1].id = seed.resources.heroes[0].id;
    expect(validateSeed(seed)).toContain(`Duplicate id: ${seed.resources.heroes[0].id}`);
  });

  it('reports out-of-range power and morale', () => {
    const seed = clone();
    seed.resources.groups[0].power = 11;
    seed.resources.groups[0].morale = 0;
    const errors = validateSeed(seed);
    expect(errors.some((e) => e.includes('power 11'))).toBe(true);
    expect(errors.some((e) => e.includes('morale 0'))).toBe(true);
  });

  it('reports locked resources with no reason', () => {
    const seed = clone();
    const locked = seed.resources.heroes.find((h) => h.locked)!;
    delete locked.lockReason;
    expect(validateSeed(seed)).toContain(`${locked.id}: locked without lockReason`);
  });

  it('reports ledger lines that make no sense', () => {
    const seed = clone();
    seed.castle.ledger = [
      { id: 'wine', kind: 'income', name: 'Wine', amount: 100, low: 200, turnsLeft: null },
      { id: 'wine', kind: 'wage', name: 'Smiths', amount: -5, turnsLeft: 0 },
    ];
    const errors = validateSeed(seed);
    expect(errors).toContain('Ledger line wine: low outside 0..amount');
    expect(errors).toContain('Duplicate ledger line wine');
    expect(errors).toContain('Ledger line wine: amount negative');
    expect(errors).toContain('Ledger line wine: turnsLeft below 1');
  });

  it('reports positions off the map', () => {
    const seed = clone();
    seed.temples[0].position = { x: 1.2, y: 0.5 };
    expect(validateSeed(seed)).toContain(`${seed.temples[0].id}: position off map`);
  });
});
