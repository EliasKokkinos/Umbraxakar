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
    :host { display: flex; flex-direction: column; gap: 0.5rem; }
    .gallery { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.4rem; }
    .item {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      padding: 0.3rem;
      text-align: left;
      background: transparent;
      &--prep { background: var(--cm-accent-soft); border-color: var(--cm-accent); }
      &--air { border-color: var(--cm-live); }
    }
    .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--cm-small); }
    .small { font-size: 0.8rem; }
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
