import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { ScreenService, TvView } from '../data/screen.service';
import { LAYOUTS, Layout, TURNS, TURN_NAMES, Turn } from '../shared/turn';

const LAYOUT_NAMES: Record<Layout, string> = { auto: 'Auto', landscape: 'Landscape', portrait: 'Portrait' };

/**
 * The TV's Screen control: turn the whole picture, and choose each view's layout. Opened from
 * the Screen button beside Sound. Display preferences of this browser, never part of the game.
 */
@Component({
  selector: 'ce-screen-control',
  template: `
    <h2>Screen</h2>
    <button type="button" class="close" aria-label="Close" (click)="close.emit()">×</button>

    <section aria-labelledby="turn-head">
      <h3 id="turn-head">Turn the picture</h3>
      <div class="turns" role="group" aria-labelledby="turn-head">
        @for (t of turns; track t) {
          <button type="button" [class.on]="screen.turn() === t" [attr.aria-pressed]="screen.turn() === t" (click)="screen.setTurn(t)">
            <!-- A small screen; the brass bar marks the top of the picture. -->
            <svg viewBox="-24 -24 48 48" aria-hidden="true">
              <g [attr.transform]="'rotate(' + t + ')'">
                <rect x="-18" y="-11" width="36" height="22" rx="2" />
                <path d="M -8 -7 H 8" class="up" />
              </g>
            </svg>
            <span>{{ turnNames[t] }}</span>
          </button>
        }
      </div>
      <p class="hint">Turn it a quarter when the TV hangs on its side; upside down when it lies flat and the players sit across from you.</p>
    </section>

    <section aria-labelledby="layout-head">
      <h3 id="layout-head">Layout of each view</h3>
      @for (v of rows(); track v.view) {
        <div class="layout-row">
          <span class="view">{{ v.name }}</span>
          <div class="segmented" role="group" [attr.aria-label]="'Layout of ' + v.name">
            @for (l of layouts; track l) {
              <button type="button" [class.on]="v.layout === l" [attr.aria-pressed]="v.layout === l" (click)="screen.setLayout(v.view, l)">
                {{ layoutNames[l] }}
              </button>
            }
          </div>
          <span class="now">{{ v.layout === 'auto' ? 'now ' + v.shown : v.letterboxed ? 'with bars' : '' }}</span>
        </div>
      }
      <p class="hint">Auto follows the screen's shape after turning.</p>
    </section>

    <p class="kept">Kept in this browser. Not part of the game, its saves or undo.</p>
  `,
  styleUrl: './screen-control.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScreenControl {
  protected readonly screen = inject(ScreenService);
  /** The views this TV has, with their names. */
  readonly views = input.required<{ view: TvView; name: string }[]>();
  readonly close = output<void>();

  protected readonly turns: readonly Turn[] = TURNS;
  protected readonly turnNames = TURN_NAMES;
  protected readonly layouts: readonly Layout[] = LAYOUTS;
  protected readonly layoutNames = LAYOUT_NAMES;

  protected readonly rows = computed(() =>
    this.views().map(({ view, name }) => ({
      view,
      name,
      layout: this.screen.layouts()[view],
      shown: this.screen.orientation(view),
      letterboxed: this.screen.frame(view).letterboxed,
    })),
  );
}
