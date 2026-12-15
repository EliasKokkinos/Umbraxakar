// The Round Table: matters brought to the table, the course the DM settles on, and what comes
// of it in the reckoning. Decided live: nothing is voted on or recorded but the DM's choice.
import { applyEffects } from './effects';
import { DocketEntry, GameState, MatterResult, Result, Rules, UnderwayCourse, eventOf, fail, isOccupied, ok, resourceById } from './game-state';
import { Rng } from './rng';
import { CourseSeed, MatterCondition, MatterSeed, OutcomeSeed, VoiceSeed } from './seed-types';

// ---------------------------------------------------------------- lookups

export function matterById(rules: Rules, id: string): MatterSeed | undefined {
  return rules.council.matters.find((m) => m.id === id);
}

export function voiceById(rules: Rules, id: string | null): VoiceSeed | undefined {
  return id === null ? undefined : rules.council.voices.find((v) => v.id === id);
}

/** Matters at the table this turn: the docket, less what the DM set aside. */
export function atTable(state: GameState): DocketEntry[] {
  return state.council.docket.filter((d) => d.asideTurn !== state.events.turn);
}

/** In play: on the docket, or a course of it still out. */
export function inPlay(state: GameState, matterId: string): boolean {
  return state.council.docket.some((d) => d.matterId === matterId) || state.council.underway.some((u) => u.matterId === matterId);
}

/** The bonus to a course's roll: its voice's and its own. */
export function courseBonus(rules: Rules, course: CourseSeed): number {
  const own = course.outcome.kind === 'roll' ? (course.outcome.bonus ?? 0) : 0;
  return (voiceById(rules, course.voice)?.bonus ?? 0) + own;
}

/** The chance a roll of d20 + bonus meets the DC: a 20 always meets it, a 1 never does. */
export function rollChance(dc: number, bonus: number): number {
  const needed = Math.min(20, Math.max(2, dc - bonus));
  return (21 - needed) / 20;
}

// ---------------------------------------------------------------- what is ready to bring

export interface ReadyMatter {
  matter: MatterSeed;
  /** Why it is ready, for the DM. */
  why: string;
}

function conditionMet(state: GameState, c: MatterCondition): boolean {
  switch (c.kind) {
    case 'treasuryBelow':
      return state.castle.treasury < c.amount;
    case 'treasuryAbove':
      return state.castle.treasury > c.amount;
    case 'portalCorruption':
      return state.events.portals.some((p) => p.status === 'open' && p.corruption >= c.atLeast && (!c.regionId || p.regionId === c.regionId));
    case 'civiliansLost':
      return state.events.civilianDeaths >= c.atLeast;
    case 'settled':
      return state.council.results.some((r) => r.matterId === c.matterId && r.how !== 'lapsed' && (!c.courseId || r.courseId === c.courseId));
  }
}

const CONDITION_WHY: Record<MatterCondition['kind'], string> = {
  treasuryBelow: 'The coffers are low',
  treasuryAbove: 'The coffers are full',
  portalCorruption: 'A portal has festered',
  civiliansLost: 'The dead are many',
  settled: 'An earlier matter was settled',
};

/** Why a matter cannot be brought now; null when it can. Drafts never can. */
export function bringRefusal(state: GameState, matter: MatterSeed): string | null {
  if (matter.draft) return `${matter.title} is a draft awaiting the DM`;
  if (!matter.courses.length) return `${matter.title} has no course to settle on`;
  if (inPlay(state, matter.id)) return `${matter.title} is already before the table`;
  if (!matter.repeatable && state.council.results.some((r) => r.matterId === matter.id)) return `${matter.title} has already been settled`;
  return null;
}

/**
 * The deck as it stands: every matter the DM could bring, with why it is ready now. A matter
 * whose trigger has not come stays out of this list, though the DM may still bring it.
 */
export function readyMatters(state: GameState, rules: Rules): ReadyMatter[] {
  const turn = state.events.turn;
  return rules.council.matters.flatMap((m): ReadyMatter[] => {
    if (bringRefusal(state, m)) return [];
    const queued = state.council.queued.find((q) => q.matterId === m.id && q.readyTurn <= turn);
    if (queued) return [{ matter: m, why: 'Brought by an earlier outcome' }];
    const t = m.trigger;
    if (t.kind === 'manual') return [{ matter: m, why: 'The DM may bring it' }];
    if (t.kind === 'turn' && turn >= t.turn) return [{ matter: m, why: turn === t.turn ? 'Its turn has come' : `Due since turn ${t.turn}` }];
    if (t.kind === 'condition' && conditionMet(state, t.condition)) return [{ matter: m, why: CONDITION_WHY[t.condition.kind] }];
    return [];
  });
}

// ---------------------------------------------------------------- the DM at the table

const withCouncil = (state: GameState, council: Partial<GameState['council']>): GameState => ({ ...state, council: { ...state.council, ...council } });

/** Brings a matter to the table this turn. */
export function bringMatter(state: GameState, matterId: string, rules: Rules): Result {
  const m = matterById(rules, matterId);
  if (!m) return fail(`No matter ${matterId}`);
  const refusal = bringRefusal(state, m);
  if (refusal) return fail(refusal);
  const perTurn = rules.council.settings.perTurn;
  if (atTable(state).length >= perTurn) return fail(`The table takes ${perTurn} matter${perTurn === 1 ? '' : 's'} a turn: set one aside first`);
  const turn = state.events.turn;
  const entry: DocketEntry = { matterId, broughtTurn: turn, deadlineTurn: m.deadline === null ? null : turn + Math.max(1, m.deadline) - 1, asideTurn: null };
  return ok(
    withCouncil(state, {
      docket: [...state.council.docket, entry],
      queued: state.council.queued.filter((q) => q.matterId !== matterId),
    }),
  );
}

/** Takes a matter off the docket without settling it: back to the deck, as if never brought. */
export function withdrawMatter(state: GameState, matterId: string): Result {
  if (!state.council.docket.some((d) => d.matterId === matterId)) return fail('That matter is not on the docket');
  return ok(withCouncil(state, { docket: state.council.docket.filter((d) => d.matterId !== matterId) }));
}

/** Sets a matter aside for this turn (it stays on the docket; its deadline still runs), or takes it up again. */
export function setAside(state: GameState, matterId: string, aside: boolean, rules: Rules): Result {
  const d = state.council.docket.find((x) => x.matterId === matterId);
  if (!d) return fail('That matter is not on the docket');
  const turn = state.events.turn;
  if (!aside && d.asideTurn === turn && atTable(state).length >= rules.council.settings.perTurn) {
    return fail('The table is full this turn: set another matter aside first');
  }
  const docket = state.council.docket.map((x) => (x === d ? { ...x, asideTurn: aside ? turn : null } : x));
  return ok(withCouncil(state, { docket }));
}

function onTable(state: GameState, matterId: string): Result<DocketEntry> {
  const d = state.council.docket.find((x) => x.matterId === matterId);
  if (!d) return fail('That matter is not on the docket');
  if (d.asideTurn === state.events.turn) return fail('That matter is set aside this turn: take it up again first');
  return ok(d);
}

/** Why a resource cannot be tied up by a course; null when it can. */
export function occupyRefusal(state: GameState, id: string): string | null {
  const r = resourceById(state, id);
  if (!r) return `No resource ${id}`;
  if (r.locked) return `${r.name} is not with the Company`;
  if (r.kind !== 'group' && r.fallen) return `${r.name} has fallen`;
  if (r.attachedTo) return `${r.name} rides with a group: detach them first`;
  if (eventOf(state, id)) return `${r.name} is in the field`;
  if (isOccupied(state, id)) return `${r.name} is busy at the castle`;
  return null;
}

/**
 * The DM settles a matter on one of its courses: its gold is paid and its resources tied up now,
 * and it returns in the reckoning `turns` turns on. `occupy` replaces the course's own list,
 * when the DM sends someone else.
 */
export function settleMatter(state: GameState, matterId: string, courseId: string, rules: Rules, occupy?: string[]): Result {
  const entry = onTable(state, matterId);
  if (!entry.ok) return entry;
  const m = matterById(rules, matterId);
  const course = m?.courses.find((c) => c.id === courseId);
  if (!m || !course) return fail(`No course ${courseId} for that matter`);

  const gold = Math.max(0, course.cost.gold ?? 0);
  if (gold > state.castle.treasury) return fail(`${course.title} costs ${gold.toLocaleString('en-GB')} gp; the coffers hold less`);
  const tied = [...new Set(occupy ?? course.cost.occupy ?? [])];
  for (const id of tied) {
    const why = occupyRefusal(state, id);
    if (why) return fail(why);
  }

  const turn = state.events.turn;
  const underway: UnderwayCourse = {
    matterId,
    courseId,
    title: course.title,
    voice: course.voice,
    settledTurn: turn,
    returnTurn: turn + Math.max(0, course.turns),
    occupied: tied,
    bonus: courseBonus(rules, course),
  };
  return ok({
    ...state,
    castle: { ...state.castle, treasury: state.castle.treasury - gold },
    council: { ...state.council, docket: state.council.docket.filter((d) => d.matterId !== matterId), underway: [...state.council.underway, underway] },
  });
}

/** The DM settles on a course of their own: no cost and no effects here (those are the DM's own edits). */
export function settleOwn(state: GameState, matterId: string, own: { title: string; text: string; turns: number }): Result {
  const entry = onTable(state, matterId);
  if (!entry.ok) return entry;
  const title = own.title.trim();
  if (!title) return fail('Name the course');
  const turn = state.events.turn;
  const underway: UnderwayCourse = {
    matterId,
    courseId: null,
    title,
    voice: null,
    settledTurn: turn,
    returnTurn: turn + Math.max(0, Math.round(own.turns)),
    occupied: [],
    bonus: 0,
    ownText: own.text.trim() || title,
  };
  return ok(withCouncil(state, { docket: state.council.docket.filter((d) => d.matterId !== matterId), underway: [...state.council.underway, underway] }));
}

/** Calls a course back before it returns: it is gone, with nothing refunded and nothing gained. */
export function recallCourse(state: GameState, matterId: string): Result {
  if (!state.council.underway.some((u) => u.matterId === matterId)) return fail('No course of that matter is underway');
  return ok(withCouncil(state, { underway: state.council.underway.filter((u) => u.matterId !== matterId) }));
}

// ---------------------------------------------------------------- the reckoning

function land(state: GameState, outcome: OutcomeSeed, rules: Rules, source: string, turn: number, rng: Rng): { state: GameState; applied: string[] } {
  const r = applyEffects(state, outcome.effects, rules, { source, turn, rng });
  // An outcome that cannot be applied must never stop the turn: the DM sees why and edits by hand.
  return r.ok ? { state: r.state.state, applied: r.state.notes } : { state, applied: [`Not applied: ${r.error}`] };
}

/**
 * The matters step of the reckoning, after the event phase and before the castle phase:
 * courses due back return (rolling where they roll), matters past their deadline lapse,
 * and anything set aside comes back to the table.
 */
export function runCouncilPhase(state: GameState, rules: Rules, rng: Rng, turn: number): { state: GameState; results: MatterResult[] } {
  let s = state;
  const results: MatterResult[] = [];

  for (const u of state.council.underway.filter((x) => x.returnTurn <= turn)) {
    const m = matterById(rules, u.matterId);
    const course = m?.courses.find((c) => c.id === u.courseId);
    const base = { matterId: u.matterId, courseId: u.courseId, title: u.title, turn };
    if (u.courseId === null || !course) {
      results.push({ ...base, how: 'own', text: u.ownText ?? u.title, applied: [] });
      continue;
    }
    const o = course.outcome;
    if (o.kind === 'certain') {
      const landed = land(s, o, rules, `${m!.title}: ${u.title}`, turn, rng);
      s = landed.state;
      results.push({ ...base, how: 'certain', text: o.text, applied: landed.applied });
      continue;
    }
    const d20 = rng.d(20);
    const total = d20 + u.bonus;
    const success = d20 === 20 || (d20 !== 1 && total >= o.dc);
    const landed = land(s, success ? o.success : o.failure, rules, `${m!.title}: ${u.title}`, turn, rng);
    s = landed.state;
    results.push({
      ...base,
      how: 'roll',
      roll: { d20, bonus: u.bonus, total, dc: o.dc, success },
      text: (success ? o.success : o.failure).text,
      applied: landed.applied,
    });
  }

  const lapsing = state.council.docket.filter((d) => d.deadlineTurn !== null && d.deadlineTurn <= turn);
  for (const d of lapsing) {
    const m = matterById(rules, d.matterId);
    if (!m) continue;
    const landed = land(s, m.lapse, rules, `${m.title}: lapsed`, turn, rng);
    s = landed.state;
    results.push({ matterId: m.id, courseId: null, title: m.title, turn, how: 'lapsed', text: m.lapse.text, applied: landed.applied });
  }

  const returned = new Set(state.council.underway.filter((x) => x.returnTurn <= turn));
  const lapsed = new Set(lapsing);
  return {
    state: withCouncil(s, {
      underway: s.council.underway.filter((u) => !returned.has(u)),
      docket: s.council.docket.filter((d) => !lapsed.has(d)).map((d) => (d.asideTurn === null ? d : { ...d, asideTurn: null })),
      results: [...s.council.results, ...results],
    }),
    results,
  };
}
