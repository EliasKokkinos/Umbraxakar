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
            <span class="title">{{ scene.title }}</span>
            <span class="tags">
              @if (scene.turn !== null && scene.turn !== 0) {
                <span class="faint num turned">{{ scene.turn }}°</span>
              }
              @if (scene.id === onAirId()) {
                <span class="tag tag--air">On the TV</span>
              }
              @if (scene.id === preparedId()) {
                <span class="tag tag--prep">Prepared</span>
              }
              @if (missing().has(scene.id)) {
                <span class="tag tag--bad"><app-icon name="warn" /> Not in the library</span>
              } @else if (grid.tone !== 'ok') {
                <span class="tag tag--warn">{{ grid.label }}</span>
              }
            </span>
          </button>
        </li>
      }
    </ol>
    <div class="row actions">
      <button type="button" class="with-icon ghost mini" (click)="addPrepared.emit()" [disabled]="!canAdd()">
        <app-icon name="plus" /> Add the prepared map
      </button>
      <a routerLink="/sessions" class="with-icon manage"><app-icon name="list" /> Manage</a>
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; }
    .panel-title { padding: 2px 8px 0; }
    .hint { padding: 0 8px; }
    .scenes { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 1px; max-height: 38vh; overflow-y: auto; }
    .scene {
      position: relative;
      width: 100%;
      min-height: 34px;
      display: grid;
      grid-template-columns: 16px minmax(6.5rem, 1fr) auto;
      align-items: center;
      gap: 8px;
      padding: 5px 8px;
      text-align: left;
      background: transparent;
      border-color: transparent;
      border-radius: 6px;
      color: var(--text-2);
      font-size: 13.5px;
      &:hover:not(:disabled) { background: var(--bg-hover); color: var(--text); }
      &--air { color: var(--text); }
      &--prep, &--prep:hover:not(:disabled) { background: var(--cm-prep-bg); color: var(--text); }
      &--prep::before { content: ''; position: absolute; left: 0; top: 7px; bottom: 7px; width: 2px; border-radius: 2px; background: var(--cm-prep); }
      &--prep .n { color: var(--cm-prep); }
    }
    .n { width: 16px; text-align: right; color: var(--text-3); font-size: 12px; flex: none; }
    .title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tags { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 4px; }
    .turned { font-size: 12px; font-weight: 400; }
    .actions { padding: 0 2px; gap: 2px; }
    .manage { font-size: 12.5px; color: var(--text-3); margin-left: auto; text-decoration: none; padding: 0 6px; white-space: nowrap; }
    .manage:hover { color: var(--text); }
    @media (max-width: 1440px) { .manage app-icon { display: none; } }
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
