import { Injectable, computed, signal } from '@angular/core';
import type { PublishedDossier, PublishedRecord } from '../dossier/audience';
import { EMPTY_QUERY, applyQuery, standingOf, type RosterQuery, type Standing } from '../roster/filtering';

/**
 * The loaded Codex, and the roster query over it.
 *
 * **One payload, chosen at build time.** `assets/npcs.json` is whichever build
 * `npm run build:data` wrote, and it is the only data file `angular.json` copies into a
 * build. The app never fetches both and chooses in the browser: serving the DM payload
 * to a player and hiding it in the client is not hiding it at all.
 *
 * `preview` is the one concession, and it is safe. In a DM build the payload already
 * holds everything legitimately, so the DM can look at the roster the way the players
 * see it — withheld passages hidden, unmet people dropped. In a player build there is
 * nothing to preview and the control does not appear.
 */
@Injectable({ providedIn: 'root' })
export class CodexStore {
  private readonly dossier = signal<PublishedDossier | null>(null);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  readonly query = signal<RosterQuery>(EMPTY_QUERY);
  /** DM builds only: render as the players would see it. */
  readonly preview = signal(false);

  readonly title = computed(() => this.dossier()?.title ?? 'Codex of Edar');
  readonly builtAt = computed(() => this.dossier()?.builtAt ?? '');
  readonly isDmBuild = computed(() => this.dossier()?.audience === 'dm');
  readonly showingPlayerView = computed(() => !this.isDmBuild() || this.preview());

  readonly tiers = computed(() => this.dossier()?.tiers ?? []);

  /** Every record this audience may see, before the roster query narrows it. */
  readonly available = computed<PublishedRecord[]>(() => {
    const all = this.dossier()?.records ?? [];
    return this.showingPlayerView() ? all.filter((r) => r.met) : all;
  });

  readonly visible = computed(() => applyQuery(this.available(), this.query()));

  /** How many records this audience may see in each tier, before the query narrows them. */
  readonly tierCounts = computed(() => countBy(this.available(), (r) => r.tier));

  /** How many records this audience may see in each standing, before the query narrows them. */
  readonly standingCounts = computed(() => countBy(this.available(), standingOf));

  /** Passages this view is not showing, across every record on screen. */
  readonly withheld = computed(() =>
    this.showingPlayerView()
      ? this.available().reduce((sum, r) => sum + this.hiddenIn(r), 0)
      : 0,
  );

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const response = await fetch('assets/npcs.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      this.dossier.set((await response.json()) as PublishedDossier);
    } catch (cause) {
      this.dossier.set(null);
      this.error.set(
        'The roster could not be loaded. Run "npm run build:data" to generate it from the archive.',
      );
      console.error('Codex: assets/npcs.json could not be read.', cause);
    } finally {
      this.loading.set(false);
    }
  }

  byId(id: string): PublishedRecord | undefined {
    return this.dossier()?.records.find((r) => r.id === id);
  }

  /** The passages of a record this view shows. */
  bodyOf(record: PublishedRecord) {
    return this.showingPlayerView() ? record.body.filter((p) => !p.dmOnly) : record.body;
  }

  /** How many passages of a record this view is holding back. */
  hiddenIn(record: PublishedRecord): number {
    return this.showingPlayerView()
      ? record.withheld + record.body.filter((p) => p.dmOnly).length
      : 0;
  }

  patchQuery(change: Partial<RosterQuery>): void {
    this.query.update((q) => ({ ...q, ...change }));
  }

  toggleTier(tier: number): void {
    this.query.update((q) => ({ ...q, tiers: toggled(q.tiers, tier) }));
  }

  toggleStanding(standing: RosterQuery['standings'] extends ReadonlySet<infer S> ? S : never): void {
    this.query.update((q) => ({ ...q, standings: toggled(q.standings, standing) }));
  }

  /** The "All" pill: every standing again. */
  clearStandings(): void {
    this.query.update((q) => ({ ...q, standings: new Set<Standing>() }));
  }

  clearQuery(): void {
    this.query.update((q) => ({ ...EMPTY_QUERY, sort: q.sort }));
  }
}

function toggled<T>(set: ReadonlySet<T>, value: T): ReadonlySet<T> {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
}

function countBy<T, K>(items: readonly T[], key: (item: T) => K): ReadonlyMap<K, number> {
  const counts = new Map<K, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}
