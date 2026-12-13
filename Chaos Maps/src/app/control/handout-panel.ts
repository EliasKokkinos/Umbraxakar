import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Handout } from '../data/session';
import { SessionStore } from '../data/session-store';
import { IMAGE_ACCEPT } from '../data/store';
import { Icon } from '../shared/icon';

/**
 * The handout gallery on the control screen.
 *
 * A handout is prepared like a map, into the prepared monitor, and sent with Enter. Its
 * title is for the DM and never reaches the TV. The session's own handouts come first.
 */
@Component({
  selector: 'app-handout-panel',
  imports: [Icon],
  template: `
    <label class="file-btn">
      <app-icon name="upload" /> Add a handout
      <input type="file" [accept]="accept" (change)="pick($event)" />
    </label>
    @if (handouts().length === 0) {
      <p class="hint">Letters, maps of the region, wanted posters: images you show the table full screen.</p>
    }
    <ul class="gallery">
      @for (h of ordered(); track h.id) {
        <li>
          <button
            type="button"
            class="item"
            [class.item--prep]="h.id === preparedId()"
            [class.item--air]="h.id === onAirId()"
            (click)="prepare.emit(h)"
            [title]="h.title"
          >
            @if (sessions.imageUrl(h.image); as url) {
              <img class="thumb" [src]="url" alt="" />
            } @else {
              <span class="thumb"></span>
            }
            <span class="name">{{ h.title }}</span>
            @if (h.id === onAirId()) {
              <span class="tag tag--air">On the TV</span>
            } @else if (inSession().has(h.id)) {
              <span class="faint small">This session</span>
            }
          </button>
        </li>
      }
    </ul>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; }
    .file-btn { align-self: flex-start; min-height: 28px; padding: 0 9px; font-size: 12.5px; }
    .gallery { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .item {
      width: 100%;
      flex-direction: column;
      align-items: stretch;
      gap: 5px;
      padding: 5px;
      text-align: left;
      border-radius: 10px;
      white-space: normal;
      &:hover:not(:disabled) { background: var(--bg-elev); border-color: var(--border-strong); }
      &--prep, &--prep:hover:not(:disabled) { border-color: var(--cm-prep); box-shadow: 0 0 0 1px var(--cm-prep); }
      &--air { border-color: var(--cm-live); }
    }
    .thumb { aspect-ratio: 4 / 3; }
    .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; padding: 0 3px; }
    .small { font-size: 11.5px; padding: 0 3px 2px; }
    .tag { height: 18px; font-size: 11px; align-self: flex-start; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HandoutPanel {
  readonly sessions = inject(SessionStore);
  readonly handouts = input.required<readonly Handout[]>();
  readonly sessionIds = input<readonly string[]>([]);
  readonly preparedId = input<string | null>(null);
  readonly onAirId = input<string | null>(null);
  readonly prepare = output<Handout>();
  readonly upload = output<File>();
  readonly accept = IMAGE_ACCEPT;

  readonly inSession = computed(() => new Set(this.sessionIds()));
  readonly ordered = computed(() => {
    const mine = this.inSession();
    return [...this.handouts()].sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)));
  });

  pick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) this.upload.emit(file);
    input.value = '';
  }
}
