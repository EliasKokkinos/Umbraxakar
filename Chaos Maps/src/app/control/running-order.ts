import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Session, gridStatus } from '../data/session';
import { Icon } from '../shared/icon';

/**
 * The session's running order, down the left of the control screen.
 *
 * One row per scene: what it is, and whether it is prepared, on the TV, missing from the
 * library or still waiting for its grid. Clicking a row, or pressing its number, prepares
 * it; nothing is sent until the DM presses Enter.
 */
@Component({
  selector: 'app-running-order',
  imports: [Icon, RouterLink],
  template: `
    @let s = session();
    <h2 class="panel-title">
      Running order <span class="faint num">{{ s.scenes.length }} {{ s.scenes.length === 1 ? 'scene' : 'scenes' }}</span>
    </h2>
    @if (s.scenes.length === 0) {
      <p class="hint">No scenes yet. Prepare a map, then add it here.</p>
    }
    <ol class="scenes">
      @for (scene of s.scenes; track scene.id; let i = $index) {
        @let grid = status(scene.map);
        <li>
          <button
            type="button"
            class="scene"
            [class.scene--prep]="scene.id === preparedId()"
            [class.scene--air]="scene.id === onAirId()"
            (click)="prepare.emit(i)"
            [attr.aria-current]="scene.id === preparedId() ? 'true' : null"
          >
            <span class="n num">{{ i + 1 }}</span>
            <span class="body">
              <span class="title">{{ scene.title }}</span>
              <span class="tags">
                @if (scene.id === onAirId()) {
                  <span class="tag tag--air">On the TV</span>
                }
                @if (scene.id === preparedId()) {
                  <span class="tag tag--prep">Prepared</span>
                }
                @if (missing().has(scene.id)) {
                  <span class="tag tag--bad">Not in the library</span>
                } @else if (grid.tone !== 'ok') {
                  <span class="tag tag--warn">{{ grid.label }}</span>
                }
                @if (scene.turn !== null && scene.turn !== 0) {
                  <span class="faint num">turned {{ scene.turn }}°</span>
                }
              </span>
            </span>
          </button>
        </li>
      }
    </ol>
    <div class="row actions">
      <button type="button" class="with-icon" (click)="addPrepared.emit()" [disabled]="!canAdd()">
        <app-icon name="plus" /> Add the prepared map
      </button>
      <a routerLink="/sessions" class="with-icon manage"><app-icon name="list" /> Manage</a>
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 0.4rem; }
    .scenes { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; max-height: 38vh; overflow-y: auto; }
    .scene {
      width: 100%;
      display: flex;
      gap: 0.5rem;
      align-items: flex-start;
      text-align: left;
      background: transparent;
      border-color: transparent;
      padding: 0.3rem 0.45rem;
      &:hover { background: var(--cm-surface-2); }
      &--prep { background: var(--cm-accent-soft); border-color: var(--cm-accent); }
      &--air { background: var(--cm-live-soft); border-color: var(--cm-live); }
    }
    .n { color: var(--cm-ink-faint); min-width: 1.1rem; font-size: var(--cm-small); padding-top: 0.1rem; }
    .body { display: flex; flex-direction: column; gap: 0.15rem; min-width: 0; }
    .title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tags { display: flex; flex-wrap: wrap; gap: 0.3rem; align-items: center; font-size: var(--cm-small); }
    .actions { flex-wrap: wrap; button { font-size: var(--cm-small); } }
    .manage { font-size: var(--cm-small); color: var(--cm-ink-dim); margin-left: auto; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunningOrder {
  readonly session = input.required<Session>();
  readonly preparedId = input<string | null>(null);
  readonly onAirId = input<string | null>(null);
  /** Scene ids whose map the library does not have. Empty when there is no library to ask. */
  readonly missing = input<ReadonlySet<string>>(new Set());
  readonly presetKeys = input<ReadonlySet<string>>(new Set());
  readonly canAdd = input(false);

  readonly prepare = output<number>();
  readonly addPrepared = output<void>();

  status(map: { key: string; name: string }) {
    return gridStatus(map, this.presetKeys());
  }
}
