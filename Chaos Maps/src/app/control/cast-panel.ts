import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { CastMember } from '../data/session';
import { SessionStore } from '../data/session-store';
import { IMAGE_ACCEPT } from '../data/store';
import { PortraitLayout } from '../data/sync';
import { Icon } from '../shared/icon';

export interface SpotlightRequest {
  member: CastMember;
  layout: PortraitLayout;
  /** Null unless the DM ticked "show the name" for this send. */
  shown: { name: string; line: string } | null;
}

/**
 * The cast: portraits of the people the party meets, and the spotlight.
 *
 * A spotlight goes to the TV at once, because it answers the moment ("this is who is at the
 * door"). The name stays hidden unless the DM ticks it for that send, with the wording they
 * can edit there and then, and the tick clears after every send: a name on the TV is a
 * reveal, and a reveal is never left switched on.
 */
@Component({
  selector: 'app-cast-panel',
  imports: [Icon],
  template: `
    @let chosen = selected();
    @if (chosen) {
      <section class="spot" aria-label="Spotlight">
        <div class="spot__who">
          @if (sessions.imageUrl(chosen.image); as url) {
            <img class="thumb" [src]="url" alt="" />
          }
          <div class="field">
            <label class="check">
              <input type="checkbox" [checked]="showName()" (change)="setShow($any($event.target).checked)" />
              Show the name on the TV
            </label>
            @if (showName()) {
              <input aria-label="Name on the TV" [value]="name()" (input)="name.set($any($event.target).value)" />
              <input aria-label="Line under the name" placeholder="A line under it (optional)" [value]="line()"
                (input)="line.set($any($event.target).value)" />
            } @else {
              <span class="hint">Hidden. The table sees only the face.</span>
            }
          </div>
        </div>
        <div class="row">
          <button type="button" class="btn-primary with-icon" (click)="send('full')"><app-icon name="user" /> Full screen</button>
          <button type="button" class="with-icon" (click)="send('beside')">Beside the map</button>
        </div>
      </section>
    }

    <ul class="people">
      @for (c of ordered(); track c.id) {
        <li>
          <button type="button" class="person" [class.person--on]="c.id === chosen?.id" (click)="choose(c)">
            @if (sessions.imageUrl(c.image); as url) {
              <img class="thumb" [src]="url" alt="" />
            } @else {
              <span class="thumb"></span>
            }
            <span class="name">{{ c.name }}</span>
            @if (c.id === onAirId()) {
              <span class="tag tag--air">On the TV</span>
            }
          </button>
        </li>
      }
    </ul>

    <details class="add">
      <summary>Add someone</summary>
      <form class="field" (submit)="add($event)">
        <input name="name" placeholder="Name (only you see it)" required />
        <input name="line" placeholder="Epithet (optional)" />
        <input name="image" type="file" [accept]="accept" required aria-label="Portrait" />
        <button type="submit">Add to the cast</button>
      </form>
    </details>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 0.55rem; }
    .spot { display: flex; flex-direction: column; gap: 0.45rem; padding: 0.5rem; border: 1px solid var(--cm-accent); border-radius: var(--cm-radius); background: var(--cm-surface-2); }
    .spot__who { display: grid; grid-template-columns: 4.5rem 1fr; gap: 0.5rem; align-items: start; }
    .check { display: flex; gap: 0.35rem; align-items: center; color: var(--cm-ink); }
    .people { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.35rem; }
    .person { width: 100%; display: flex; flex-direction: column; gap: 0.2rem; padding: 0.25rem; background: transparent; }
    .person--on { background: var(--cm-accent-soft); border-color: var(--cm-accent); }
    .name { font-size: var(--cm-small); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; }
    .add summary { cursor: pointer; color: var(--cm-ink-dim); font-size: var(--cm-small); }
    .add form { margin-top: 0.4rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CastPanel {
  readonly sessions = inject(SessionStore);
  readonly cast = input.required<readonly CastMember[]>();
  readonly sessionIds = input<readonly string[]>([]);
  readonly onAirId = input<string | null>(null);
  readonly spotlight = output<SpotlightRequest>();
  readonly added = output<{ name: string; line: string; file: File }>();
  readonly accept = IMAGE_ACCEPT;

  private readonly chosenId = signal<string | null>(null);
  readonly showName = signal(false);
  readonly name = signal('');
  readonly line = signal('');

  readonly selected = computed(() => this.cast().find((c) => c.id === this.chosenId()) ?? null);
  readonly ordered = computed(() => {
    const mine = new Set(this.sessionIds());
    return [...this.cast()].sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)));
  });

  choose(member: CastMember): void {
    this.chosenId.set(member.id);
    this.setShow(false);
  }

  setShow(on: boolean): void {
    this.showName.set(on);
    const member = this.selected();
    if (on && member) {
      this.name.set(member.name);
      this.line.set(member.line);
    }
  }

  send(layout: PortraitLayout): void {
    const member = this.selected();
    if (!member) return;
    this.spotlight.emit({
      member,
      layout,
      shown: this.showName() ? { name: this.name(), line: this.line() } : null,
    });
    this.setShow(false);
  }

  add(event: Event): void {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    const file = data.get('image');
    if (!(file instanceof File) || file.size === 0) return;
    this.added.emit({ name: String(data.get('name') ?? ''), line: String(data.get('line') ?? ''), file });
    form.reset();
  }
}
