import { Injectable, signal } from '@angular/core';
import { STORE_DOCS, STORE_MEDIA, idbDelete, idbGet, idbSet } from './storage';
import { isMediaId } from './session';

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
 */

export type StoreMode = 'pending' | 'server' | 'browser';
export type DocName = 'sessions' | 'presets' | 'cast' | 'handouts' | 'bestiary';

export const KEY_HEADER = 'x-chaos-maps-key';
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

  private key = readStoredKey();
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

  private async api(path: string, init: RequestInit = {}): Promise<Response | null> {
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
      this.error.set('The Umbrel did not answer. Changes are not being saved.');
      return null;
    }
  }

  async getDoc(name: DocName): Promise<unknown> {
    if ((await this.ready()) === 'browser') return idbGet<unknown>(STORE_DOCS, name);
    const res = await this.api(`/api/data/${name}`);
    if (!res?.ok) return null;
    try {
      return await res.json();
    } catch {
      return null;
    }
  }

  async putDoc(name: DocName, value: unknown): Promise<boolean> {
    let ok: boolean;
    if ((await this.ready()) === 'browser') {
      ok = await idbSet(STORE_DOCS, name, value);
    } else {
      const res = await this.api(`/api/data/${name}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(value),
      });
      ok = !!res?.ok;
    }
    if (ok) {
      this.lastSaved.set(new Date());
      this.error.set(null);
    } else if (!this.needsKey()) {
      this.error.set('That change could not be saved.');
    }
    return ok;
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
