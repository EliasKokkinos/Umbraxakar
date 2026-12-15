import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { GameStore } from '../data/game-store';
import { SeedService } from '../data/seed.service';
import { SessionService } from '../data/session.service';
import { PERSISTENCE, serverWriteError } from '../data/persistence';
import { PortraitStore } from '../data/portrait-store';
import { TableHost } from '../data/table-sync';
import { hasCommanderThisTurn } from '../engine/commanders';
import { dayOfTurn } from '../engine/views';
import { TurnHistory } from './turn-history';
import { ThemeService } from '../data/theme.service';
import { Icon } from '../shared/icon';

export type DmPage = 'council' | 'field' | 'treasury';

@Component({
  selector: 'ce-top-bar',
  imports: [TurnHistory, Icon],
  templateUrl: './top-bar.html',
  styleUrl: './top-bar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'outside($event)', '(document:keydown.escape)': 'menu.set(false)' },
})
export class TopBar {
  protected readonly store = inject(GameStore);
  private readonly session = inject(SessionService);
  protected readonly theme = inject(ThemeService);
  private readonly seeds = inject(SeedService);
  protected readonly table = inject(TableHost);
  private readonly portraits = inject(PortraitStore);
  protected readonly storage = inject(PERSISTENCE);
  protected readonly saveError = serverWriteError;

  readonly resolve = output<void>();
  /** Which page fills the DM screen. */
  readonly page = input<DmPage>('field');
  readonly pageChange = output<DmPage>();

  protected readonly state = this.store.state;
  protected readonly menu = signal(false);
  protected readonly commander = computed(() => {
    const s = this.state()!;
    return hasCommanderThisTurn(s) ? (this.seeds.seed()?.commanders.find((c) => c.id === s.commanderId) ?? null) : null;
  });
  protected readonly day = computed(() => dayOfTurn(this.state()!.events.turn, this.store.rules.events.turn.daysPerTurn));
  protected readonly confirmingNew = signal(false);
  protected outside(ev: MouseEvent): void {
    if (this.menu() && !(ev.target as Element).closest?.('.more')) {
      this.menu.set(false);
      this.confirmingNew.set(false);
    }
  }

  protected newSession(): void {
    this.session.newSession();
    this.confirmingNew.set(false);
  }

  protected save(): void {
    const turn = this.state()!.events.turn;
    const json = this.store.exportSave(`Turn ${turn}`, this.portraits.urls());
    if (!json) return;
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `chaos-engine-turn-${turn}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  protected async load(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) this.session.loadSave(await file.text());
    input.value = '';
  }
}
