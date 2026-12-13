/**
 * The small amount of IndexedDB this app needs: the library folder handle, grid presets,
 * and cached thumbnails.
 *
 * IndexedDB rather than localStorage for two reasons. A `FileSystemDirectoryHandle` is a
 * structured-clone value and cannot be stringified at all, and thumbnails are blobs that
 * would blow the localStorage quota within one folder.
 *
 * Every read resolves to a fallback rather than rejecting. A DM at the table should get a
 * working app with an empty library, never a stack trace, when storage is unavailable —
 * which it is in a private window, with site data blocked, or on a first run.
 */

const DB_NAME = 'chaos-maps';
const DB_VERSION = 2;

export const STORE_HANDLES = 'handles';
export const STORE_PRESETS = 'presets';
export const STORE_THUMBS = 'thumbnails';
/** Whole documents (sessions, cast, handouts) when there is no server to keep them. */
export const STORE_DOCS = 'docs';
/** Handout and portrait images, as Blobs, when there is no server to keep them. */
export const STORE_MEDIA = 'media';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of [STORE_HANDLES, STORE_PRESETS, STORE_THUMBS, STORE_DOCS, STORE_MEDIA]) {
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  return dbPromise;
}

export async function idbGet<T>(store: string, key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(store, 'readonly');
      const request = tx.objectStore(store).get(key);
      request.onsuccess = () => resolve((request.result as T) ?? null);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbSet(store: string, key: string, value: unknown): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function idbDelete(store: string, key: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
  } catch {
    // Nothing to do — a failed delete leaves a stale entry, which is harmless.
  }
}

/** Every key and value in a store, for export. Resolves to an empty list on any failure. */
export async function idbEntries(store: string): Promise<Array<[string, unknown]>> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(store, 'readonly');
      const os = tx.objectStore(store);
      const keys = os.getAllKeys();
      const values = os.getAll();
      tx.oncomplete = () =>
        resolve(keys.result.map((key, i) => [String(key), values.result[i]] as [string, unknown]));
      tx.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}
