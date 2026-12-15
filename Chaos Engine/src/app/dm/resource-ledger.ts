import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { GameStore } from '../data/game-store';
import { ResourceView, resourceView } from '../engine/views';
import { MoraleMarks } from '../shared/morale-marks';
import { Icon } from '../shared/icon';
import { PortraitStore } from '../data/portrait-store';
import { factionHue, monogram } from '../table/resource-card';

interface Band {
  title: string;
  rows: ResourceView[];
}

/** Groups apart from heroes, each split by where they stand. */
interface Section {
  kind: 'groups' | 'heroes';
  title: string;
  count: number;
  bands: Band[];
  /** Heroes riding with a group are listed under it, in the groups block. */
  withGroups?: number;
}

/** Every resource, as a ledger: who is home, who is in the field, who cannot be called. */
@Component({
  selector: 'ce-resource-ledger',
  imports: [MoraleMarks, Icon],
  templateUrl: './resource-ledger.html',
  styleUrl: './resource-ledger.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResourceLedger {
  private readonly store = inject(GameStore);
  readonly selectedId = input<string | null>(null);
  readonly select = output<string>();
  /** The DM wants to bring a new hero or group into the game. */
  readonly create = output<void>();

  protected readonly portraits = inject(PortraitStore);
  protected readonly filter = signal('');
  /** Groups or heroes; a search shows both. */
  protected readonly tab = signal<Section['kind']>('groups');
  protected readonly hue = factionHue;
  protected readonly initials = monogram;

  private readonly views = computed(() => {
    const s = this.store.state()!;
    return s.resources.map((r) => resourceView(s, r, this.store.rules));
  });

  /** Attached heroes are listed under their card, not on their own. */
  protected readonly attachedNames = computed(() => {
    const byHost = new Map<string, ResourceView[]>();
    for (const v of this.views()) {
      if (v.attachedTo) byHost.set(v.attachedTo, [...(byHost.get(v.attachedTo) ?? []), v]);
    }
    return byHost;
  });

  protected readonly sections = computed<Section[]>(() => {
    const q = this.filter().trim().toLowerCase();
    const rows = this.views().filter(
      (v) => !v.attachedTo && (!q || v.name.toLowerCase().includes(q) || v.faction.toLowerCase().includes(q)),
    );
    const unavailable = (v: ResourceView) => v.locked || v.status === 'Fallen?';
    const bands = (list: ResourceView[]): Band[] =>
      [
        { title: 'In the field', rows: list.filter((v) => !unavailable(v) && v.location.kind === 'event') },
        { title: 'At the castle', rows: list.filter((v) => !unavailable(v) && v.location.kind === 'castle') },
        { title: 'Unavailable', rows: list.filter(unavailable) },
      ].filter((b) => b.rows.length);
    const groups = rows.filter((v) => v.kind === 'group');
    // Avatars stand with the heroes: they too ride with a group.
    const heroes = rows.filter((v) => v.kind !== 'group');
    return [
      { kind: 'groups' as const, title: 'Groups', count: groups.length, bands: bands(groups) },
      {
        kind: 'heroes' as const,
        title: 'Heroes',
        count: heroes.length,
        bands: bands(heroes),
        withGroups: q ? 0 : this.views().filter((v) => v.kind !== 'group' && v.attachedTo).length,
      },
    ].filter((s) => s.count || s.withGroups);
  });

  /** The tab in force, or the one that still has rows. */
  protected readonly shown = computed(() => {
    const kinds = this.sections().map((x) => x.kind);
    return kinds.includes(this.tab()) ? this.tab() : (kinds[0] ?? 'groups');
  });

  protected strength(v: ResourceView): string {
    return v.kind === 'group' ? `${v.number! - v.injured!}/${v.maxNumber}` : v.kind === 'avatar' ? `Avatar, ${v.faction}` : v.faction;
  }
}
