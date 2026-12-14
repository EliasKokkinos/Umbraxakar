import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import type { AbilityEntry, ItemEntry, PlayerEntry } from '../archive/ledger';
import { LedgerStore } from '../data/ledger-store';
import { Icon } from '../shell/icon';
import { injectUrl } from '../shell/url';
import { type Facet, type Page, type PageSpec, SPECS, applyQuery, countWhere, isQueryEmpty, openId } from './filtering';
import { type LedgerCard, abilityCard, itemCard, playerCard } from './presentation';

type AnyEntry = PlayerEntry | ItemEntry | AbilityEntry;

interface CardSection {
  key: string;
  label: string;
  cards: LedgerCard[];
}

/**
 * The Company, Items or Abilities: one screen, told which by its route's `page`.
 *
 * It is the roster's twin. A toolbar (search, the page's pills with counts and "All", the
 * tally), the cards in titled sections, and the record docked on the right as the child
 * route `/<page>/:id`, so links, reloads and back/forward behave. The sidebar's rows for
 * the page live in the frame, as the tiers do for the roster.
 */
@Component({
  selector: 'app-ledger-screen',
  imports: [RouterLink, RouterOutlet, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ledger-screen.html',
  styleUrl: './ledger-screen.scss',
})
export class LedgerScreen {
  /** From the route's data. */
  readonly page = input.required<Page>();

  protected readonly store = inject(LedgerStore);
  private readonly url = injectUrl();

  protected readonly spec = computed(() => SPECS[this.page()] as PageSpec<AnyEntry>);
  protected readonly query = computed(() => this.store.queries[this.page()]());
  protected readonly records = computed(() => this.store.recordsOf(this.page()) as AnyEntry[]);
  protected readonly openId = computed(() => openId(this.url(), this.page()));

  protected readonly pills = computed(() => {
    const records = this.records();
    return this.spec()
      .pills(records)
      .map((f: Facet<AnyEntry>) => ({ key: f.key, label: f.label, count: countWhere(records, f) }));
  });

  protected readonly sections = computed<CardSection[]>(() => {
    const page = this.page();
    return applyQuery(this.spec(), this.records(), this.query()).map((s) => ({
      key: s.key,
      label: s.label,
      cards: s.records.map((r) => this.cardOf(page, r)),
    }));
  });

  protected readonly shown = computed(() => this.sections().reduce((n, s) => n + s.cards.length, 0));
  protected readonly canClear = computed(() => !isQueryEmpty(this.query()));

  protected readonly tally = computed(() => {
    const [one, many] = this.spec().noun;
    const total = this.records().length;
    const shown = this.shown();
    const noun = total === 1 ? one : many;
    return shown === total ? `${total} ${noun}` : `${shown} of ${total} ${noun}`;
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
        document.getElementById(this.cardDomId(closed))?.focus({ preventScroll: true });
      });
    });
  }

  protected cardDomId(id: string): string {
    return `${this.page()}-card-${id}`;
  }

  protected pillActive(key: string): boolean {
    return this.query().pills.has(key);
  }

  protected onSearch(event: Event): void {
    this.store.patch(this.page(), { text: (event.target as HTMLInputElement).value });
  }

  protected onSort(event: Event): void {
    this.store.patch(this.page(), { sort: (event.target as HTMLSelectElement).value });
  }

  private cardOf(page: Page, record: AnyEntry): LedgerCard {
    if (page === 'company') return playerCard(record as PlayerEntry);
    if (page === 'items') {
      const item = record as ItemEntry;
      return itemCard(item, this.store.playerName(item.holder?.id));
    }
    return abilityCard(record as AbilityEntry);
  }
}
