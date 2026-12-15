import { CastleSeed, Effect, FacilitySeed, GroupSeed, HeroSeed, LEDGER_KINDS, LineBoost, MattersSeed, OutcomeSeed, Point, Seed } from './seed-types';

/** Returns human-readable problems with the seed data; empty when valid. */
export function validateSeed(seed: Seed): string[] {
  const errors: string[] = [];
  const check = (ok: boolean, msg: string) => {
    if (!ok) errors.push(msg);
  };
  const inRange = (v: number, min: number, max: number) => Number.isFinite(v) && v >= min && v <= max;
  const onMap = (p: Point) => inRange(p.x, 0, 1) && inRange(p.y, 0, 1);

  const { heroes, avatars, groups } = seed.resources;
  const allResources = [...heroes, ...avatars, ...groups];

  // Unique ids across every entity kind, since they share one state namespace.
  const ids = [
    ...seed.commanders.map((c) => c.id),
    ...allResources.map((r) => r.id),
    ...seed.temples.map((t) => t.id),
  ];
  const seen = new Set<string>();
  for (const id of ids) {
    check(!seen.has(id), `Duplicate id: ${id}`);
    seen.add(id);
  }

  const resourceIds = new Set(allResources.map((r) => r.id));
  for (const c of seed.commanders) {
    check(inRange(c.level, 1, 20), `Commander ${c.id}: level ${c.level} out of 1-20`);
    for (const i of c.influence ?? []) {
      check(resourceIds.has(i.resourceId), `Commander ${c.id}: influence on unknown resource ${i.resourceId}`);
      check(inRange(i.morale, -2, 2) && i.morale !== 0, `Commander ${c.id}: influence on ${i.resourceId} must be -2..2 and not 0`);
      check(!!i.reason?.trim(), `Commander ${c.id}: influence on ${i.resourceId} needs a reason`);
    }
  }

  const checkCommon = (r: HeroSeed | GroupSeed) => {
    check(inRange(r.power, 1, 10), `${r.id}: power ${r.power} out of 1-10`);
    check(inRange(r.morale, 1, 5), `${r.id}: morale ${r.morale} out of 1-5`);
    check(!r.locked || !!r.lockReason, `${r.id}: locked without lockReason`);
  };
  for (const h of [...heroes, ...avatars]) {
    checkCommon(h);
    check(inRange(h.injuryResistance, 1, 5), `${h.id}: injuryResistance out of 1-5`);
  }
  for (const g of groups) {
    checkCommon(g);
    check(inRange(g.decimationResistance, 1, 5), `${g.id}: decimationResistance out of 1-5`);
    check(g.number >= 0 && g.number <= g.maxNumber, `${g.id}: number ${g.number} not within 0-${g.maxNumber}`);
    check(g.injured >= 0 && g.injured <= g.number, `${g.id}: injured exceeds number`);
  }

  const cfg = seed.eventsConfig;
  check(seed.temples.length === cfg.temple.total, `Expected ${cfg.temple.total} temples, found ${seed.temples.length}`);
  for (const t of seed.temples) {
    check(onMap(t.position), `${t.id}: position off map`);
    check(inRange(t.activationDifficulty, 1, cfg.portal.maxDifficulty), `${t.id}: activationDifficulty out of range`);
    check(!t.active || t.discovered, `${t.id}: active but undiscovered`);
  }

  const activeMap = seed.map.maps.find((m) => m.id === seed.map.activeMapId);
  check(!!activeMap, `activeMapId ${seed.map.activeMapId} has no map`);
  for (const m of seed.map.maps) {
    for (const r of [...m.regions, ...m.noSpawnZones]) {
      check(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1.0001 && r.y + r.h <= 1.0001, `${m.id}/${r.id}: rect leaves the map`);
    }
    const styleIds = (m.styles ?? []).map((st) => st.id);
    check(new Set(styleIds).size === styleIds.length, `${m.id}: map style ids repeat`);
    for (const st of m.styles ?? []) check(!!st.asset && !!st.name, `${m.id}/${st.id}: a map style needs a name and an image`);
  }

  const heroIds = new Set([...heroes, ...avatars].map((r) => r.id));
  const groupIds = new Set(groups.map((g) => g.id));
  for (const [heroId, list] of Object.entries(seed.bonds ?? {})) {
    check(heroIds.has(heroId), `Bonds: ${heroId} is not a hero`);
    const seenGroups = new Set<string>();
    for (const b of list) {
      check(groupIds.has(b.groupId), `Bonds: ${heroId} has a bond with unknown group ${b.groupId}`);
      check(!seenGroups.has(b.groupId), `Bonds: ${heroId} has two bonds with ${b.groupId}`);
      seenGroups.add(b.groupId);
      check(inRange(b.power, -3, 3) && inRange(b.morale, -2, 2) && inRange(b.losses, -2, 2), `Bonds: ${heroId} with ${b.groupId} out of range`);
      check(b.power !== 0 || b.morale !== 0 || b.losses !== 0, `Bonds: ${heroId} with ${b.groupId} changes nothing`);
      check(!!b.reason?.trim(), `Bonds: ${heroId} with ${b.groupId} needs a reason`);
    }
  }

  check(onMap(seed.castle.position), 'Castle position off map');
  check(seed.castle.treasury >= 0, 'Treasury negative');
  const ledgerIds = new Set<string>();
  for (const l of seed.castle.ledger) {
    check(!ledgerIds.has(l.id), `Duplicate ledger line ${l.id}`);
    ledgerIds.add(l.id);
    check(LEDGER_KINDS.includes(l.kind), `Ledger line ${l.id}: unknown kind ${l.kind}`);
    check(l.amount >= 0, `Ledger line ${l.id}: amount negative`);
    check(l.low === undefined || (l.low >= 0 && l.low <= l.amount), `Ledger line ${l.id}: low outside 0..amount`);
    check(l.high === undefined || l.high >= l.amount, `Ledger line ${l.id}: high below amount`);
    check(l.turnsLeft === null || l.turnsLeft >= 1, `Ledger line ${l.id}: turnsLeft below 1`);
    if (l.boost) for (const p of boostProblems(l.boost, seed.castle.facilities)) check(false, `Ledger line ${l.id}: ${p}`);
  }
  for (const f of seed.castle.facilities) {
    check(inRange(f.level, 1, 3), `Facility ${f.id}: level out of 1-3`);
    check(['1', '2', '3'].every((l) => l in f.levels), `Facility ${f.id}: missing level definitions`);
  }

  if (seed.matters) {
    errors.push(
      ...validateMatters(seed.matters, {
        resourceIds: new Set(allResources.map((r) => r.id)),
        templeIds: new Set(seed.temples.map((t) => t.id)),
        regionIds: new Set(seed.map.maps.flatMap((m) => m.regions.map((r) => r.id))),
        castle: seed.castle,
      }),
    );
  }

  return errors;
}

/** What a matter may name: resources, temples, regions and the castle's facilities. */
export interface MatterContext {
  resourceIds: Set<string>;
  templeIds: Set<string>;
  regionIds: Set<string>;
  castle: CastleSeed;
}

/** Problems with the Round Table's deck (matters.json); empty when valid. */
export function validateMatters(m: MattersSeed, ctx: MatterContext): string[] {
  const errors: string[] = [];
  const check = (ok: boolean, msg: string) => {
    if (!ok) errors.push(msg);
  };
  const whole = (n: unknown, min: number) => typeof n === 'number' && Number.isInteger(n) && n >= min;

  check(whole(m.settings?.perTurn, 1), 'Matters: perTurn must be 1 or more');
  check(m.settings?.timerMinutes === null || whole(m.settings?.timerMinutes, 1), 'Matters: timerMinutes must be 1 or more, or null');

  const voices = new Set<string>();
  for (const v of m.voices) {
    check(!voices.has(v.id), `Voice ${v.id}: id repeats`);
    voices.add(v.id);
    check(!!v.name?.trim() && !!v.speaker?.trim(), `Voice ${v.id}: needs a name and a speaker`);
    check(Number.isInteger(v.bonus) && v.bonus >= -5 && v.bonus <= 10, `Voice ${v.id}: bonus out of -5..10`);
  }
  check(m.voices.filter((v) => v.commander).length <= 1, 'Matters: only one voice is the commander\'s');

  const matterIds = new Set(m.matters.map((x) => x.id));
  const effects = (where: string, list: Effect[]) => {
    for (const e of list) {
      const at = `${where}: ${e.kind}`;
      switch (e.kind) {
        case 'gold':
        case 'civilians':
          check(Number.isFinite(e.amount) && e.amount !== 0, `${at} needs an amount`);
          break;
        case 'ledgerLine':
          check(LEDGER_KINDS.includes(e.line.kind) && !!e.line.name?.trim() && e.line.amount >= 0, `${at} needs a kind, a name and an amount`);
          check(e.line.turnsLeft === null || whole(e.line.turnsLeft, 1), `${at} runs at least one turn, or for good`);
          if (e.line.boost) for (const p of boostProblems(e.line.boost, ctx.castle.facilities)) check(false, `${at}: ${p}`);
          break;
        case 'openPortals':
          check(whole(e.count, 1) && e.count <= 10, `${at} opens 1 to 10 portals`);
          check(!e.regionId || ctx.regionIds.has(e.regionId), `${at} names unknown region ${e.regionId}`);
          break;
        case 'morale': {
          const t = e.target;
          check('resourceId' in t ? ctx.resourceIds.has(t.resourceId) : 'tag' in t ? !!t.tag : !!t.faction, `${at} reaches no one known`);
          check(Number.isInteger(e.delta) && e.delta !== 0 && Math.abs(e.delta) <= 4, `${at} changes morale by -4..4, not 0`);
          break;
        }
        case 'unlock':
        case 'lock':
          check(ctx.resourceIds.has(e.resourceId), `${at} names unknown resource ${e.resourceId}`);
          if (e.kind === 'lock') check(!!e.reason?.trim(), `${at} needs a reason`);
          break;
        case 'portals':
          check(!e.regionId || ctx.regionIds.has(e.regionId), `${at} names unknown region ${e.regionId}`);
          check(!!(e.close || e.impact || e.difficulty), `${at} changes nothing`);
          break;
        case 'temple':
          check(ctx.templeIds.has(e.templeId), `${at} names unknown temple ${e.templeId}`);
          break;
        case 'followUp':
          check(matterIds.has(e.matterId), `${at} names unknown matter ${e.matterId}`);
          break;
        case 'facility': {
          const f = ctx.castle.facilities.find((x) => x.id === e.facilityId);
          check(!!f, `${at} names unknown facility ${e.facilityId}`);
          check(!f || Object.values(f.levels).some((l) => typeof l[e.key] === 'number'), `${at}: ${e.facilityId} has no number ${e.key}`);
          check(whole(e.turns, 1) && e.delta !== 0, `${at} changes a number for at least one turn`);
          break;
        }
        default:
          errors.push(`${where}: unknown effect ${(e as { kind: string }).kind}`);
      }
    }
  };
  const outcome = (where: string, o: OutcomeSeed | undefined) => {
    check(!!o && typeof o.text === 'string', `${where} needs text`);
    if (o) effects(where, o.effects ?? []);
  };

  const seen = new Set<string>();
  for (const x of m.matters) {
    const at = `Matter ${x.id}`;
    check(!seen.has(x.id), `${at}: id repeats`);
    seen.add(x.id);
    check(!!x.title?.trim() && !!x.from?.trim() && !!x.text?.trim(), `${at}: needs a title, who brings it and its text`);
    check(x.deadline === null || whole(x.deadline, 1), `${at}: deadline is 1 turn or more, or null`);
    const t = x.trigger;
    if (t.kind === 'turn') check(whole(t.turn, 1), `${at}: trigger turn is 1 or more`);
    if (t.kind === 'condition' && t.condition.kind === 'settled') check(matterIds.has(t.condition.matterId), `${at}: trigger names unknown matter ${t.condition.matterId}`);
    if (t.kind === 'condition' && t.condition.kind === 'portalCorruption' && t.condition.regionId) {
      check(ctx.regionIds.has(t.condition.regionId), `${at}: trigger names unknown region ${t.condition.regionId}`);
    }
    if (!['manual', 'turn', 'condition', 'followUp'].includes(t.kind)) errors.push(`${at}: unknown trigger ${t.kind}`);
    outcome(`${at} lapse`, x.lapse);
    if (!x.draft) check(x.courses.length >= 1 && x.courses.length <= 4, `${at}: offers 1 to 4 courses`);
    const courseIds = new Set<string>();
    for (const c of x.courses) {
      const cat = `${at}/${c.id}`;
      check(!courseIds.has(c.id), `${cat}: course id repeats`);
      courseIds.add(c.id);
      check(c.voice === null || voices.has(c.voice), `${cat}: unknown voice ${c.voice}`);
      check(!!c.title?.trim() && !!c.pitch?.trim() && !!c.expect?.trim(), `${cat}: needs a title, a pitch and what to expect`);
      check(whole(c.turns, 0), `${cat}: turns is 0 or more`);
      check(c.cost.gold === undefined || whole(c.cost.gold, 0), `${cat}: gold is a whole amount, 0 or more`);
      for (const id of c.cost.occupy ?? []) check(ctx.resourceIds.has(id), `${cat}: occupies unknown resource ${id}`);
      const o = c.outcome;
      if (o.kind === 'certain') outcome(cat, o);
      else if (o.kind === 'roll') {
        check(whole(o.dc, 2) && o.dc <= 30, `${cat}: DC out of 2..30`);
        outcome(`${cat} success`, o.success);
        outcome(`${cat} failure`, o.failure);
      } else errors.push(`${cat}: unknown outcome`);
    }
  }
  return errors;
}

/** What is wrong with a ledger line's boost, if anything: a known facility, one of its numbers, a real change. */
export function boostProblems(b: LineBoost, facilities: FacilitySeed[]): string[] {
  const f = facilities.find((x) => x.id === b.facilityId);
  const problems: string[] = [];
  if (!f) problems.push(`boost names unknown facility ${b.facilityId}`);
  else if (!Object.values(f.levels).some((l) => typeof l[b.key] === 'number')) problems.push(`boost: ${b.facilityId} has no number ${b.key}`);
  if (!Number.isInteger(b.delta) || b.delta === 0 || Math.abs(b.delta) > 5) problems.push('boost changes a number by −5..5, not 0');
  return problems;
}
