import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { ProposalAction, TableLedgerLine, TableOffer, TableTreasury as TreasuryView } from '../engine/table-view';
import { delta, fmt } from '../shared/format';
import { treasuryChart, tvChart } from '../shared/treasury-chart';

/** A line of next turn as a bar: every bar on one scale, so the biggest line fills the row. */
interface Bar {
  name: string;
  amount: string;
  /** 0..100, the share of the widest line. */
  width: number;
  income: boolean;
  paid: boolean;
  /** What the line does while paid, if anything. */
  boost?: string;
}

/** The plain reckoning under the bars: one sentence the whole table can read. */
export function reckoning(t: Pick<TreasuryView, 'net' | 'runway'>): string {
  if (t.runway !== null) {
    return t.runway === 0
      ? 'The coffers cannot cover next turn: some costs will go unpaid.'
      : `The books lose ${fmt(-t.net)} gp a turn: paid in full for ${t.runway} more turn${t.runway === 1 ? '' : 's'}.`;
  }
  if (t.net > 0) return `The books gain ${fmt(t.net)} gp a turn.`;
  if (t.net < 0) return `The books lose ${fmt(-t.net)} gp a turn, and the coffers hold.`;
  return 'Nothing comes in or goes out each turn.';
}

export function bars(lines: TableLedgerLine[]): Bar[] {
  const widest = Math.max(1, ...lines.map((l) => Math.abs(l.delta)));
  return lines.map((l) => ({
    name: l.name,
    ...(l.boost ? { boost: l.boost } : {}),
    amount: l.paid ? delta(l.delta) : 'Unpaid',
    width: l.paid ? Math.max(1, (Math.abs(l.delta) / widest) * 100) : 0,
    income: l.kind === 'income',
    paid: l.paid,
  }));
}

/** The Treasury on the TV: what the Company holds, where it goes, and what the players may ask for. */
@Component({
  selector: 'ce-table-treasury',
  templateUrl: './table-treasury.html',
  styleUrl: './table-treasury.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.portrait]': 'portrait()' },
})
export class TvTreasury {
  readonly ledger = input.required<TreasuryView>();
  readonly turn = input.required<number>();
  readonly day = input.required<number>();
  readonly portrait = input(false);
  readonly back = output<void>();
  readonly propose = output<{ action: ProposalAction; on: boolean }>();

  protected readonly fmt = fmt;
  protected readonly delta = delta;
  /** The chart's panel on screen: the drawing takes the panel's shape. */
  private readonly plot = viewChild<ElementRef<HTMLElement>>('plot');
  private readonly plotShape = signal(0.48);
  protected readonly frame = computed(() => tvChart(1000 * this.plotShape()));
  protected readonly chart = computed(() => treasuryChart(this.ledger().history, this.ledger().forecast, this.frame()));

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const el = this.plot()?.nativeElement;
      if (!el || typeof ResizeObserver === 'undefined') return;
      // offsetWidth and offsetHeight are untouched by the turn of the picture.
      const watch = new ResizeObserver(() => el.offsetWidth && this.plotShape.set(el.offsetHeight / el.offsetWidth));
      watch.observe(el);
      destroy.onDestroy(() => watch.disconnect());
    });
  }
  protected readonly bars = computed(() => bars(this.ledger().lines));
  protected readonly reckoning = computed(() => reckoning(this.ledger()));

  protected toggle(o: TableOffer): void {
    if (o.blocked && !o.proposed) return;
    this.propose.emit({ action: o.action, on: !o.proposed });
  }
}
