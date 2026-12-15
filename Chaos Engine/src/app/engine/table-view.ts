// What the table (the TV) may know. This is the only data that ever leaves the DM window,
// so DM-only information cannot leak by construction: it is simply never put in.
import { BattleResult } from './battle';
import { boostText } from './effects';
import { appliedSway, hasCommanderThisTurn } from './commanders';
import { auraRadiusOf } from './events';
import { bondsOf } from './bonds';
import { Odds, SendOdds, currentOdds, oddsIfSent } from './odds';
import { entertainerCost, facilityFlag, facilityLevel } from './castle';
import { ENTERTAINERS_ID, ProjectedTurn, isIncome, ledgerTotals, projectTreasury, runway, settleLines, treasuryHistory } from './ledger';
import { PortalState, TempleState } from './event-state';
import { GameState, resourceById, Rules, shownMap } from './game-state';
import { Commander, LedgerKind, MapDef } from './seed-types';
import { TableCouncil, tableCouncil } from './table-council';
import { PendingResolution } from './turn';
import { ResourceView, TurnReport, castleWork, dayOfTurn, lastTurnReport, resourceView } from './views';

export const TABLE_VIEW_VERSION = 5;

export type TableMap = Omit<MapDef, 'source'>;

export interface TableBattle {
  eventId: string;
  eventName: string;
  d20: number;
  target: number;
  eventPower: number;
  outcome: BattleResult['outcome'];
  rout: boolean;
  heroicVictory: boolean;
  cards: string[];
}

export interface TableView {
  version: number;
  turn: number;
  day: number;
  commander: { name: string; player: string; impact: { name: string; delta: number; reason: string }[] } | null;
  civilianDeaths: number;
  openPortals: number;
  /** Null when the DM keeps the Company's finances off the table. */
  treasury: number | null;
  /** The Treasury view: null, like `treasury`, when the DM keeps the finances off the table. */
  ledger: TableTreasury | null;
  map: TableMap;
  auraRadius: number;
  portals: PortalState[];
  temples: TempleState[];
  resources: ResourceView[];
  castle: { name: string; facilities: { id: string; name: string; level: number }[]; work: string[] };
  /** Battles the DM has revealed during the reckoning; null outside it. */
  reckoning: TableBattle[] | null;
  /** The turn report, while the DM is showing it. */
  report: TurnReport | null;
  /**
   * Chances to win, worked out on the DM side: `current` for events with cards already sent,
   * `send` for every card the table can see against every event it could go to.
   */
  odds: { current: Record<string, Odds>; send: Record<string, Record<string, SendOdds>> };
  /** Every bond between a hero and a group the table can see, by hero then group. */
  bonds: Record<string, Record<string, TableBond>>;
  /** The Round Table, while the DM sits at it; null otherwise. */
  council: TableCouncil | null;
}

/** Castle-wide hires the players may propose from the TV; the DM confirms on the laptop. */
export type ProposalAction = 'entertainers' | 'militia';
export const PROPOSAL_ACTIONS: readonly ProposalAction[] = ['entertainers', 'militia'];

export interface TableOffer {
  action: ProposalAction;
  label: string;
  detail: string;
  /** Why it cannot be proposed now; null when it can. */
  blocked: string | null;
  /** Already proposed and waiting for the DM. */
  proposed: boolean;
}

/** One line of the next castle phase as the table sees it. */
export interface TableLedgerLine {
  name: string;
  kind: LedgerKind;
  /** + coming in, − paid out, 0 for a cost the coffers cannot cover. */
  delta: number;
  paid: boolean;
  /** What it does while paid, in words ("Healers' Hall: healing slots +1"); never for a line kept from the table. */
  boost?: string;
}

export interface TableTreasury {
  now: number;
  /** The coffers at the start of the next turn, as the books stand. */
  nextTurn: number;
  /** Each turn on balance, at the usual amounts. */
  net: number;
  history: { turn: number; treasury: number }[];
  forecast: ProjectedTurn[];
  lines: TableLedgerLine[];
  /** Turns the books can be paid in full, when they run at a loss. */
  runway: number | null;
  offers: TableOffer[];
}

export interface TableBond {
  power: number;
  morale: number;
  losses: number;
  reason: string;
}

/** What the DM has chosen to show at this moment. */
export interface Reveal {
  /** Pending battles, when the reckoning is under way. */
  pending: PendingResolution | null;
  /** Event ids whose battle the DM has revealed. */
  revealed: string[];
  showReport: boolean;
  /** What the table has proposed and the DM has not yet answered. */
  proposed?: ProposalAction[];
  /** The DM is at the Round Table, with this matter in hand (null for none); absent or null when not. */
  council?: { matterId: string | null } | null;
}

export const NO_REVEAL: Reveal = { pending: null, revealed: [], showReport: false };

function tablePortal(p: PortalState): PortalState {
  return { ...p, dmNotes: '', hidden: false };
}

function tableTemple(t: TempleState): TempleState {
  return { ...t, dmNotes: '', hidden: false };
}

function tableMap(map: MapDef): TableMap {
  const { source: _source, styles: _styles, ...rest } = map;
  return rest;
}

function tableOdds(state: GameState, rules: Rules, portals: PortalState[], temples: TempleState[], resources: ResourceView[]): TableView['odds'] {
  const contestable = [...portals, ...temples.filter((t) => !t.active)];
  const cards = resources.filter((r) => r.kind === 'group');
  const current: Record<string, Odds> = {};
  const send: Record<string, Record<string, SendOdds>> = {};
  for (const e of contestable) {
    const now = currentOdds(state, e.id, rules);
    if (now) current[e.id] = now;
    send[e.id] = Object.fromEntries(cards.map((c) => [c.id, oddsIfSent(state, c.id, e.id, rules)]));
  }
  return { current, send };
}

export function tableView(state: GameState, rules: Rules, commanders: Commander[], reveal: Reveal = NO_REVEAL): TableView {
  // The commander is shown only once they have taken command of this turn.
  const commander = hasCommanderThisTurn(state) ? commanders.find((c) => c.id === state.commanderId) : undefined;
  const portals = state.events.portals.filter((p) => p.status === 'open' && !p.hidden).map(tablePortal);
  const temples = state.events.temples.filter((t) => !t.hidden).map(tableTemple);
  const shownEvents = new Set([...portals, ...temples].map((e) => e.id));

  // Locked resources are future allies the players have not earned; the fallen await the DM's word.
  const shown = (r: GameState['resources'][number]) => !r.locked && !(r.kind !== 'group' && r.fallen);
  const shownIds = new Set(state.resources.filter(shown).map((r) => r.id));
  const resources = state.resources
    .filter(shown)
    .map((r) => {
      const v = resourceView(state, r, rules);
      v.attached = v.attached.filter((h) => shownIds.has(h.id));
      if (v.bonds) v.bonds = v.bonds.filter((b) => shownIds.has(b.heroId));
      // A card sent to a hidden event is shown as simply away.
      if (v.location.kind === 'event' && !shownEvents.has(v.location.id)) v.location = { kind: 'castle' };
      return v;
    });

  const reckoning = reveal.pending
    ? reveal.revealed.flatMap((id): TableBattle[] => {
        const b = reveal.pending!.battles[id];
        if (!shownEvents.has(id)) return [];
        const name = [...state.events.portals, ...state.events.temples].find((e) => e.id === id)?.name;
        if (!b || !name) return [];
        return [
          {
            eventId: id,
            eventName: name,
            d20: b.d20,
            target: b.target,
            eventPower: b.eventPower,
            outcome: b.outcome,
            rout: b.rout,
            heroicVictory: b.heroicVictory,
            cards: b.cardPowers.map((c) => resourceById(state, c.resourceId)?.name ?? c.resourceId),
          },
        ];
      })
    : null;

  return {
    version: TABLE_VIEW_VERSION,
    turn: state.events.turn,
    day: dayOfTurn(state.events.turn, rules.events.turn.daysPerTurn),
    commander: commander
      ? {
          name: commander.name,
          player: commander.player,
          // The sway as it was when they took command; locked resources stay secret.
          impact: appliedSway(state, rules)
            .filter((i) => shownIds.has(i.resourceId))
            .map((i) => ({ name: resources.find((r) => r.id === i.resourceId)!.name, delta: i.morale, reason: i.reason })),
        }
      : null,
    civilianDeaths: state.events.civilianDeaths,
    openPortals: portals.length,
    treasury: state.castle.showTreasuryOnTable ? state.castle.treasury : null,
    ledger: state.castle.showTreasuryOnTable ? tableTreasury(state, rules, reveal.proposed ?? []) : null,
    map: tableMap(shownMap(state, rules.map.map)),
    auraRadius: auraRadiusOf(state.events, rules.events),
    portals,
    temples,
    resources,
    castle: {
      name: rules.castle.name,
      facilities: rules.castle.facilities.map((f) => ({ id: f.id, name: f.name, level: facilityLevel(state, f.id) })),
      work: castleWork(state, rules),
    },
    reckoning,
    report: reveal.showReport ? lastTurnReport(state, rules) : null,
    odds: tableOdds(state, rules, portals, temples, resources),
    bonds: tableBonds(state, rules, shownIds),
    council: reveal.council ? tableCouncil(state, rules, commander, reveal.council.matterId, shownIds) : null,
  };
}

/**
 * The Company's books as the players may see them: no notes, and lines the DM keeps from the
 * table folded into "Other income" and "Other costs", so every total still holds.
 */
export function tableTreasury(state: GameState, rules: Rules, proposed: ProposalAction[] = []): TableTreasury {
  const { treasury, ledger } = state.castle;
  const next = settleLines(treasury, ledger);
  const privateIds = new Set(ledger.filter((l) => l.private).map((l) => l.id));
  const lines: TableLedgerLine[] = [];
  const other = { income: { delta: 0, paid: true, any: false }, cost: { delta: 0, paid: true, any: false } };
  for (const s of next.settled) {
    if (!privateIds.has(s.lineId)) {
      const boost = ledger.find((l) => l.id === s.lineId)?.boost;
      lines.push({ name: s.name, kind: s.kind, delta: s.delta, paid: s.paid, ...(boost ? { boost: boostText(boost, rules) } : {}) });
      continue;
    }
    const o = isIncome(s) ? other.income : other.cost;
    o.delta += s.delta;
    o.paid &&= s.paid;
    o.any = true;
  }
  if (other.income.any) lines.push({ name: 'Other income', kind: 'income', delta: other.income.delta, paid: true });
  if (other.cost.any) lines.push({ name: 'Other costs', kind: 'upkeep', delta: other.cost.delta, paid: other.cost.paid });

  return {
    now: treasury,
    nextTurn: next.treasury,
    net: ledgerTotals(ledger).net,
    history: treasuryHistory(state),
    forecast: projectTreasury(state, 3),
    lines,
    runway: runway(state),
    offers: tableOffers(state, rules, proposed),
  };
}

function tableOffers(state: GameState, rules: Rules, proposed: ProposalAction[]): TableOffer[] {
  const engaged = state.castle.ledger.find((l) => l.id === ENTERTAINERS_ID);
  const ent = rules.castle.actions.entertainers;
  const fee = entertainerCost(state, rules);
  const militia = rules.castle.actions.militia;
  const barracks = facilityFlag(state, rules, 'barracks', 'militia');
  return [
    {
      action: 'entertainers',
      label: engaged ? 'Renew the entertainers' : 'Hire entertainers',
      detail: `${engaged ? 'Another week' : 'A week'} at ${fee.toLocaleString('en-GB')} a turn: +${ent.moraleBonus} morale at the castle`,
      blocked: null,
      proposed: proposed.includes('entertainers'),
    },
    {
      action: 'militia',
      label: 'Muster militia',
      detail: `${militia.cost.toLocaleString('en-GB')} once: ${militia.template.number} soldiers in ${militia.turns} turns`,
      blocked: !barracks ? 'Needs a level 2 Barracks' : state.castle.treasury < militia.cost ? 'Not enough gold' : null,
      proposed: proposed.includes('militia'),
    },
  ];
}

/** Bonds between heroes and groups the players can see; none with those still locked away. */
function tableBonds(state: GameState, rules: Rules, shownIds: Set<string>): TableView['bonds'] {
  const out: TableView['bonds'] = {};
  for (const h of state.resources) {
    if (h.kind === 'group' || !shownIds.has(h.id)) continue;
    const bonds = bondsOf(state, h.id, rules).filter((b) => shownIds.has(b.groupId));
    if (bonds.length) out[h.id] = Object.fromEntries(bonds.map(({ groupId, ...b }) => [groupId, b]));
  }
  return out;
}
