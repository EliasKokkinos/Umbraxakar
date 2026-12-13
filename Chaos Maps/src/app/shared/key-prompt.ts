import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { DataStore } from '../data/store';
import { Icon } from './icon';

/**
 * Asks for the DM key, once per browser.
 *
 * Shown only when the Umbrel keeps the data and has refused this browser's key (or it has
 * none yet). The key is remembered in this browser's localStorage. The TV never needs it.
 */
@Component({
  selector: 'app-key-prompt',
  imports: [Icon],
  template: `
    <div class="dialog-backdrop">
      <form class="dialog" role="dialog" aria-modal="true" aria-labelledby="key-title" (submit)="unlock($event)">
        <h2 id="key-title"><span class="brand-mark key"><app-icon name="key" /></span>The DM key</h2>
        <p class="dim">
          This Umbrel keeps your sessions, notes and portraits behind a key, so a player on the
          same network cannot read them. Enter it once and this browser will remember it.
        </p>
        <label class="field">
          DM key
          <input #key type="password" autocomplete="current-password" required autofocus />
        </label>
        @if (wrong()) {
          <p class="hint hint--bad" role="alert">The Umbrel did not accept that key.</p>
        }
        <p class="hint">
          It is in the app's data folder on the Umbrel, in a file called <code>dm-key</code>,
          unless a DM_KEY was set for the app.
        </p>
        <div class="row">
          <button type="button" class="ghost" (click)="later.emit()">Not now</button>
          <button type="submit" class="btn-primary" [disabled]="busy()">Unlock</button>
        </div>
      </form>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KeyPrompt {
  private readonly store = inject(DataStore);
  readonly unlocked = output<void>();
  readonly later = output<void>();
  readonly wrong = signal(false);
  readonly busy = signal(false);

  async unlock(event: Event): Promise<void> {
    event.preventDefault();
    const input = (event.target as HTMLFormElement).querySelector('input');
    this.busy.set(true);
    const ok = await this.store.setKey(input?.value ?? '');
    this.busy.set(false);
    this.wrong.set(!ok);
    if (ok) this.unlocked.emit();
  }
}
