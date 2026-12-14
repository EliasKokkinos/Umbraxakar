import { Injectable, computed, inject, signal } from '@angular/core';
import type { AbilityEntry, ItemEntry, LedgerPayload, PlayerEntry } from '../archive/ledger';
import { type LedgerPayloads, toPlayer } from '../archive/publish';
import { type LedgerQuery, type Page, SPECS, emptyQuery } from '../ledger/filtering';
import type { LinkContext } from '../ledger/presentation';
import { CodexStore } from './codex-store';

/**
 * The Company, Items and Abilities: their three payloads and a query per page.
 *
 * **One payload per page, chosen at build time**, as with the NPCs: `assets/players.json`,
 * `items.json` and `abilities.json` are whichever audience `build:data` wrote, and they are
 * the only copies a build carries. In a DM build the roster's audience switch also drives
 * these pages, and the player preview runs `toPlayer`, the same function the build uses to
 * make the player payloads, over the DM's. In a player build it has nothing to do.
 */
@Injectable({ providedIn: 'root' })
export class LedgerStore {
  private readonly codex = inject(CodexStore);
  private readonly raw = signal<LedgerPayloads | null>(null);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  readonly isDmBuild = computed(() => this.raw()?.players.audience === 'dm');
  readonly showingPlayerView = computed(() => !this.isDmBuild() || this.codex.preview());
  readonly builtAt = computed(() => this.raw()?.players.builtAt ?? '');

  /** The NPC records this view can open, for links into the roster. */
  private readonly npcIds = computed(() => new Set(this.codex.available().map((r) => r.id)));

  /** The payloads as this view shows them: the DM's, or the players' derived from them. */
  readonly view = computed<LedgerPayloads | null>(() => {
    const raw = this.raw();
    if (!raw) return null;
    if (!this.isDmBuild() || !this.showingPlayerView()) return raw;
    const npcs = this.npcIds();
    return toPlayer(raw, (id) => npcs.has(id));
  });

  readonly players = computed<PlayerEntry[]>(() => this.view()?.players.records ?? []);
  readonly items = computed<ItemEntry[]>(() => this.view()?.items.records ?? []);
  readonly abilities = computed<AbilityEntry[]>(() => this.view()?.abilities.records ?? []);

  readonly queries = {
    company: signal<LedgerQuery>(emptyQuery(SPECS.company.sorts[0].value)),
    items: signal<LedgerQuery>(emptyQuery(SPECS.items.sorts[0].value)),
    abilities: signal<LedgerQuery>(emptyQuery(SPECS.abilities.sorts[0].value)),
  };

  /** Passages this view is holding back on a page, across every record it shows. */
  withheld(page: Page): number {
    const payload = this.payload(page);
    if (!payload || !this.showingPlayerView()) return 0;
    return payload.counts.hiddenBlocks;
  }

  /** Records on a page this view is holding back because the party has not found them. */
  hiddenRecords(page: Page): number {
    const payload = this.payload(page);
    if (!payload || !this.showingPlayerView()) return 0;
    return payload.counts.hiddenRecords;
  }

  readonly links: LinkContext = {
    has: (page, id) => {
      if (page === 'npc') return this.npcIds().has(id);
      return this.recordsOf(page).some((r) => r.id === id);
    },
  };

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [players, items, abilities] = await Promise.all(
        ['players', 'items', 'abilities'].map(async (name) => {
          const response = await fetch(`assets/${name}.json`, { cache: 'no-cache' });
          if (!response.ok) throw new Error(`${name}.json: ${response.status} ${response.statusText}`);
          return response.json();
        }),
      );
      this.raw.set({
        players: players as LedgerPayload<PlayerEntry>,
        items: items as LedgerPayload<ItemEntry>,
        abilities: abilities as LedgerPayload<AbilityEntry>,
      });
    } catch (cause) {
      this.raw.set(null);
      this.error.set('These pages could not be loaded. Run "npm run build:data" to generate them from the archive.');
      console.error('Codex: the Company, Items and Abilities payloads could not be read.', cause);
    } finally {
      this.loading.set(false);
    }
  }

  recordsOf(page: Page): readonly (PlayerEntry | ItemEntry | AbilityEntry)[] {
    return page === 'company' ? this.players() : page === 'items' ? this.items() : this.abilities();
  }

  playerName(id: string | undefined): string | undefined {
    return id ? this.players().find((p) => p.id === id)?.name : undefined;
  }

  patch(page: Page, change: Partial<LedgerQuery>): void {
    this.queries[page].update((q) => ({ ...q, ...change }));
  }

  togglePill(page: Page, key: string): void {
    this.queries[page].update((q) => ({ ...q, pills: toggled(q.pills, key) }));
  }

  clearPills(page: Page): void {
    this.queries[page].update((q) => ({ ...q, pills: new Set<string>() }));
  }

  toggleRow(page: Page, key: string): void {
    this.queries[page].update((q) => ({ ...q, rows: toggled(q.rows, key) }));
  }

  clear(page: Page): void {
    this.queries[page].update((q) => ({ ...emptyQuery(q.sort) }));
  }

  private payload(page: Page): LedgerPayload<unknown> | undefined {
    const view = this.view();
    return view ? (page === 'company' ? view.players : page === 'items' ? view.items : view.abilities) : undefined;
  }
}

function toggled<T>(set: ReadonlySet<T>, value: T): ReadonlySet<T> {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
}
