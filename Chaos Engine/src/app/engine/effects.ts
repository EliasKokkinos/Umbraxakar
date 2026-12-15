// The shared vocabulary of outcomes: what a matter's course (and later a retainer or a work) can
// do to the game. Pure; every effect is applied the same way wherever it comes from.
import { facilityKeyName } from './castle';
import { updatePortal, updateResource, updateTemple } from './dm-edits';
import { seedPortals } from './events';
import { GameState, Result, Rules, fail, ok, resourceById } from './game-state';
import { regionAt } from './geometry';
import { addLedgerLine } from './ledger';
import { clampMorale } from './morale';
import { Rng } from './rng';
import { Effect, EffectTarget, LineBoost } from './seed-types';

/** Where an effect comes from, and the turn being reckoned when it lands. */
export interface EffectContext {
  source: string;
  turn: number;
  /** The reckoning's dice, for effects that roll (new portals); without it they roll from the state's own. */
  rng?: Rng;
}

export interface Applied {
  state: GameState;
  /** What each effect did, for the DM's report. */
  notes: string[];
}

function targets(state: GameState, t: EffectTarget): string[] {
  if ('resourceId' in t) return state.resources.some((r) => r.id === t.resourceId) ? [t.resourceId] : [];
  if ('tag' in t) return state.resources.filter((r) => r.tags.includes(t.tag)).map((r) => r.id);
  return state.resources.filter((r) => r.faction === t.faction).map((r) => r.id);
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Applies one effect. An effect that can find nothing to act on does nothing, and says so. */
export function applyEffect(state: GameState, effect: Effect, rules: Rules, ctx: EffectContext): Result<Applied> {
  const done = (s: GameState, note: string): Result<Applied> => ok({ state: s, notes: [note] });
  const via = (r: Result, note: string): Result<Applied> => (r.ok ? done(r.state, note) : r);

  switch (effect.kind) {
    case 'gold': {
      const treasury = Math.max(0, state.castle.treasury + Math.round(effect.amount));
      return done({ ...state, castle: { ...state.castle, treasury } }, `Gold ${signed(Math.round(effect.amount))}`);
    }
    case 'ledgerLine':
      return via(addLedgerLine(state, { ...effect.line }), `On the books: ${effect.line.name}`);
    case 'morale': {
      const ids = new Set(targets(state, effect.target));
      if (!ids.size) return done(state, 'Morale: no one to reach');
      const resources = state.resources.map((r) => (ids.has(r.id) ? { ...r, morale: clampMorale(r.morale + effect.delta, rules.resolution) } : r));
      return done({ ...state, resources }, `Morale ${signed(effect.delta)} for ${ids.size}`);
    }
    case 'unlock': {
      const r = resourceById(state, effect.resourceId);
      if (!r) return done(state, `Unlock: no resource ${effect.resourceId}`);
      return via(updateResource(state, r.id, { locked: false, lockReason: undefined }), `${r.name} joins the Company`);
    }
    case 'lock': {
      const r = resourceById(state, effect.resourceId);
      if (!r) return done(state, `Lock: no resource ${effect.resourceId}`);
      return via(updateResource(state, r.id, { locked: true, lockReason: effect.reason }), `${r.name} leaves play: ${effect.reason}`);
    }
    case 'portals': {
      const hit = state.events.portals.filter((p) => p.status === 'open' && (!effect.regionId || p.regionId === effect.regionId));
      let s = state;
      for (const p of hit) {
        const r = updatePortal(
          s,
          p.id,
          {
            impact: p.impact + (effect.impact ?? 0),
            difficulty: p.difficulty + (effect.difficulty ?? 0),
            ...(effect.close ? { status: 'closed' as const } : {}),
          },
          rules,
        );
        if (!r.ok) return r;
        s = r.state;
      }
      const what = [effect.close && 'closed', effect.impact && `Impact ${signed(effect.impact)}`, effect.difficulty && `Difficulty ${signed(effect.difficulty)}`]
        .filter(Boolean)
        .join(', ');
      return done(s, `${hit.length} portal${hit.length === 1 ? '' : 's'}${effect.regionId ? ` in ${effect.regionId}` : ''}: ${what || 'unchanged'}`);
    }
    case 'openPortals': {
      const own = ctx.rng ? null : new Rng(state.rngState);
      const rng = ctx.rng ?? own!;
      const regions = rules.map.map.regions;
      const where = effect.regionId
        ? { ...rules.map, isLand: (p: { x: number; y: number }) => rules.map.isLand(p) && regionAt(p, regions)?.id === effect.regionId }
        : rules.map;
      const seeded = seedPortals(state.events, effect.count, where, rng, rules.events);
      const next = { ...state, events: seeded.state, ...(own ? { rngState: own.state } : {}) };
      const n = seeded.created.length;
      const region = effect.regionId ? ` in ${regions.find((r) => r.id === effect.regionId)?.name ?? effect.regionId}` : '';
      return done(next, `${n} new portal${n === 1 ? '' : 's'}${region}${seeded.unplaced ? `, ${seeded.unplaced} found no room` : ''}`);
    }
    case 'temple': {
      const t = state.events.temples.find((x) => x.id === effect.templeId);
      if (!t) return done(state, `Temple: no temple ${effect.templeId}`);
      const patch = {
        ...(effect.discover ? { discovered: true } : {}),
        ...(effect.difficulty ? { activationDifficulty: t.activationDifficulty + effect.difficulty } : {}),
      };
      return via(updateTemple(state, t.id, patch, rules), `${t.name}${effect.discover ? ' found' : ''}${effect.difficulty ? `, activation ${signed(effect.difficulty)}` : ''}`);
    }
    case 'civilians': {
      const civilianDeaths = Math.max(0, state.events.civilianDeaths + Math.round(effect.amount));
      return done({ ...state, events: { ...state.events, civilianDeaths } }, `Civilians lost ${signed(Math.round(effect.amount))}`);
    }
    case 'followUp': {
      const matter = rules.council.matters.find((m) => m.id === effect.matterId);
      if (!matter) return done(state, `Follow-up: no matter ${effect.matterId}`);
      const readyTurn = ctx.turn + Math.max(0, effect.inTurns ?? 1);
      const queued = [...state.council.queued.filter((q) => q.matterId !== matter.id), { matterId: matter.id, readyTurn }];
      return done({ ...state, council: { ...state.council, queued } }, `Follow-up: ${matter.title}, from turn ${readyTurn}`);
    }
    case 'facility': {
      const f = rules.castle.facilities.find((x) => x.id === effect.facilityId);
      if (!f) return done(state, `Facility: no facility ${effect.facilityId}`);
      if (effect.turns < 1) return fail('A facility boost lasts at least one turn');
      const boost = { facilityId: f.id, key: effect.key, delta: effect.delta, turnsLeft: effect.turns, source: ctx.source };
      return done(
        { ...state, castle: { ...state.castle, boosts: [...state.castle.boosts, boost] } },
        `${f.name}: ${effect.key} ${signed(effect.delta)} for ${effect.turns} turn${effect.turns === 1 ? '' : 's'}`,
      );
    }
  }
}

/** Applies effects in order; the first that fails stops them all and nothing is changed. */
export function applyEffects(state: GameState, effects: Effect[], rules: Rules, ctx: EffectContext): Result<Applied> {
  let s = state;
  const notes: string[] = [];
  for (const e of effects) {
    const r = applyEffect(s, e, rules, ctx);
    if (!r.ok) return r;
    s = r.state.state;
    notes.push(...r.state.notes);
  }
  return ok({ state: s, notes });
}

// ---------------------------------------------------------------- in plain words, for the DM

const gp = (n: number) => `${Math.abs(n).toLocaleString('en-GB')} gp`;
const minus = (n: number) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);
const turnsWord = (n: number) => `${n} turn${n === 1 ? '' : 's'}`;

/** What an effect will do, named as the DM knows things. */
export function describeEffect(effect: Effect, state: GameState, rules: Rules): string {
  const nameOf = (id: string) => resourceById(state, id)?.name ?? id;
  switch (effect.kind) {
    case 'gold':
      return effect.amount >= 0 ? `${gp(effect.amount)} into the coffers` : `${gp(effect.amount)} out of the coffers`;
    case 'ledgerLine': {
      const l = effect.line;
      const range = l.low !== undefined || l.high !== undefined ? ` (${(l.low ?? l.amount).toLocaleString('en-GB')} to ${(l.high ?? l.amount).toLocaleString('en-GB')})` : '';
      const span = l.turnsLeft === null ? 'for good' : `for ${turnsWord(l.turnsLeft)}`;
      const boost = l.boost ? `; while paid, ${boostText(l.boost, rules)}` : '';
      return `On the books: ${l.name}, ${l.kind === 'income' ? '+' : '−'}${l.amount.toLocaleString('en-GB')} a turn${range}, ${span}${l.private ? ', kept from the table' : ''}${boost}`;
    }
    case 'morale': {
      const t = effect.target;
      const who = 'resourceId' in t ? nameOf(t.resourceId) : 'tag' in t ? `everyone tagged ${t.tag}` : `the ${t.faction}`;
      return `Morale ${minus(effect.delta)} for ${who}`;
    }
    case 'unlock':
      return `${nameOf(effect.resourceId)} joins the Company`;
    case 'lock':
      return `${nameOf(effect.resourceId)} leaves play: ${effect.reason}`;
    case 'portals': {
      const region = effect.regionId ? (rules.map.map.regions.find((r) => r.id === effect.regionId)?.name ?? effect.regionId) : null;
      const changes = [
        effect.close && 'closed',
        effect.impact && `Impact ${minus(effect.impact)}`,
        effect.difficulty && `Difficulty ${minus(effect.difficulty)}`,
      ].filter(Boolean);
      return `Every open portal${region ? ` in ${region}` : ''}: ${changes.join(', ')}`;
    }
    case 'openPortals': {
      const region = effect.regionId ? (rules.map.map.regions.find((r) => r.id === effect.regionId)?.name ?? effect.regionId) : null;
      return `${effect.count} new portal${effect.count === 1 ? '' : 's'} torn open${region ? ` in ${region}` : ''}`;
    }
    case 'temple': {
      const t = state.events.temples.find((x) => x.id === effect.templeId);
      const parts = [effect.discover && 'found', effect.difficulty && `activation ${minus(effect.difficulty)}`].filter(Boolean);
      return `${t?.name ?? effect.templeId}: ${parts.join(', ') || 'unchanged'}`;
    }
    case 'civilians':
      return effect.amount >= 0 ? `${effect.amount.toLocaleString('en-GB')} civilians lost` : `${Math.abs(effect.amount).toLocaleString('en-GB')} fewer counted among the lost`;
    case 'followUp': {
      const m = rules.council.matters.find((x) => x.id === effect.matterId);
      const when = effect.inTurns === 0 ? 'at once' : (effect.inTurns ?? 1) === 1 ? 'next turn' : `in ${turnsWord(effect.inTurns!)}`;
      return `Brings ${m?.title ?? effect.matterId}, ${when}`;
    }
    case 'facility': {
      const f = rules.castle.facilities.find((x) => x.id === effect.facilityId);
      return `${f?.name ?? effect.facilityId}: ${effect.key} ${minus(effect.delta)} for ${turnsWord(effect.turns)}`;
    }
  }
}

/** A line's boost in words: "Healers' Hall: healing slots +1". */
export function boostText(b: LineBoost, rules: Rules): string {
  const f = rules.castle.facilities.find((x) => x.id === b.facilityId);
  return `${f?.name ?? b.facilityId}: ${facilityKeyName(b.key)} ${minus(b.delta)}`;
}
