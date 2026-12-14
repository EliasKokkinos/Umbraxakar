import { Injectable, computed, inject, signal } from '@angular/core';
import { DataStore } from './store';
import { newId } from './session';
import { Bestiary, Monster, PartyMember, readBestiary, readMonster } from '../dice/monster';
import { parseStatBlock } from '../dice/statblock';

const SAVE_DELAY_MS = 600;

export const BESTIARY_FORMAT = 'chaos-maps-bestiary';
export const BESTIARY_EXTENSION = '.chaosbestiary.json';

/** An exported bestiary: monsters and party, for another browser or as a backup. */
export interface BestiaryFile extends Bestiary {
  format: typeof BESTIARY_FORMAT;
  v: 1;
  exportedAt: string;
}

/** Read an export file. Null if it is not one; every monster in it goes through the reader. */
export function readBestiaryFile(value: unknown): Bestiary | null {
  if (!value || typeof value !== 'object' || (value as Record<string, unknown>)['format'] !== BESTIARY_FORMAT) return null;
  return readBestiary(value);
}

/**
 * The monsters and bosses the DM has ready, and the party's names for the initiative order.
 *
 * One `bestiary` document, kept where the sessions are: on the Umbrel when it has a data
 * folder, in this browser otherwise. Edits are saved after a short pause, because the editor
 * changes a number per keystroke. Like every document it is read back through its reader.
 */
@Injectable({ providedIn: 'root' })
export class BestiaryStore {
  private readonly store = inject(DataStore);

  readonly monsters = signal<Monster[]>([]);
  readonly party = signal<PartyMember[]>([]);
  readonly loaded = signal(false);
  readonly sorted = computed(() => [...this.monsters()].sort((a, b) => a.name.localeCompare(b.name)));

  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    void this.load();
    // A monster added by the bridge, or on another laptop, shows up here within seconds.
    this.store.watch('bestiary', { current: () => this.snapshot(), apply: (value) => this.take(value), read: readBestiary });
  }

  async load(): Promise<void> {
    this.take(await this.store.getDoc('bestiary'));
    this.loaded.set(true);
  }

  private take(value: unknown): void {
    const doc = readBestiary(value);
    this.monsters.set(doc.monsters);
    this.party.set(doc.party);
  }

  byId(id: string | null): Monster | null {
    return id ? (this.monsters().find((m) => m.id === id) ?? null) : null;
  }

  /** A new monster from a pasted stat block. Returns it with what the reader could not place. */
  importText(text: string): { monster: Monster; warnings: string[] } {
    const parsed = parseStatBlock(text);
    const monster = readMonster({ ...parsed.monster, name: parsed.monster.name || 'Unnamed monster', id: newId(), updatedAt: new Date().toISOString() })!;
    this.monsters.update((all) => [...all, monster]);
    this.saveSoon();
    return { monster, warnings: parsed.warnings };
  }

  add(monster: Monster): void {
    this.monsters.update((all) => [...all, monster]);
    this.saveSoon();
  }

  /** Replace a monster with an edited copy. It goes through the reader, so an edit cannot break it. */
  update(id: string, edit: (m: Monster) => Monster): void {
    this.monsters.update((all) =>
      all.map((m) => {
        if (m.id !== id) return m;
        const next = readMonster({ ...edit(m), id, updatedAt: new Date().toISOString() });
        return next ?? m;
      }),
    );
    this.saveSoon();
  }

  duplicate(id: string): Monster | null {
    const m = this.byId(id);
    if (!m) return null;
    const copy: Monster = { ...structuredClone(m), id: newId(), name: `${m.name} (copy)`, updatedAt: new Date().toISOString() };
    this.add(copy);
    return copy;
  }

  remove(id: string): void {
    this.monsters.update((all) => all.filter((m) => m.id !== id));
    this.saveSoon();
  }

  setParty(names: readonly string[]): void {
    const existing = new Map(this.party().map((p) => [p.name.toLowerCase(), p]));
    const party = names
      .map((n) => n.trim())
      .filter((n, i, all) => n && all.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i)
      .map((name) => existing.get(name.toLowerCase()) ?? { id: newId(), name });
    this.party.set(party.slice(0, 20));
    this.saveSoon();
  }

  /** Bring in monsters and party names from an export file; the same id is replaced. */
  merge(incoming: Bestiary): number {
    const ids = new Set(incoming.monsters.map((m) => m.id));
    this.monsters.update((all) => [...all.filter((m) => !ids.has(m.id)), ...incoming.monsters]);
    if (incoming.party.length) {
      const names = new Set(this.party().map((p) => p.name.toLowerCase()));
      this.party.update((all) => [...all, ...incoming.party.filter((p) => !names.has(p.name.toLowerCase()))].slice(0, 20));
    }
    this.flush();
    return incoming.monsters.length;
  }

  exportFile(ids?: readonly string[]): BestiaryFile {
    const monsters = ids ? this.monsters().filter((m) => ids.includes(m.id)) : this.monsters();
    return { format: BESTIARY_FORMAT, v: 1, exportedAt: new Date().toISOString(), monsters, party: ids ? [] : this.party() };
  }

  snapshot(): Bestiary {
    return { monsters: this.monsters(), party: this.party() };
  }

  private saveSoon(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), SAVE_DELAY_MS);
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    void this.store.putDoc('bestiary', this.snapshot());
  }
}
