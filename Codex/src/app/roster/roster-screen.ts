import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { CodexStore } from '../data/codex-store';
import { Icon } from '../shell/icon';
import { injectUrl } from '../shell/url';
import { isQueryEmpty, type SortOrder, type Standing } from './filtering';
import { cardOf, openRecordId, tierStyle, type Card, type TierStyle } from './presentation';

const SORTS: { value: SortOrder; label: string }[] = [
  { value: 'tier', label: 'Sort: by tier' },
  { value: 'name', label: 'Sort: by name' },
  { value: 'first', label: 'Sort: earliest appearance' },
  { value: 'latest', label: 'Sort: most recent' },
];

/** What a section is headed when the roster is not grouped by tier. */
const SORT_HEADINGS: Record<SortOrder, string> = {
  tier: '',
  name: 'By name',
  first: 'Earliest appearance first',
  latest: 'Most recent first',
};

const STANDINGS: Standing[] = ['Ally', 'Adversary', 'Divine power', 'Unaligned'];

interface Section {
  key: string;
  tier: TierStyle | null;
  label: string;
  cards: Card[];
}

/**
 * The roster, with the record docked beside it.
 *
 * The list is the page; a record opens in a panel on the right without taking the list
 * away, so a DM hunting a name mid-session can open three people in a row and never lose
 * the search. Which record is open is the route (`/npc/:id`), so links, reloads and
 * back/forward behave; the panel is the child route's component.
 */
@Component({
  selector: 'app-roster-screen',
  imports: [RouterLink, RouterOutlet, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './roster-screen.html',
  styleUrl: './roster-screen.scss',
})
export class RosterScreen {
  protected readonly store = inject(CodexStore);
  private readonly url = injectUrl();

  protected readonly sorts = SORTS;
  protected readonly standings = STANDINGS;

  /** The record open in the panel, if any. */
  protected readonly openId = computed(() => openRecordId(this.url()));

  protected readonly cards = computed<Card[]>(() =>
    this.store.visible().map((record) => cardOf(record, this.store.bodyOf(record), this.store.hiddenIn(record))),
  );

  protected readonly sections = computed<Section[]>(() => {
    const cards = this.cards();
    const sort = this.store.query().sort;
    if (sort !== 'tier') return cards.length ? [{ key: sort, tier: null, label: SORT_HEADINGS[sort], cards }] : [];
    const tiers = [...new Set(cards.map((c) => c.record.tier))].sort((a, b) => a - b);
    return tiers.map((tier) => {
      const style = tierStyle(tier);
      return { key: `tier-${tier}`, tier: style, label: style.name, cards: cards.filter((c) => c.record.tier === tier) };
    });
  });

  protected readonly canClear = computed(() => !isQueryEmpty(this.store.query()));

  protected readonly tally = computed(() => {
    const shown = this.cards().length;
    const total = this.store.available().length;
    return shown === total ? `${total} records` : `${shown} of ${total} records`;
  });

  constructor() {
    // When the panel closes, give the keyboard back to the card it was opened from.
    let previous: string | null = null;
    effect(() => {
      const open = this.openId();
      const closed = previous;
      previous = open;
      if (open || !closed) return;
      setTimeout(() => {
        const active = document.activeElement;
        if (active && active !== document.body) return;
        document.getElementById(cardDomId(closed))?.focus({ preventScroll: true });
      });
    });
  }

  protected cardDomId = cardDomId;

  protected onSearch(event: Event): void {
    this.store.patchQuery({ text: (event.target as HTMLInputElement).value });
  }

  protected onSort(event: Event): void {
    this.store.patchQuery({ sort: (event.target as HTMLSelectElement).value as SortOrder });
  }

  protected standingActive(standing: Standing): boolean {
    return this.store.query().standings.has(standing);
  }
}

function cardDomId(id: string): string {
  return `card-${id}`;
}
