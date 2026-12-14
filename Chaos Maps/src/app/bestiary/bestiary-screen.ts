import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BESTIARY_EXTENSION, BestiaryStore, readBestiaryFile } from '../data/bestiary-store';
import { newId } from '../data/session';
import { downloadBundle } from '../data/session-store';
import { DataStore } from '../data/store';
import { ThemeService } from '../data/theme';
import { Monster, blankMonster } from '../dice/monster';
import { Icon } from '../shared/icon';
import { KeyPrompt } from '../shared/key-prompt';
import { MonsterEditor } from './monster-editor';
import { StatblockImport } from './statblock-import';

/**
 * The monsters and bosses, prepared before game night: pasted from a stat block, checked,
 * corrected. And the party's names, for the initiative order. Nothing here touches the TV.
 */
@Component({
  selector: 'app-bestiary-screen',
  imports: [Icon, KeyPrompt, RouterLink, MonsterEditor, StatblockImport],
  templateUrl: './bestiary-screen.html',
  styleUrl: './bestiary-screen.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BestiaryScreen {
  readonly bestiary = inject(BestiaryStore);
  readonly store = inject(DataStore);
  readonly theme = inject(ThemeService);

  readonly query = signal('');
  readonly chosenId = signal<string | null>(null);
  readonly importing = signal(false);
  readonly message = signal<string | null>(null);
  readonly keyDismissed = signal(false);

  readonly listed = computed(() => {
    const q = this.query().trim().toLowerCase();
    const all = this.bestiary.sorted();
    return q ? all.filter((m) => m.name.toLowerCase().includes(q) || m.meta.toLowerCase().includes(q)) : all;
  });

  readonly selected = computed(() => this.bestiary.byId(this.chosenId()) ?? this.bestiary.sorted()[0] ?? null);
  readonly partyText = computed(() => this.bestiary.party().map((p) => p.name).join('\n'));

  readonly savedLine = computed(() => {
    if (this.store.error()) return this.store.error()!;
    const where = this.store.mode() === 'server' ? 'Saved on the Umbrel' : 'Saved in this browser';
    const at = this.store.lastSaved();
    return at ? `${where}, ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : where;
  });

  constructor() {
    // Opened directly (a bookmark, a reload), the page still carries index.html's dark default.
    this.theme.start();
    // The monster on screen stays on screen. Without this, a monster added by the bridge or
    // another laptop that sorts first would take the editor over in the middle of an edit.
    effect(() => {
      const shown = this.selected();
      if (shown && untracked(this.chosenId) !== shown.id) this.chosenId.set(shown.id);
    });
  }

  choose(m: Monster): void {
    this.chosenId.set(m.id);
  }

  newBlank(): void {
    const m = blankMonster(newId(), 'New monster', new Date());
    this.bestiary.add(m);
    this.chosenId.set(m.id);
  }

  fromText(text: string): void {
    const { monster, warnings } = this.bestiary.importText(text);
    this.importing.set(false);
    this.chosenId.set(monster.id);
    this.message.set(warnings.length ? `Added ${monster.name}. Check it: ${warnings.join(' ')}` : `Added ${monster.name}.`);
  }

  edit(m: Monster): void {
    this.bestiary.update(m.id, () => m);
  }

  duplicate(m: Monster): void {
    const copy = this.bestiary.duplicate(m.id);
    if (copy) this.chosenId.set(copy.id);
  }

  remove(m: Monster): void {
    this.bestiary.remove(m.id);
    this.chosenId.set(null);
    this.message.set(`Deleted ${m.name}.`);
  }

  setParty(event: Event): void {
    this.bestiary.setParty((event.target as HTMLTextAreaElement).value.split('\n'));
  }

  exportAll(): void {
    this.bestiary.flush();
    downloadBundle(this.bestiary.exportFile(), `bestiary-${new Date().toISOString().slice(0, 10)}${BESTIARY_EXTENSION}`);
  }

  async importFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      // handled below
    }
    const incoming = readBestiaryFile(parsed);
    if (!incoming) {
      this.message.set('That file is not a Chaos Maps bestiary.');
      return;
    }
    const n = this.bestiary.merge(incoming);
    this.message.set(`Brought in ${n} monsters.`);
  }

  unlocked(): void {
    void this.bestiary.load();
  }
}
