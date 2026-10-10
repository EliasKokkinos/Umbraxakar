import { Injectable } from '@angular/core';
import { GridSpec, normaliseSpec } from '../grid/grid';
import { MapMeta, mapKey } from './map-source';
import { STORE_PRESETS, idbDelete, idbGet, idbSet } from './storage';

/**
 * Per-map grid presets.
 *
 * Aligning a grid to artwork is real work and it should be done once. Every map's grid is
 * stored against that map's identity and restored when it is opened again, including in a
 * later session.
 *
 * Stored specs are run back through `normaliseSpec` on load, so a preset written by an
 * older version — or hand-edited, or truncated — can never produce a broken grid.
 */
@Injectable({ providedIn: 'root' })
export class PresetStore {
  async load(meta: Pick<MapMeta, 'name' | 'size'>): Promise<GridSpec | null> {
    const stored = await idbGet<Partial<GridSpec>>(STORE_PRESETS, mapKey(meta));
    return stored ? normaliseSpec(stored) : null;
  }

  async save(meta: Pick<MapMeta, 'name' | 'size'>, spec: GridSpec): Promise<void> {
    await idbSet(STORE_PRESETS, mapKey(meta), normaliseSpec(spec));
  }

  async forget(meta: Pick<MapMeta, 'name' | 'size'>): Promise<void> {
    await idbDelete(STORE_PRESETS, mapKey(meta));
  }
}
