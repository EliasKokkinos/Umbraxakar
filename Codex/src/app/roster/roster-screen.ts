import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CodexStore } from '../data/codex-store';
import type { PublishedRecord } from '../dossier/audience';
import { isQueryEmpty, monogram, standingOf, type SortOrder, type Standing } from './filtering';
import { arcRange, statusTone, summarise, tierStyle } from './presentation';

/** A record with everything the card needs worked out once, not re-derived per binding. */
interface Card {
  record: PublishedRecord;
  monogram: string;
  tier: ReturnType<typeof tierStyle>;
  tone: string;
  summary: string;
  arcs: string;
  withheld: number;
}

const SORTS: { value: SortOrder; label: string }[] = [
  { value: 'tier', label: 'Sort: by tier' },
  { value: 'name', label: 'Sort: by name' },
  { value: 'first', label: 'Sort: earliest appearance' },
  { value: 'latest', label: 'Sort: most recent' },
];

const STANDINGS: Standing[] = ['Ally', 'Adversary', 'Divine power', 'Unaligned'];

@Component({
  selector: 'app-roster-screen',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './roster-screen.html',
  styleUrl: './roster-screen.scss',
})
export class RosterScreen {
  protected readonly store = inject(CodexStore);

  protected readonly sorts = SORTS;
  protected readonly standings = STANDINGS;
  protected readonly tierStyle = tierStyle;

  /** Only offer a tier filter for a tier that has somebody in it. */
  protected readonly tiersPresent = computed(() =>
    [...new Set(this.store.available().map((r) => r.tier))].sort((a, b) => a - b),
  );

  protected readonly cards = computed<Card[]>(() =>
    this.store.visible().map((record) => {
      const body = this.store.bodyOf(record);
      return {
        record,
        monogram: monogram(record.name),
        tier: tierStyle(record.tier),
        tone: statusTone(record.status),
        summary: summarise(record, body),
        arcs: arcRange(record),
        withheld: this.store.hiddenIn(record),
      };
    }),
  );

  protected readonly canClear = computed(() => !isQueryEmpty(this.store.query()));

  protected readonly tally = computed(() => {
    const shown = this.cards().length;
    const total = this.store.available().length;
    return shown === total ? `${total} records` : `${shown} of ${total} records`;
  });

  protected readonly standingOf = standingOf;

  protected onSearch(event: Event): void {
    this.store.patchQuery({ text: (event.target as HTMLInputElement).value });
  }

  protected onSort(event: Event): void {
    this.store.patchQuery({ sort: (event.target as HTMLSelectElement).value as SortOrder });
  }

  protected tierActive(tier: number): boolean {
    return this.store.query().tiers.has(tier);
  }

  protected standingActive(standing: Standing): boolean {
    return this.store.query().standings.has(standing);
  }
}
