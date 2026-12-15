import { TableProposals } from './table-proposals';
import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { GameStore } from '../data/game-store';
import { facilityLevel, facilityValue, healSlots, upgradeFacility } from '../engine/castle';
import { ledgerTotals } from '../engine/ledger';
import { castleWork } from '../engine/views';
import { delta, fmt } from '../shared/format';
import { Icon } from '../shared/icon';

/** The castle strip: facilities, slots and work in progress. Gold, wages and hires are on the Treasury page. */
@Component({
  selector: 'ce-castle-panel',
  templateUrl: './castle-panel.html',
  styleUrl: './castle-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TableProposals, Icon],
})
export class CastlePanel {
  protected readonly store = inject(GameStore);
  protected readonly fmt = fmt;

  readonly openTreasury = output<void>();

  protected readonly castle = computed(() => this.store.state()!.castle);
  protected readonly net = computed(() => delta(ledgerTotals(this.castle().ledger).net));
  private readonly rules = computed(() => this.store.rules);

  protected readonly facilities = computed(() => {
    const s = this.store.state()!;
    const r = this.rules();
    return r.castle.facilities.map((f) => {
      const level = facilityLevel(s, f.id);
      const building = s.castle.projects.find((p) => p.kind === 'upgrade' && p.facilityId === f.id);
      return {
        id: f.id,
        name: f.name,
        level,
        building: building?.kind === 'upgrade' ? building.turnsLeft : null,
        cost: level < 3 ? r.castle.upgrade.costs[String(level + 1)] : null,
      };
    });
  });

  protected readonly slots = computed(() => {
    const s = this.store.state()!;
    const r = this.rules();
    return {
      healing: `${s.castle.treatments.length} of ${healSlots(s, r)}`,
      training: `${s.castle.training.length} of ${facilityValue(s, r, 'training-grounds', 'trainSlots')}`,
      casks: `${s.castle.casksServed} of ${facilityValue(s, r, 'winery', 'casksPerTurn')}`,
    };
  });

  /** Work in progress, in words. */
  protected readonly projects = computed(() => castleWork(this.store.state()!, this.rules()));

  protected upgrade(id: string, name: string): void {
    this.store.act(`Upgrade the ${name}`, (s, r) => upgradeFacility(s, id, r));
  }
}
