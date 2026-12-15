import { NgTemplateOutlet } from '@angular/common';
import { Icon } from '../shared/icon';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { ScreenService, TvView } from '../data/screen.service';
import { TableClient } from '../data/table-sync';
import { ProposalAction, TableBattle, TableBond } from '../engine/table-view';
import { BondEffectText, ResourceView, bondEffects } from '../engine/views';
import { fmt } from '../shared/format';
import { HERO_DRAG_TYPE, MapBoard, RESOURCE_DRAG_TYPE } from '../shared/map-board';
import { EventDetail } from './event-detail';
import { ResourceDetail } from './resource-detail';
import { ResourceCard } from './resource-card';
import { RevealStage } from './reveal-stage';
import { ScreenControl } from './screen-control';
import { TableSound } from './table-sound';
import { TvRoundTable } from './table-round-table';
import { TvTreasury } from './table-treasury';

/** Readable from across the room: the whole screen scales from the root size. Portrait is narrower but read from as far. */
const TV_ROOT_FONT = { landscape: '20px', portrait: '22px' } as const;
/** Markers drawn this much larger than on the DM screen. */
const TV_MARKER_SCALE = 1.35;
const BANNER_MS = 5000;

/** A hero in hand, and the group they are held over, if any. */
interface HeldHero {
  name: string;
  group: string | null;
  bond: TableBond | null;
  effects: BondEffectText[];
}

@Component({
  selector: 'ce-table-screen',
  imports: [MapBoard, ResourceCard, RevealStage, EventDetail, ResourceDetail, ScreenControl, TvTreasury, TvRoundTable, NgTemplateOutlet, Icon],
  templateUrl: './table-screen.html',
  styleUrl: './table-screen.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The whole picture is turned and laid out here, so every panel and overlay turns with it.
  host: {
    '[style.width.px]': 'frame().width',
    '[style.height.px]': 'frame().height',
    '[style.transform]': 'frame().transform',
    '[class.portrait]': "frame().orientation === 'portrait'",
    '[class.on-treasury]': "shown() === 'treasury'",
    '[class.on-council]': "shown() === 'table'",
  },
})
export class TableScreen {
  private readonly client = inject(TableClient);
  protected readonly screen = inject(ScreenService);
  /** The view the players chose on the TV. The Treasury opens from the castle strip. */
  protected readonly tvView = signal<TvView>('field');
  /**
   * The view on the screen. The Round Table whenever the DM sits at it: the DM leads that
   * phase from the laptop. Otherwise the Treasury if the players opened it and the DM shows the
   * books, and the field while the reckoning or the turn report holds the stage.
   */
  protected readonly shown = computed<TvView>(() => {
    const v = this.view();
    if (v?.council && !v.reckoning && !v.report) return 'table';
    if (this.tvView() === 'treasury' && v?.ledger && !v.reckoning && !v.report) return 'treasury';
    return 'field';
  });
  /** The shown view's picture on the window: turned, and in its landscape or portrait layout. */
  protected readonly frame = computed(() => this.screen.frame(this.shown()));
  protected readonly screenOpen = signal(false);
  /** The TV views the Screen control lays out. */
  protected readonly tvViews: { view: TvView; name: string }[] = [
    { view: 'field', name: 'The field' },
    { view: 'table', name: 'The Round Table' },
    { view: 'treasury', name: 'The Treasury' },
  ];
  protected readonly sound = inject(TableSound);
  protected readonly markerScale = TV_MARKER_SCALE;

  /** The battle on the stage right now, if one is being revealed. */
  protected readonly staged = signal<TableBattle | null>(null);
  /** Shown briefly when someone takes command. */
  protected readonly banner = signal<{ name: string; impact: { name: string; delta: number }[] } | null>(null);
  private readonly seenBattles = new Set<string>();
  private lastCommander: string | null | undefined = undefined;
  private lastReportTurn: number | null = null;
  private bannerTimer: ReturnType<typeof setTimeout> | undefined;
  protected readonly view = this.client.view;
  protected readonly error = this.client.error;
  protected readonly fmt = fmt;

  protected readonly selectedEventId = signal<string | null>(null);
  protected readonly selectedResourceId = signal<string | null>(null);
  protected readonly castleOpen = signal(false);
  protected readonly castleDropping = signal(false);
  /** The card being dragged, and the event it is over. */
  protected readonly heldId = signal<string | null>(null);
  protected readonly hoverEventId = signal<string | null>(null);
  /** The group a held hero is over. */
  protected readonly hoverGroupId = signal<string | null>(null);

  /** While a card is held over an event: what its chances would be. */
  protected readonly dragOdds = computed(() => {
    const v = this.view();
    const cardId = this.heldId();
    const eventId = this.hoverEventId();
    if (!v || !cardId || !eventId) return null;
    const odds = v.odds.send[eventId]?.[cardId];
    if (!odds) return null;
    const card = v.resources.find((r) => r.id === cardId)?.name ?? '';
    const event = [...v.portals, ...v.temples].find((e) => e.id === eventId)?.name ?? '';
    return { card, event, odds, now: v.odds.current[eventId] ?? null };
  });

  protected readonly selectedEventOdds = computed(() => {
    const id = this.selectedEventId();
    return id ? (this.view()?.odds.current[id] ?? null) : null;
  });

  protected pct(chance: number): string {
    return `${Math.round(chance * 100)}%`;
  }

  /** A hero in hand: they can only join a group, so say so, and over a group say what it would mean. */
  protected readonly heldHero = computed((): HeldHero | null => {
    const v = this.view();
    const r = v?.resources.find((x) => x.id === this.heldId());
    if (!v || !r || r.kind === 'group') return null;
    const group = v.resources.find((g) => g.id === this.hoverGroupId());
    if (!group) return { name: r.name, group: null, bond: null, effects: [] };
    const bond = v.bonds[r.id]?.[group.id] ?? null;
    return { name: r.name, group: group.name, bond, effects: bond ? bondEffects(bond) : [] };
  });

  protected onHeld(id: string | null): void {
    this.heldId.set(id);
    if (!id) this.hoverGroupId.set(null);
    if (!id) this.hoverEventId.set(null);
  }

  constructor() {
    const root = document.documentElement;
    const before = root.style.fontSize;
    effect(() => (root.style.fontSize = TV_ROOT_FONT[this.frame().orientation]));
    inject(DestroyRef).onDestroy(() => {
      root.style.fontSize = before;
      clearTimeout(this.bannerTimer);
    });

    // Each newly revealed battle takes the stage once; the list keeps them all.
    effect(() => {
      const battles = this.view()?.reckoning;
      untracked(() => {
        if (!battles) {
          this.seenBattles.clear();
          this.staged.set(null);
          return;
        }
        const fresh = battles.filter((b) => !this.seenBattles.has(b.eventId));
        fresh.forEach((b) => this.seenBattles.add(b.eventId));
        if (fresh.length) this.staged.set(fresh[fresh.length - 1]);
      });
    });

    // Someone takes command: announce it. Not on first load, which is only catching up.
    effect(() => {
      const view = this.view();
      untracked(() => {
        if (!view) return;
        const c = view.commander;
        const name = c?.name ?? null;
        if (this.lastCommander !== undefined && c && name !== this.lastCommander) {
          this.banner.set({ name: c.name, impact: c.impact });
          this.sound.command();
          clearTimeout(this.bannerTimer);
          this.bannerTimer = setTimeout(() => this.banner.set(null), BANNER_MS);
        }
        this.lastCommander = name;
      });
    });

    // The reckoning and the report take the stage, and hidden books close the Treasury: back to the field.
    effect(() => {
      const v = this.view();
      if (v && (v.reckoning || v.report || !v.ledger)) untracked(() => this.tvView.set('field'));
    });

    // A report with a legendary spawn gets its rumble, once.
    effect(() => {
      const r = this.view()?.report;
      untracked(() => {
        if (r && r.turn !== this.lastReportTurn && r.legendary.length) this.sound.legendary();
        this.lastReportTurn = r?.turn ?? null;
      });
    });
  }

  /** Groups beside heroes; each column runs ready, then in the field, then resting. */
  protected readonly columns = computed(() => {
    const rs = this.view()?.resources.filter((r) => !r.attachedTo) ?? [];
    const byPower = (a: ResourceView, b: ResourceView) => b.power.total - a.power.total;
    const bands = (rows: ResourceView[]) =>
      [
        { label: 'Ready', rows: rows.filter((r) => r.location.kind === 'castle' && !r.status).sort(byPower) },
        { label: 'In the field', rows: rows.filter((r) => r.location.kind === 'event').sort(byPower) },
        { label: 'Resting', rows: rows.filter((r) => r.location.kind === 'castle' && !!r.status).sort(byPower) },
      ].filter((b) => b.rows.length);
    const heroes = rs.filter((r) => r.kind !== 'group');
    const groups = rs.filter((r) => r.kind === 'group');
    // Groups on the left, heroes beside the map: heroes are usually dragged onto groups.
    return [
      { title: 'Groups', count: groups.length, bands: bands(groups) },
      { title: 'Heroes', count: heroes.length, bands: bands(heroes) },
    ];
  });

  protected readonly selectedEvent = computed(() => {
    const v = this.view();
    const id = this.selectedEventId();
    if (!v || !id) return null;
    return v.portals.find((p) => p.id === id) ?? v.temples.find((t) => t.id === id) ?? null;
  });

  protected readonly selectedEventCards = computed(() => {
    const e = this.selectedEvent();
    return e ? (this.view()?.resources.filter((r) => e.assigned.includes(r.id)) ?? []) : [];
  });

  protected readonly selectedResource = computed(() => {
    const id = this.selectedResourceId();
    return this.view()?.resources.find((r) => r.id === id) ?? null;
  });

  /** The heroes riding with the selected group. */
  protected readonly selectedHeroes = computed(() => {
    const r = this.selectedResource();
    return r ? (this.view()?.resources.filter((h) => h.attachedTo === r.id) ?? []) : [];
  });

  /** The group the selected hero rides with. */
  protected readonly selectedHost = computed(() => {
    const id = this.selectedResource()?.attachedTo;
    return id ? (this.view()?.resources.find((g) => g.id === id) ?? null) : null;
  });

  /** Revealed battles, minus the one still on the stage: the list must not spoil the throw. */
  private readonly settled = computed(() => (this.view()?.reckoning ?? []).filter((b) => b.eventId !== this.staged()?.eventId));
  protected readonly latestBattle = computed(() => this.settled().at(-1) ?? null);
  protected readonly earlierBattles = computed(() => this.settled().slice(0, -1).reverse());

  protected regionName(id: string | null): string {
    return this.view()?.map.regions.find((r) => r.id === id)?.name ?? 'the wild lands';
  }

  protected selectEvent(id: string): void {
    this.selectedResourceId.set(null);
    this.selectedEventId.set(this.selectedEventId() === id ? null : id);
  }

  protected inspectResource(id: string): void {
    this.selectedEventId.set(null);
    this.selectedResourceId.set(this.selectedResourceId() === id ? null : id);
  }

  /** A card dropped on an event: bring it home first if it is elsewhere. */
  protected send(resourceId: string, eventId: string): void {
    const r = this.view()?.resources.find((x) => x.id === resourceId);
    if (!r) return;
    if (r.location.kind === 'event') {
      if (r.location.id === eventId) return;
      this.client.send({ kind: 'unassign', hostId: resourceId });
    }
    this.client.send({ kind: 'assign', hostId: resourceId, eventId });
    this.selectedEventId.set(eventId);
  }

  protected attach(heroId: string, hostId: string): void {
    this.client.send({ kind: 'attach', heroId, hostId });
  }

  protected recall(resourceId: string): void {
    this.client.send({ kind: 'unassign', hostId: resourceId });
  }

  protected detach(heroId: string): void {
    this.client.send({ kind: 'detach', heroId });
  }

  // The castle is a drop zone too: dropping a card there calls it home.
  protected onCastleDragOver(ev: DragEvent): void {
    const types = ev.dataTransfer?.types ?? [];
    if (!types.includes(RESOURCE_DRAG_TYPE) && !types.includes(HERO_DRAG_TYPE)) return;
    ev.preventDefault();
    this.castleDropping.set(true);
  }

  protected onCastleDrop(ev: DragEvent): void {
    this.castleDropping.set(false);
    const id = ev.dataTransfer?.getData(RESOURCE_DRAG_TYPE) || ev.dataTransfer?.getData(HERO_DRAG_TYPE);
    if (!id) return;
    ev.preventDefault();
    this.recall(id);
  }

  protected propose(p: { action: ProposalAction; on: boolean }): void {
    this.client.send({ kind: 'propose', ...p });
  }

  protected dismissError(): void {
    this.client.clearError();
  }
}
