import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { CodexStore } from './data/codex-store';
import { LedgerStore } from './data/ledger-store';
import { ThemeService } from './data/theme';
import { type Facet, type Page, type PageSpec, SPECS, countWhere, pageOf } from './ledger/filtering';
import { tierStyle } from './roster/presentation';
import { Icon, type IconName } from './shell/icon';
import { injectUrl } from './shell/url';

interface Room {
  key: Page | 'roster' | 'forge';
  link: string;
  label: string;
  short: string;
  icon: IconName;
}

const ROOMS: Room[] = [
  { key: 'roster', link: '/', label: 'Roster', short: 'Roster', icon: 'users' },
  { key: 'company', link: '/company', label: 'The Company', short: 'Company', icon: 'shield' },
  { key: 'items', link: '/items', label: 'Items', short: 'Items', icon: 'gem' },
  { key: 'abilities', link: '/abilities', label: 'Abilities', short: 'Abilities', icon: 'spark' },
  { key: 'forge', link: '/forge', label: 'The Forge', short: 'Forge', icon: 'anvil' },
];

/**
 * The frame every screen sits in, after Olympus: a sidebar with the rooms and, on a page
 * that has them, its filter rows (the tiers on the roster; titles, rarity, attunement or
 * holders on the Company, Items and Abilities); a top bar with the breadcrumb and the theme.
 */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly store = inject(CodexStore);
  protected readonly ledger = inject(LedgerStore);
  protected readonly theme = inject(ThemeService);
  private readonly url = injectUrl();

  protected readonly rooms = ROOMS;
  protected readonly room = computed(() => pageOf(this.url()));
  protected readonly onForge = computed(() => this.room() === 'forge');
  protected readonly onRoster = computed(() => this.room() === 'roster');
  protected readonly ledgerPage = computed<Page | null>(() => {
    const room = this.room();
    return room === 'roster' || room === 'forge' ? null : room;
  });
  protected readonly roomLabel = computed(() => ROOMS.find((r) => r.key === this.room())?.label ?? 'Roster');

  /** Only offer a tier filter for a tier that has somebody in it. */
  protected readonly tiers = computed(() =>
    [...this.store.tierCounts().entries()]
      .sort(([a], [b]) => a - b)
      .map(([tier, count]) => ({ tier, count, style: tierStyle(tier) })),
  );

  /** The open page's sidebar rows, grouped under their headings, with counts. */
  protected readonly facets = computed(() => {
    const page = this.ledgerPage();
    if (!page) return [];
    const records = this.ledger.recordsOf(page);
    const spec = SPECS[page] as PageSpec<(typeof records)[number]>;
    const groups: { label: string; rows: { key: string; label: string; count: number }[] }[] = [];
    for (const facet of spec.rows(records) as Facet<(typeof records)[number]>[]) {
      const count = countWhere(records, facet);
      if (!count) continue;
      const label = facet.group ?? '';
      let group = groups.find((g) => g.label === label);
      if (!group) groups.push((group = { label, rows: [] }));
      group.rows.push({ key: facet.key, label: facet.label, count });
    }
    return groups;
  });

  protected count(key: Room['key']): number | null {
    if (key === 'forge') return null;
    if (key === 'roster') return this.store.loading() || this.store.error() ? null : this.store.available().length;
    return this.ledger.loading() || this.ledger.error() ? null : this.ledger.recordsOf(key).length;
  }

  protected tierActive(tier: number): boolean {
    return this.store.query().tiers.has(tier);
  }

  protected rowActive(page: Page, key: string): boolean {
    return this.ledger.queries[page]().rows.has(key);
  }

  protected groupId(label: string): string {
    return `facet-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  }
}
