import { GameState, Result, fail, ok } from './game-state';
import { LEDGER_KINDS, LedgerKind, LedgerLine } from './seed-types';

// The Company's books: standing lines of income and cost, settled in every castle phase,
// and the projection the Treasury page draws. Spec: docs/round-table-and-treasury-plan.md §3.

/** One line as the castle phase settled it. */
export interface LedgerSettlement {
  lineId: string;
  name: string;
  kind: LedgerKind;
  /** The change to the treasury: + for income, − for a cost paid, 0 for a cost left unpaid. */
  delta: number;
  /** False when the coffers could not cover the cost. */
  paid: boolean;
}

/** The coffers at the start of a future turn, with the range the varying lines allow. */
export interface ProjectedTurn {
  turn: number;
  treasury: number;
  low: number;
  high: number;
}

export interface LedgerTotals {
  income: number;
  outgoing: number;
  net: number;
}

/** The entertainers' contract (engine/castle.ts): its payment is what brings their morale. */
export const ENTERTAINERS_ID = 'entertainers';

/** Ids the engine gives its own lines; a line the DM adds never takes one. */
const RESERVED_IDS = [ENTERTAINERS_ID];

export const isIncome = (line: Pick<LedgerLine, 'kind'>): boolean => line.kind === 'income';

type Pick3 = (line: LedgerLine) => number;
const mid: Pick3 = (l) => l.amount;
/** The worst case: income at its least, costs at their most. */
const worst: Pick3 = (l) => (isIncome(l) ? (l.low ?? l.amount) : (l.high ?? l.amount));
/** The best case: income at its most, costs at their least. */
const best: Pick3 = (l) => (isIncome(l) ? (l.high ?? l.amount) : (l.low ?? l.amount));

/**
 * Settles every line once: income first, then each cost in order, paid only if the coffers
 * still cover it (the treasury never goes below 0). Every line's turns tick down, paid or not,
 * and a line on its last turn is dropped.
 */
export function settleLines(
  treasury: number,
  lines: LedgerLine[],
  amountOf: Pick3 = mid,
): { treasury: number; lines: LedgerLine[]; settled: LedgerSettlement[] } {
  let gold = treasury;
  const settled: LedgerSettlement[] = [];
  const entry = (l: LedgerLine, delta: number, paid: boolean): LedgerSettlement => ({ lineId: l.id, name: l.name, kind: l.kind, delta, paid });

  for (const l of lines.filter(isIncome)) {
    const amount = amountOf(l);
    gold += amount;
    settled.push(entry(l, amount, true));
  }
  for (const l of lines.filter((x) => !isIncome(x))) {
    const amount = amountOf(l);
    const paid = gold >= amount;
    if (paid) gold -= amount;
    settled.push(entry(l, paid ? -amount : 0, paid));
  }

  const remaining = lines
    .map((l) => (l.turnsLeft === null ? l : { ...l, turnsLeft: l.turnsLeft - 1 }))
    .filter((l) => l.turnsLeft === null || l.turnsLeft > 0);
  return { treasury: gold, lines: remaining, settled };
}

/** Step 1 of the castle phase: the books are settled against the treasury. */
/**
 * A line's boost holds unless the line went unpaid at the last castle phase: wages unpaid, the
 * retainer's work stops that turn. A line not yet settled (hired this turn) is in force.
 */
export function lineInForce(state: GameState, line: LedgerLine): boolean {
  return state.log.at(-1)?.ledger?.find((s) => s.lineId === line.id)?.paid !== false;
}

/** What the books add to a castle number now: every boost of a line in force. */
export function lineBoostTo(state: GameState, facilityId: string, key: string): number {
  return state.castle.ledger
    .filter((l) => l.boost?.facilityId === facilityId && l.boost.key === key && lineInForce(state, l))
    .reduce((sum, l) => sum + l.boost!.delta, 0);
}

export function settleLedger(state: GameState): { state: GameState; settled: LedgerSettlement[] } {
  const r = settleLines(state.castle.treasury, state.castle.ledger);
  return { state: { ...state, castle: { ...state.castle, treasury: r.treasury, ledger: r.lines } }, settled: r.settled };
}

/** What the books bring in and cost in one turn, at their usual amounts. */
export function ledgerTotals(lines: LedgerLine[]): LedgerTotals {
  const income = lines.filter(isIncome).reduce((n, l) => n + l.amount, 0);
  const outgoing = lines.filter((l) => !isIncome(l)).reduce((n, l) => n + l.amount, 0);
  return { income, outgoing, net: income - outgoing };
}

function run(treasury: number, lines: LedgerLine[], turns: number, amountOf: Pick3): number[] {
  const out: number[] = [];
  let gold = treasury;
  let books = lines;
  for (let i = 0; i < turns; i++) {
    const r = settleLines(gold, books, amountOf);
    gold = r.treasury;
    books = r.lines;
    out.push(gold);
  }
  return out;
}

/**
 * The coffers at the start of each of the next `turns` turns if nothing else is spent or gained:
 * the books as they stand, with lines ending when their turns run out.
 */
export function projectTreasury(state: GameState, turns = 3): ProjectedTurn[] {
  const { treasury, ledger } = state.castle;
  const m = run(treasury, ledger, turns, mid);
  const lo = run(treasury, ledger, turns, worst);
  const hi = run(treasury, ledger, turns, best);
  return m.map((t, i) => ({ turn: state.events.turn + i + 1, treasury: t, low: lo[i], high: hi[i] }));
}

/**
 * How many castle phases the books can be paid in full before a cost first goes unpaid,
 * at the usual amounts. Null when nothing goes unpaid within `limit` turns.
 */
export function runway(state: GameState, limit = 100): number | null {
  let gold = state.castle.treasury;
  let books = state.castle.ledger;
  for (let i = 0; i < limit; i++) {
    const r = settleLines(gold, books);
    if (r.settled.some((s) => !s.paid)) return i;
    if (!r.lines.length) return null;
    gold = r.treasury;
    books = r.lines;
  }
  return null;
}

/** The coffers at the start of every turn so far, then what is in them now: the Treasury chart. */
export function treasuryHistory(state: GameState): { turn: number; treasury: number }[] {
  const past = state.log.filter((e) => e.treasury).map((e) => ({ turn: e.turn, treasury: e.treasury!.start }));
  return [...past, { turn: state.events.turn, treasury: state.castle.treasury }];
}

// ---------------------------------------------------------------- DM edits

export type LedgerLineInput = Omit<LedgerLine, 'id'>;

function cleanLine(input: LedgerLineInput): Result<LedgerLineInput> {
  const name = input.name.trim();
  if (!name) return fail('A ledger line needs a name');
  if (!LEDGER_KINDS.includes(input.kind)) return fail(`No ledger kind ${input.kind}`);
  const whole = (n: number | undefined) => (n === undefined ? undefined : Math.round(n));
  const amount = whole(input.amount)!;
  const low = whole(input.low);
  const high = whole(input.high);
  if (!Number.isFinite(amount) || amount < 0) return fail('A ledger line moves zero gold or more a turn');
  if (low !== undefined && (!Number.isFinite(low) || low < 0 || low > amount)) return fail('The least a line comes to must be between 0 and its amount');
  if (high !== undefined && (!Number.isFinite(high) || high < amount)) return fail('The most a line comes to must be at least its amount');
  const turnsLeft = input.turnsLeft === null ? null : Math.round(input.turnsLeft);
  if (turnsLeft !== null && !(turnsLeft >= 1)) return fail('A ledger line runs for at least one turn');
  const line: LedgerLineInput = { kind: input.kind, name, amount, turnsLeft };
  if (low !== undefined) line.low = low;
  if (high !== undefined) line.high = high;
  if (input.note?.trim()) line.note = input.note.trim();
  if (input.private) line.private = true;
  if (input.boost) {
    const b = input.boost;
    if (!b.facilityId || !b.key || !Number.isInteger(b.delta) || b.delta === 0 || Math.abs(b.delta) > 5) return fail('A line’s boost changes a castle number by −5..5, not 0');
    line.boost = { facilityId: b.facilityId, key: b.key, delta: b.delta };
  }
  return ok(line);
}

/** A readable id from the name, unique among the lines ("Tom's Winery" -> "tom-s-winery"). */
export function newLedgerId(lines: LedgerLine[], name: string): string {
  const slug =
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'line';
  const taken = new Set([...RESERVED_IDS, ...lines.map((l) => l.id)]);
  if (!taken.has(slug)) return slug;
  let n = 2;
  while (taken.has(`${slug}-${n}`)) n++;
  return `${slug}-${n}`;
}

const withLedger = (state: GameState, ledger: LedgerLine[]): GameState => ({ ...state, castle: { ...state.castle, ledger } });

export function addLedgerLine(state: GameState, input: LedgerLineInput): Result {
  const clean = cleanLine(input);
  if (!clean.ok) return clean;
  const line: LedgerLine = { id: newLedgerId(state.castle.ledger, clean.state.name), ...clean.state };
  return ok(withLedger(state, [...state.castle.ledger, line]));
}

export function updateLedgerLine(state: GameState, id: string, changes: Partial<LedgerLineInput>): Result {
  const line = state.castle.ledger.find((l) => l.id === id);
  if (!line) return fail(`No ledger line ${id}`);
  const { id: _, ...current } = line;
  const clean = cleanLine({ ...current, ...changes });
  if (!clean.ok) return clean;
  return ok(withLedger(state, state.castle.ledger.map((l) => (l.id === id ? { id, ...clean.state } : l))));
}

export function removeLedgerLine(state: GameState, id: string): Result {
  if (!state.castle.ledger.some((l) => l.id === id)) return fail(`No ledger line ${id}`);
  return ok(withLedger(state, state.castle.ledger.filter((l) => l.id !== id)));
}

