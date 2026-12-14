import { ChangeDetectionStrategy, Component, computed, output, signal } from '@angular/core';
import { actionChips } from '../dice/describe';
import { ABILITIES, Monster, SECTION_TITLES, modifier, signed } from '../dice/monster';
import { parseStatBlock } from '../dice/statblock';
import { Icon } from '../shared/icon';

const PASTE_LIMIT = 200_000;

/**
 * Paste a stat block, see what was read from it, add it. Reads the archive's markdown, the
 * 2014 and the 2024 layouts. What it could not find is listed, so the DM fixes it in the
 * editor rather than at the table.
 */
@Component({
  selector: 'app-statblock-import',
  imports: [Icon],
  template: `
    <div class="dialog-backdrop" (click)="cancelled.emit()">
      <div class="dialog wide" role="dialog" aria-modal="true" aria-labelledby="import-title" (click)="$event.stopPropagation()" (keydown.escape)="cancelled.emit()">
        <h2 id="import-title"><app-icon name="notes" /> Add from a stat block</h2>
        <div class="cols">
          <div class="field">
            <span class="lab">
              Paste it here
              <label class="file-btn mini">
                Open a file
                <input type="file" accept=".md,.txt,text/plain,text/markdown" (change)="openFile($event)" />
              </label>
            </span>
            <textarea
              #box
              class="paste"
              spellcheck="false"
              placeholder="Name, Armor Class, Hit Points, the ability scores, then the actions. Markdown is fine."
              [value]="text()"
              (input)="text.set(box.value.slice(0, limit))"
            ></textarea>
          </div>

          <div class="preview" aria-live="polite">
            @if (!text().trim()) {
              <p class="hint">What is read from the stat block shows here.</p>
            } @else {
              @let m = parsed().monster;
              <h3 class="pname">{{ m.name || 'No name' }}</h3>
              @if (m.meta) {
                <p class="faint">{{ m.meta }}</p>
              }
              <dl class="facts">
                <div><dt>AC</dt><dd>{{ m.ac || '—' }}</dd></div>
                <div><dt>HP</dt><dd>{{ m.hp || '—' }}</dd></div>
                <div><dt>Initiative</dt><dd class="num">{{ signed(m.initiative) }}</dd></div>
                <div><dt>CR</dt><dd>{{ m.cr || '—' }}</dd></div>
              </dl>
              <p class="num scores">
                @for (ab of abilities; track ab) {
                  <span>{{ ab }} {{ m.abilities[ab] }} ({{ signed(modifier(m.abilities[ab])) }})</span>
                }
              </p>
              @for (w of parsed().warnings; track $index) {
                <p class="hint hint--bad"><app-icon name="warn" /> {{ w }}</p>
              }
              <ul class="acts">
                @for (a of m.actions; track a.id) {
                  <li>
                    <b>{{ a.name }}</b> <span class="faint">{{ titles[a.section] }}</span>
                    <span class="num dim">{{ chipsOf(a).join(' · ') }}</span>
                  </li>
                }
              </ul>
              @if (m.notes) {
                <p class="hint">Notes on running it: {{ m.notes.length }} characters.</p>
              }
            }
          </div>
        </div>
        <div class="row">
          <button type="button" class="ghost" (click)="cancelled.emit()">Cancel</button>
          <button type="button" class="btn-primary" [disabled]="!text().trim()" (click)="added.emit(text())">Add to the bestiary</button>
        </div>
      </div>
    </div>
  `,
  styles: `
    .wide { width: min(1100px, 100%); max-height: calc(100vh - 48px); }
    .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; min-height: 0; }
    .lab .file-btn { min-height: 26px; padding: 0 8px; font-size: 12px; }
    .paste { height: min(60vh, 560px); resize: none; font-family: var(--mono); font-size: 12px; line-height: 1.5; }
    .preview { height: min(60vh, 560px) ; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg); }
    .pname { font-size: 16px; }
    .facts { display: grid; grid-template-columns: repeat(4, auto); gap: 6px 16px; margin: 0; justify-content: start; }
    .facts dt { font-size: 11.5px; color: var(--text-3); }
    .facts dd { margin: 0; font-size: 13px; }
    .scores { display: flex; flex-wrap: wrap; gap: 4px 12px; margin: 0; font-size: 12px; color: var(--text-2); text-transform: capitalize; }
    .acts { list-style: none; margin: 4px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
    .acts li { display: flex; flex-wrap: wrap; gap: 2px 8px; align-items: baseline; }
    .acts .dim { font-size: 12px; flex-basis: 100%; }
    .hint--bad { display: flex; gap: 6px; align-items: center; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatblockImport {
  readonly added = output<string>();
  readonly cancelled = output<void>();

  readonly text = signal('');
  readonly limit = PASTE_LIMIT;
  readonly abilities = ABILITIES;
  readonly titles = SECTION_TITLES;
  readonly signed = signed;
  readonly modifier = modifier;

  readonly parsed = computed(() => parseStatBlock(this.text()));

  chipsOf(action: Monster['actions'][number]): string[] {
    return actionChips({ ...this.parsed().monster, id: '', updatedAt: '' }, action);
  }

  async openFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || file.size > PASTE_LIMIT * 4) return;
    this.text.set((await file.text()).slice(0, PASTE_LIMIT));
  }
}
