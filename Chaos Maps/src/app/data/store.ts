import { Injectable, signal } from '@angular/core';
import { STORE_DOCS, STORE_MEDIA, idbDelete, idbGet, idbSet } from './storage';
import { MAP_ID, isMediaId } from './session';
import { mergeDocs, same } from './merge';

/**
 * Where sessions, presets and images are kept.
 *
 * When the app is served by `tools/serve.mjs` with `DATA_DIR` set (the Umbrel), everything
 * goes to the server, so every browser and every address for the same box sees the same
 * sessions. Otherwise (the dev server, or the static server without a data folder) it all
 * stays in this browser's IndexedDB, as it always has. The choice is made once, from
 * `/api/health`, and the rest of the app does not care which it got.
 *
 * Map files are never stored either way.
 *
 * On the server every document has a revision. Writes carry the revision they were made from
 * (`If-Match`), and a store that `watch`es a document hears about changes made elsewhere —
 * the bridge in `tools/bridge`, or another laptop — within a few seconds. A write that
 * crosses one is three-way merged (`merge.ts`) and written again, so neither side loses.
 *
 * A store sees a document through its readers, which drop what this build does not know (a
 * field added later, or by the bridge). Those fields are not this window's to remove: every
 * merge is made against the base *as this build reads it*, and every write lays this
 * window's changes over the document as the server holds it, so what it cannot read it
 * carries through untouched. A window that changed nothing never writes.
 */

export type StoreMode = 'pending' | 'server' | 'browser';
export type DocName = 'sessions' | 'presets' | 'cast' | 'handouts' | 'bestiary';

export const KEY_HEADER = 'x-chaos-maps-key';

/** How often the server is asked whether a document changed elsewhere. */
export const WATCH_MS = 4000;

/**
 * A store's side of a watched document: what it holds now, how to take a new value, and how
 * it reads a stored one (its readers), so `current()` can be compared like with like.
 */
export interface DocWatcher {
  current(): unknown;
  apply(value: unknown): void;
  read(value: unknown): unknown;
}

interface Base {
  rev: string | null;
  value: unknown;
}
export const KEY_STORAGE = 'chaos-maps.dm-key';

const IMAGE_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

/** Images the gallery and the cast accept, and their size cap. The server enforces both too. */
export const IMAGE_ACCEPT = Object.keys(IMAGE_EXT).join(',');
export const IMAGE_LIMIT = 25 * 1024 * 1024;

/** Why an image cannot be kept, or null if it can. */
export function imageProblem(file: Blob): string | null {
  if (!IMAGE_EXT[file.type]) return 'Only PNG, JPEG, WebP, GIF and AVIF images can be added.';
  if (file.size > IMAGE_LIMIT) return 'That image is over 25 MB.';
  return null;
}

function readStoredKey(): string {
  try {
    return localStorage.getItem(KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

@Injectable({ providedIn: 'root' })
export class DataStore {
  readonly mode = signal<StoreMode>('pending');
  /** The server refused the key: the control screen asks for it once. */
  readonly needsKey = signal(false);
  readonly lastSaved = signal<Date | null>(null);
  readonly error = signal<string | null>(null);

  /** The last document changed by someone else, for a quiet note on screen. */
  readonly outside = signal<{ name: DocName; at: Date } | null>(null);

  private key = readStoredKey();
  /** What the server last held, per document: the base of the next write and merge. */
  private readonly bases = new Map<DocName, Base>();
  private readonly watchers = new Map<DocName, DocWatcher>();
  private readonly queues = new Map<DocName, Promise<unknown>>();
  private readonly pending = new Map<DocName, number>();
  private watching = false;
  private polling = false;
  private readonly media = new Map<string, Promise<Blob | null>>();
  private readonly started: Promise<StoreMode>;

  constructor() {
    this.started = this.detect();
  }

  ready(): Promise<StoreMode> {
    return this.started;
  }

  private async detect(): Promise<StoreMode> {
    let mode: StoreMode = 'browser';
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      const body = (await res.json()) as { app?: unknown; storage?: unknown };
      if (res.ok && body.app === 'chaos-maps' && body.storage === 'server') mode = 'server';
    } catch {
      // The dev server answers with the HTML shell, which is not JSON: browser storage.
    }
    this.mode.set(mode);
    if (mode === 'server' && !(await this.checkKey())) this.needsKey.set(true);
    return mode;
  }

  /** Remember a key typed by the DM, and say whether the server accepts it. */
  async setKey(key: string): Promise<boolean> {
    this.key = key.trim();
    const ok = await this.checkKey();
    if (ok) {
      try {
        localStorage.setItem(KEY_STORAGE, this.key);
      } catch {
        // Not remembered, but it works for this visit.
      }
    }
    this.needsKey.set(!ok);
    return ok;
  }

  private async checkKey(): Promise<boolean> {
    if (!this.key) return false;
    try {
      const res = await fetch('/api/auth', { headers: { [KEY_HEADER]: this.key }, cache: 'no-store' });
      return res.status === 204;
    } catch {
      return false;
    }
  }

  private async api(path: string, init: RequestInit = {}, quiet = false): Promise<Response | null> {
    try {
      const res = await fetch(path, {
        ...init,
        cache: 'no-store',
        headers: { ...(init.headers as Record<string, string>), [KEY_HEADER]: this.key },
      });
      if (res.status === 401) {
        this.needsKey.set(true);
        return null;
      }
      return res;
    } catch {
      if (!quiet) this.error.set('The Umbrel did not answer. Changes are not being saved.');
      return null;
    }
  }

  async getDoc(name: DocName): Promise<unknown> {
    if ((await this.ready()) === 'browser') return idbGet<unknown>(STORE_DOCS, name);
    return (await this.fetchDoc(name))?.value ?? null;
  }

  /** Read a document from the server and remember it as the base. Undefined if it failed. */
  private async fetchDoc(name: DocName, quiet = false): Promise<Base | undefined> {
    const res = await this.api(`/api/data/${name}`, {}, quiet);
    if (!res?.ok) return undefined;
    try {
      const base: Base = { rev: readEtag(res.headers.get('etag')), value: await res.json() };
      this.bases.set(name, base);
      return base;
    } catch {
      return undefined;
    }
  }

  /**
   * Hear about a document changing elsewhere. The watcher's `apply` gets the merge of its own
   * unsaved state with the change, never a bare overwrite. Server mode only.
   */
  watch(name: DocName, watcher: DocWatcher): void {
    this.watchers.set(name, watcher);
    if (this.watching) return;
    this.watching = true;
    void this.ready().then((mode) => {
      if (mode !== 'server' || typeof window === 'undefined') return;
      setInterval(() => void this.poll(), WATCH_MS);
      document.addEventListener('visibilitychange', () => void this.poll());
      window.addEventListener('focus', () => void this.poll());
    });
  }

  private async poll(): Promise<void> {
    if (this.polling || document.hidden || this.needsKey() || !this.key) return;
    this.polling = true;
    try {
      const res = await this.api('/api/revisions', {}, true);
      if (!res?.ok) return;
      const { revisions } = (await res.json()) as { revisions?: Record<string, unknown> };
      for (const [name, watcher] of this.watchers) {
        const old = this.bases.get(name);
        const rev = revisions?.[name];
        if (!old || typeof rev !== 'string' || rev === (old.rev ?? 'none') || this.busy(name)) continue;
        const theirs = await this.fetchDoc(name, true);
        // A write of ours that started meanwhile merges against the new base itself.
        if (!theirs || this.busy(name)) continue;
        const next = mergeDocs(watcher.read(old.value), watcher.current(), theirs.value);
        watcher.apply(next);
        this.outside.set({ name, at: new Date() });
        if (!same(next, theirs.value)) void this.putDoc(name, next);
      }
    } catch {
      // A missed look; the next one comes in a few seconds.
    } finally {
      this.polling = false;
    }
  }

  private busy(name: DocName): boolean {
    return (this.pending.get(name) ?? 0) > 0;
  }

  async putDoc(name: DocName, value: unknown): Promise<boolean> {
    let ok: boolean;
    if ((await this.ready()) === 'browser') {
      ok = await idbSet(STORE_DOCS, name, value);
    } else {
      // Writes to one document go one at a time, each from the base it was made against.
      const base = this.bases.get(name);
      this.pending.set(name, (this.pending.get(name) ?? 0) + 1);
      const run = (this.queues.get(name) ?? Promise.resolve()).then(() => this.write(name, value, base));
      this.queues.set(name, run.catch(() => false));
      try {
        ok = await run;
      } finally {
        this.pending.set(name, (this.pending.get(name) ?? 1) - 1);
      }
    }
    if (ok) {
      this.lastSaved.set(new Date());
      this.error.set(null);
    } else if (!this.needsKey()) {
      this.error.set('That change could not be saved.');
    }
    return ok;
  }

  private async write(name: DocName, value: unknown, made: Base | undefined): Promise<boolean> {
    let mine = this.overStored(name, value, made);
    const now = this.bases.get(name);
    if (made && now && now !== made) mine = mergeDocs(made.value, mine, now.value);
    for (let attempt = 0; attempt < 4; attempt++) {
      const base = this.bases.get(name);
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (base) headers['if-match'] = `"${base.rev ?? 'none'}"`;
      const res = await this.api(`/api/data/${name}`, { method: 'PUT', headers, body: JSON.stringify(mine) });
      if (!res) return false;
      if (res.status === 412) {
        const theirs = await this.fetchDoc(name);
        if (!theirs) return false;
        mine = mergeDocs(base?.value ?? null, mine, theirs.value);
        continue;
      }
      if (!res.ok) return false;
      const body = (await res.json().catch(() => ({}))) as { revision?: unknown };
      const rev = typeof body.revision === 'string' ? body.revision : readEtag(res.headers.get('etag'));
      this.bases.set(name, { rev, value: JSON.parse(JSON.stringify(mine)) as unknown });
      if (mine !== value) {
        // Someone else's change came in: the store takes it, keeping what it typed since.
        const watcher = this.watchers.get(name);
        if (watcher) watcher.apply(mergeDocs(value, watcher.current(), mine));
        this.outside.set({ name, at: new Date() });
      }
      return true;
    }
    return false;
  }

  /**
   * This window's value laid over the document as it was read, so whatever this build's
   * readers dropped (fields it does not know) is written back unchanged rather than erased.
   */
  private overStored(name: DocName, value: unknown, made: Base | undefined): unknown {
    const watcher = this.watchers.get(name);
    if (!watcher || !made) return value;
    return mergeDocs(watcher.read(made.value), value, made.value);
  }

  /**
   * A map the bridge stored for a scene, by its id. Null in browser mode or when it is gone.
   * Not cached: maps can be large, and a scene changes rarely.
   */
  async getMap(id: string): Promise<Blob | null> {
    if (!MAP_ID.test(id) || (await this.ready()) !== 'server') return null;
    const res = await this.api(`/api/maps/${id}`);
    return res?.ok ? res.blob() : null;
  }

  /** Keep an image, returning its media id. The image's file name is not kept. */
  async putMedia(image: Blob): Promise<string | null> {
    const problem = imageProblem(image);
    if (problem) {
      this.error.set(problem);
      return null;
    }
    if ((await this.ready()) === 'server') {
      const res = await this.api('/api/media', { method: 'POST', headers: { 'content-type': image.type }, body: image });
      if (!res?.ok) {
        if (res) this.error.set(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? 'That image was refused.');
        return null;
      }
      const { id } = (await res.json()) as { id: unknown };
      return isMediaId(id) ? id : null;
    }
    const id = `${await digest(image)}.${IMAGE_EXT[image.type]}`;
    const bare = image.slice(0, image.size, image.type);
    if (!(await idbSet(STORE_MEDIA, id, bare))) return null;
    this.media.set(id, Promise.resolve(bare));
    return id;
  }

  /** An image by id, fetched once per visit. */
  getMedia(id: string): Promise<Blob | null> {
    if (!isMediaId(id)) return Promise.resolve(null);
    let found = this.media.get(id);
    if (!found) {
      found = this.loadMedia(id);
      this.media.set(id, found);
      // A miss is not cached: the key may be entered later.
      void found.then((blob) => blob ?? this.media.delete(id));
    }
    return found;
  }

  private async loadMedia(id: string): Promise<Blob | null> {
    if ((await this.ready()) === 'browser') {
      const blob = await idbGet<Blob>(STORE_MEDIA, id);
      return blob instanceof Blob ? blob : null;
    }
    const res = await this.api(`/api/media/${id}`);
    return res?.ok ? res.blob() : null;
  }

  async deleteMedia(id: string): Promise<void> {
    if (!isMediaId(id)) return;
    this.media.delete(id);
    if ((await this.ready()) === 'browser') await idbDelete(STORE_MEDIA, id);
    else await this.api(`/api/media/${id}`, { method: 'DELETE' });
  }
}

/** `"abc"` (an ETag) to `abc`. */
function readEtag(value: string | null): string | null {
  const rev = value?.replace(/^W\//, '').replace(/^"(.*)"$/, '$1') ?? null;
  return rev && rev !== 'none' ? rev : null;
}

/**
 * A content id for the browser store, matching the server's naming. SubtleCrypto exists
 * only in a secure context; elsewhere a random id of the same shape does the job, because
 * nothing depends on two uploads of the same image sharing an id.
 */
async function digest(blob: Blob): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    try {
      const hash = await subtle.digest('SHA-256', await blob.arrayBuffer());
      return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // Fall through to a random id.
    }
  }
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
