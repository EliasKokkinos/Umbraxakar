import { Injectable, inject, signal } from '@angular/core';
import { GridSpec, normaliseSpec } from '../grid/grid';
import { Turn, normaliseTurn } from '../grid/view';
import { MapMeta, mapKey } from './map-source';
import { STORE_PRESETS, idbDelete, idbEntries, idbGet, idbSet } from './storage';
import { DataStore } from './store';
import { mergePresets } from './session';

/**
 * Per-map presets: the grid, and the turn the map is shown at.
 *
 * Aligning a grid to artwork is real work and it should be done once. Every map's grid is
 * stored against that map's identity and restored when it is opened again, including in a
 * later session. The turn lives here too, because a tall map wants its quarter turn every
 * time it is shown.
 *
 * Stored values are run back through `readPreset` on load, so a preset written by an older
 * version — or hand-edited, or truncated — can never produce a broken grid.
 */

export interface MapPreset {
  grid: GridSpec;
  turn: Turn;
}

/** What is written to storage. `v` marks the shape; version 1 was a bare `GridSpec`. */
interface StoredPreset {
  v: 2;
  grid: GridSpec;
  turn: Turn;
}

/**
 * Read a stored preset of either version.
 *
 * Version 1 stored the `GridSpec` itself, so anything without a `grid` field is read as one
 * and given no turn. Both paths go through the normalisers.
 */
export function readPreset(stored: unknown): MapPreset | null {
  if (!stored || typeof stored !== 'object') return null;
  const value = stored as Partial<StoredPreset>;
  if ('grid' in value) {
    return {
      grid: normaliseSpec((value.grid ?? {}) as Partial<GridSpec>),
      turn: normaliseTurn(value.turn),
    };
  }
  return { grid: normaliseSpec(stored as Partial<GridSpec>), turn: 0 };
}

export function writePreset(preset: MapPreset): StoredPreset {
  return { v: 2, grid: normaliseSpec(preset.grid), turn: normaliseTurn(preset.turn) };
}

/**
 * Where presets live follows the `DataStore`: one `presets` document on the Umbrel, or one
 * IndexedDB entry per map in the browser (the original layout, so old grids still load).
 * `keys` lists every map that has a preset, for the running order's "grid set" marks.
 */
@Injectable({ providedIn: 'root' })
export class PresetStore {
  private readonly store = inject(DataStore);
  /** The server document, held in memory once read. Null in browser mode or before loading. */
  private doc: Record<string, unknown> | null = null;
  private loading: Promise<Record<string, unknown>> | null = null;
  readonly keys = signal<ReadonlySet<string>>(new Set());

  constructor() {
    void this.refresh();
    this.store.watch('presets', {
      current: () => this.doc ?? {},
      apply: (value) => {
        this.doc = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
        void this.refresh();
      },
      // The document is held as stored; each preset is read through `readPreset` on use.
      read: (value) => value ?? {},
    });
  }

  /** Re-read every key, for the running order's marks. */
  async refresh(): Promise<void> {
    this.keys.set(new Set(Object.keys(await this.all())));
  }

  private async serverDoc(): Promise<Record<string, unknown>> {
    if (this.doc) return this.doc;
    this.loading ??= this.store.getDoc('presets').then((value) => {
      const doc = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
      this.doc = doc;
      return doc;
    });
    return this.loading;
  }

  private async server(): Promise<boolean> {
    return (await this.store.ready()) === 'server';
  }

  /** Every stored preset, raw, keyed by `mapKey`. */
  async all(): Promise<Record<string, unknown>> {
    if (await this.server()) return { ...(await this.serverDoc()) };
    return this.legacy();
  }

  /** This browser's own presets, whichever mode the app is in. They predate the Umbrel store. */
  async legacy(): Promise<Record<string, unknown>> {
    return Object.fromEntries(await idbEntries(STORE_PRESETS));
  }

  async load(meta: Pick<MapMeta, 'name' | 'size'>): Promise<MapPreset | null> {
    const key = mapKey(meta);
    if (await this.server()) return readPreset((await this.serverDoc())[key]);
    return readPreset(await idbGet<unknown>(STORE_PRESETS, key));
  }

  async save(meta: Pick<MapMeta, 'name' | 'size'>, preset: MapPreset): Promise<void> {
    const key = mapKey(meta);
    if (await this.server()) {
      const doc = { ...(await this.serverDoc()), [key]: writePreset(preset) };
      this.doc = doc;
      await this.store.putDoc('presets', doc);
    } else {
      await idbSet(STORE_PRESETS, key, writePreset(preset));
    }
    this.keys.update((keys) => new Set(keys).add(key));
  }

  async forget(meta: Pick<MapMeta, 'name' | 'size'>): Promise<void> {
    const key = mapKey(meta);
    if (await this.server()) {
      const { [key]: _gone, ...rest } = await this.serverDoc();
      this.doc = rest;
      await this.store.putDoc('presets', rest);
    } else {
      await idbDelete(STORE_PRESETS, key);
    }
    this.keys.update((keys) => {
      const next = new Set(keys);
      next.delete(key);
      return next;
    });
  }

  /** Bring in presets from an export or from this browser. Each is read through `readPreset`. */
  async importMany(incoming: Record<string, unknown>, mode: 'fill' | 'overwrite'): Promise<number> {
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(incoming)) {
      const preset = readPreset(value);
      if (preset) clean[key] = writePreset(preset);
    }
    let added = 0;
    if (await this.server()) {
      const current = await this.serverDoc();
      const merged = mergePresets(current, clean, mode);
      added = Object.keys(merged).filter((k) => merged[k] !== current[k]).length;
      this.doc = merged;
      if (added) await this.store.putDoc('presets', merged);
    } else {
      const current = await this.legacy();
      for (const [key, value] of Object.entries(clean)) {
        if (mode === 'overwrite' || !(key in current)) {
          await idbSet(STORE_PRESETS, key, value);
          added++;
        }
      }
    }
    await this.refresh();
    return added;
  }
}
