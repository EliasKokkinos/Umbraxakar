import { NgTemplateOutlet } from '@angular/common';
import { TableProposals } from './table-proposals';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { GameStore } from '../data/game-store';
import { adjustTreasury, entertainerCost, facilityFlag, facilityKeyName, hireEntertainers, musterMilitia } from '../engine/castle';
import { boostText } from '../engine/effects';
import { setTreasury, setTreasuryVisibility } from '../engine/dm-edits';
import {
  ENTERTAINERS_ID,
  LedgerLineInput,
  addLedgerLine,
  ledgerTotals,
  lineInForce,
  projectTreasury,
  removeLedgerLine,
  runway,
  settleLines,
  treasuryHistory,
  updateLedgerLine,
} from '../engine/ledger';
import { LedgerKind, LedgerLine } from '../engine/seed-types';
import { delta, fmt } from '../shared/format';
import { treasuryChart } from '../shared/treasury-chart';

/** What the line form is doing: adding to a column, or changing one line. */
type Editing = { mode: 'add'; kind: LedgerKind } | { mode: 'edit'; id: string } | null;

interface Column {
  kind: LedgerKind;
  title: string;
  per: string;
  add: string;
  empty: string;
}

const COLUMNS: Column[] = [
  { kind: 'income', title: 'Coming in', per: 'a turn', add: 'Add income', empty: 'Nothing coming in yet.' },
  { kind: 'wage', title: 'Retainers', per: 'wages a turn', add: 'Hire', empty: 'No retainers on the books.' },
  { kind: 'upkeep', title: 'Machinery and works', per: 'upkeep a turn', add: 'Commission', empty: 'No machinery or works yet.' },
  { kind: 'contract', title: 'Contracts and hires', per: 'a turn', add: 'Add a contract', empty: '' },
];

export const KIND_NAMES: Record<LedgerKind, string> = {
  income: 'Income',
  wage: 'Retainer',
  upkeep: 'Machinery or works',
  contract: 'Contract',
};

/** The DM's Treasury page: the coffers, the chart and projection, and the books line by line. */
@Component({
  selector: 'ce-treasury-page',
  imports: [NgTemplateOutlet, TableProposals],
  templateUrl: './treasury-page.html',
  styleUrl: './treasury-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TreasuryPage {
  protected readonly store = inject(GameStore);
  protected readonly fmt = fmt;
  protected readonly delta = delta;
  protected readonly columns = COLUMNS;
  protected readonly kindNames = KIND_NAMES;
  protected readonly kinds = Object.keys(KIND_NAMES) as LedgerKind[];
  protected readonly entertainersId = ENTERTAINERS_ID;

  private readonly state = computed(() => this.store.state()!);
  protected readonly castle = computed(() => this.state().castle);
  protected readonly turn = computed(() => this.state().events.turn);

  protected readonly totals = computed(() => ledgerTotals(this.castle().ledger));
  protected readonly forecast = computed(() => projectTreasury(this.state(), 3));
  protected readonly runway = computed(() => runway(this.state()));
  protected readonly chart = computed(() => treasuryChart(treasuryHistory(this.state()), this.forecast()));
  protected readonly showTable = signal(false);

  /** The next castle phase as it stands: each line settled against the coffers. */
  protected readonly nextTurn = computed(() => settleLines(this.castle().treasury, this.castle().ledger));
  /** The largest line next turn: the bars' full width. */
  protected readonly largest = computed(() => Math.max(1, ...this.nextTurn().settled.map((s) => Math.abs(s.delta))));
  /** Gold spent or gained since this turn began: orders, upgrades, the DM's corrections. */
  protected readonly sinceTurnBegan = computed(() => this.castle().treasury - this.castle().turnStartTreasury);

  protected readonly linesByKind = computed(() => {
    const by: Record<LedgerKind, LedgerLine[]> = { income: [], wage: [], upkeep: [], contract: [] };
    for (const l of this.castle().ledger) by[l.kind].push(l);
    return by;
  });

  protected readonly entertainers = computed(() => this.castle().ledger.find((l) => l.id === ENTERTAINERS_ID) ?? null);
  protected readonly entertainerCost = computed(() => entertainerCost(this.state(), this.store.rules));
  protected readonly entertainerWeek = computed(() => this.store.rules.castle.actions.entertainers.durationTurns);
  protected readonly entertainerMorale = computed(() => this.store.rules.castle.actions.entertainers.moraleBonus);
  protected readonly militiaReady = computed(() => facilityFlag(this.state(), this.store.rules, 'barracks', 'militia'));
  protected readonly militiaCost = computed(() => this.store.rules.castle.actions.militia.cost);

  protected readonly editing = signal<Editing>(null);
  protected readonly editingLine = computed(() => {
    const e = this.editing();
    return e?.mode === 'edit' ? (this.castle().ledger.find((l) => l.id === e.id) ?? null) : null;
  });

  protected turnsText(l: LedgerLine): string {
    if (l.turnsLeft === null) return 'until removed';
    return l.turnsLeft === 1 ? '1 turn left' : `${l.turnsLeft} turns left`;
  }

  protected rangeText(l: LedgerLine): string | null {
    if (l.low === undefined && l.high === undefined) return null;
    return `${fmt(l.low ?? l.amount)} to ${fmt(l.high ?? l.amount)}`;
  }

  // ------------------------------------------------------------ the coffers

  protected setVisibility(ev: Event): void {
    const show = (ev.target as HTMLInputElement).checked;
    this.store.act(show ? 'Show the treasury on the table' : 'Hide the treasury from the table', (s) => setTreasuryVisibility(s, show));
  }

  protected setTreasury(ev: Event): void {
    const value = Number((ev.target as HTMLInputElement).value);
    if (!Number.isFinite(value)) return;
    this.store.act('Set the treasury', (s) => setTreasury(s, value));
  }

  /** Adds or takes gold, with the reason in the undo history. */
  protected adjust(form: HTMLFormElement, sign: 1 | -1): void {
    const data = new FormData(form);
    const amount = Math.round(Math.abs(Number(data.get('amount'))));
    if (!amount) return;
    const reason = String(data.get('reason') ?? '').trim();
    const label = `${sign > 0 ? 'Add' : 'Take'} ${fmt(amount)} gp${reason ? `: ${reason}` : ''}`;
    if (this.store.act(label, (s) => adjustTreasury(s, sign * amount))) form.reset();
  }

  // ------------------------------------------------------------ the books

  protected saveLine(form: HTMLFormElement): void {
    const data = new FormData(form);
    const num = (key: string): number | undefined => {
      const v = String(data.get(key) ?? '').trim();
      return v === '' ? undefined : Number(v);
    };
    const turns = num('turns');
    const input: LedgerLineInput = {
      kind: String(data.get('kind')) as LedgerKind,
      name: String(data.get('name') ?? ''),
      amount: num('amount') ?? 0,
      low: num('low'),
      high: num('high'),
      turnsLeft: turns === undefined ? null : turns,
      note: String(data.get('note') ?? ''),
      private: data.get('private') === 'on',
    };
    const [facilityId, key] = String(data.get('boostOn') ?? '').split(':');
    const by = num('boostBy');
    input.boost = facilityId && key && by ? { facilityId, key, delta: by } : undefined;
    const e = this.editing();
    const done =
      e?.mode === 'edit'
        ? this.store.act(`Change ${input.name.trim() || 'a ledger line'}`, (s) => updateLedgerLine(s, e.id, input))
        : this.store.act(`Add ${input.name.trim() || 'a ledger line'} to the books`, (s) => addLedgerLine(s, input));
    if (done) this.editing.set(null);
  }

  /** Every castle number a retainer's or a work's line may raise while paid. */
  protected readonly boostOptions = this.store.rules.castle.facilities.flatMap((f) => {
    const keys = [...new Set(Object.values(f.levels).flatMap((l) => Object.keys(l).filter((k) => typeof l[k] === 'number')))];
    return keys.map((k) => ({ value: `${f.id}:${k}`, label: `${f.name}: ${facilityKeyName(k)}` }));
  });

  protected boostLine(l: LedgerLine): { text: string; stopped: boolean } | null {
    return l.boost ? { text: boostText(l.boost, this.store.rules), stopped: !lineInForce(this.state(), l) } : null;
  }

  protected removeLine(l: LedgerLine): void {
    this.store.act(`Take ${l.name} off the books`, (s) => removeLedgerLine(s, l.id));
    if (this.editing()?.mode === 'edit') this.editing.set(null);
  }

  protected hireEntertainers(): void {
    this.store.act(this.entertainers() ? 'Renew the entertainers' : 'Hire entertainers', hireEntertainers);
  }

  protected militia(): void {
    this.store.act('Muster militia', musterMilitia);
  }
}
