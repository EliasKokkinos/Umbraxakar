import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TableCouncil, TableMatter } from '../engine/table-council';
import { fmt } from '../shared/format';

/** When a course comes back, in turns from now: 0 is this turn's reckoning. */
export function returnsText(turns: number): string {
  if (turns <= 0) return 'Back at the end of this turn';
  if (turns === 1) return 'Back at the end of next turn';
  return `Back in ${turns} turns`;
}

/** Where a matter stands this turn, in a few words. */
export function standing(m: Pick<TableMatter, 'aside' | 'settled' | 'deadline'>, turn: number): string {
  if (m.settled) return 'Settled';
  if (m.aside) return 'Set aside until next turn';
  if (m.deadline === null) return 'It can wait';
  return m.deadline <= turn ? 'Decide this turn' : `Decide by turn ${m.deadline}`;
}

/**
 * The Round Table on the TV: the matter the DM has put before the table, each voice's course with
 * its price, what is still out, and what came back. The table talks; the DM settles on the laptop,
 * so nothing here takes input.
 */
@Component({
  selector: 'ce-table-round-table',
  templateUrl: './table-round-table.html',
  styleUrl: './table-round-table.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.portrait]': 'portrait()' },
})
export class TvRoundTable {
  readonly council = input.required<TableCouncil>();
  readonly turn = input.required<number>();
  readonly day = input.required<number>();
  readonly portrait = input(false);

  protected readonly fmt = fmt;
  protected readonly returnsText = returnsText;
  protected readonly standing = standing;
  protected readonly urgent = computed(() => {
    const m = this.council().inHand;
    return !!m && !m.settled && !m.aside && m.deadline !== null && m.deadline <= this.turn();
  });
}
