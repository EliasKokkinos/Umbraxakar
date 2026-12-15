import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { GameStore } from '../data/game-store';
import { SeedService } from '../data/seed.service';
import { hasCommanderThisTurn } from '../engine/commanders';
import { seedMorePortals } from '../engine/dm-edits';
import { fmt } from '../shared/format';
import { Icon } from '../shared/icon';

/** Above the map on the field: who commands, the tallies, and opening portals. */
@Component({
  selector: 'ce-field-head',
  imports: [Icon],
  template: `
    @let s = state()!;
    <div class="counter">
      <span>Commander</span>
      @if (commander(); as c) {
        <b>{{ c.name }}</b>
      } @else {
        <b class="missing">Not yet chosen</b>
      }
    </div>
    <div class="counter">
      <span>Civilians lost</span>
      <b class="num" [class.loss]="s.events.civilianDeaths > 0">{{ fmt(s.events.civilianDeaths) }}</b>
    </div>
    <div class="counter">
      <span>Open portals</span>
      <b class="num">{{ openPortals() }}</b>
    </div>
    <div class="counter">
      <span>Treasury</span>
      <b class="num">{{ fmt(s.castle.treasury) }} gp</b>
    </div>

    <span class="spacer"></span>

    <button type="button" [class.primary]="placing()" (click)="placePortal.emit(!placing())">
      <svg [ceIcon]="placing() ? 'close' : 'plus'"></svg>{{ placing() ? 'Cancel placing' : 'Place a portal' }}
    </button>
    <span class="seed">
      <input type="number" class="num" min="1" max="20" aria-label="Portals to seed" [value]="seedCount()" (input)="seedCount.set(+$any($event.target).value)" />
      <button type="button" (click)="seedPortals()">Seed at random</button>
    </span>
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.6rem 1.75rem;
    }
    .missing {
      color: var(--ce-loss);
    }
    .loss {
      color: var(--ce-loss);
    }
    .spacer {
      flex: 1;
    }
    .seed {
      display: inline-flex;

      input {
        width: 3.25rem;
        text-align: center;
        border-radius: var(--radius) 0 0 var(--radius);
        border-right: 0;
      }

      button {
        border-radius: 0 var(--radius) var(--radius) 0;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FieldHead {
  private readonly store = inject(GameStore);
  private readonly seeds = inject(SeedService);

  readonly placing = input(false);
  readonly placePortal = output<boolean>();

  protected readonly fmt = fmt;
  protected readonly state = this.store.state;
  protected readonly commander = computed(() => {
    const s = this.state()!;
    return hasCommanderThisTurn(s) ? (this.seeds.seed()?.commanders.find((c) => c.id === s.commanderId) ?? null) : null;
  });
  protected readonly openPortals = computed(() => this.state()!.events.portals.filter((p) => p.status === 'open').length);
  protected readonly seedCount = signal(3);

  protected seedPortals(): void {
    const n = Math.max(1, Math.min(20, this.seedCount()));
    this.store.act(`Seed ${n} more portal${n === 1 ? '' : 's'}`, (s, r) => seedMorePortals(s, n, r));
  }
}
