import { Injectable, signal } from '@angular/core';
import { MapMeta, isMapFile, kindFor } from './map-source';
import { STORE_HANDLES, idbDelete, idbGet, idbSet } from './storage';

/**
 * The map library: a folder on disk the DM points the app at once.
 *
 * Read through the File System Access API, with the directory handle kept in IndexedDB so
 * the next session opens straight onto the library. Nothing is copied — the campaign's
 * library is several gigabytes of UHD video and it stays exactly where it is.
 *
 * The API is Chromium-only. On a browser without it the library is simply unavailable and
 * drag-and-drop remains the way in, which the control screen says plainly rather than
 * failing at the moment of use.
 */

export interface LibraryEntry {
  meta: MapMeta;
  handle: FileSystemFileHandle;
}

/** Folders are nested a few deep; past this a scan is finding something it should not. */
const MAX_DEPTH = 5;
/** A ceiling so pointing at a huge tree cannot hang the table. */
const MAX_ENTRIES = 3000;

const HANDLE_KEY = 'library-root';

type PermissionCapableHandle = FileSystemDirectoryHandle & {
  queryPermission?(descriptor: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission?(descriptor: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
};

/**
 * Whether this address is a secure context.
 *
 * The File System Access API exists only on https or localhost. Served from the Umbrel over
 * plain http (`http://umbrel.local:7401`) the browser withholds it entirely, so a Chromium
 * browser that could read a folder anywhere else cannot here. The control screen tells the
 * DM that the *address* is the problem, not the browser.
 */
export function secureContext(): boolean {
  return typeof window === 'undefined' || window.isSecureContext !== false;
}

/** Whether the folder *picker* can be opened. Managed Chrome installs often block it. */
export function folderPickerAvailable(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

/**
 * Whether a folder can be used as a library at all.
 *
 * Deliberately separate from the picker. Chrome enterprise policy can disable
 * `showDirectoryPicker` and `showOpenFilePicker` while leaving directory handles
 * themselves working — on the DM's own machine it does exactly that. Dropping a folder
 * goes through `DataTransferItem.getAsFileSystemHandle()`, which is not a picker call and
 * survives that policy, so the library still works; it is just reached by dragging the
 * folder in rather than browsing for it.
 */
export function libraryApiAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    (folderPickerAvailable() || typeof FileSystemDirectoryHandle !== 'undefined')
  );
}

type HandleCapableItem = DataTransferItem & {
  getAsFileSystemHandle?(): Promise<FileSystemHandle | null>;
};

/** The directory handle in a drop, if the DM dragged a folder rather than a file. */
export async function droppedDirectory(
  transfer: DataTransfer | null,
): Promise<FileSystemDirectoryHandle | null> {
  const item = transfer?.items?.[0] as HandleCapableItem | undefined;
  if (!item?.getAsFileSystemHandle) return null;
  try {
    const handle = await item.getAsFileSystemHandle();
    return handle && handle.kind === 'directory' ? (handle as FileSystemDirectoryHandle) : null;
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class LibraryService {
  readonly root = signal<FileSystemDirectoryHandle | null>(null);
  readonly entries = signal<readonly LibraryEntry[]>([]);
  readonly scanning = signal(false);
  /** True when the scan stopped at MAX_ENTRIES, so the UI can say so. */
  readonly truncated = signal(false);
  readonly error = signal<string | null>(null);

  private restoring: Promise<boolean> | null = null;

  /** `restore`, once per visit, however many screens ask for the library. */
  ensure(): Promise<boolean> {
    this.restoring ??= this.restore();
    return this.restoring;
  }

  /** Re-open the folder chosen in a previous session, if permission still stands. */
  async restore(): Promise<boolean> {
    const handle = await idbGet<FileSystemDirectoryHandle>(STORE_HANDLES, HANDLE_KEY);
    if (!handle) return false;
    // Permission does not survive indefinitely. If it has lapsed we do NOT prompt here:
    // a browser only grants it from a user gesture, and prompting on load would be denied
    // and burn the handle. The control screen offers a "reconnect" action instead.
    const granted = await this.permission(handle, false);
    if (!granted) {
      this.root.set(handle);
      return false;
    }
    this.root.set(handle);
    await this.scan();
    return true;
  }

  /** Ask for permission on the stored folder, from a click. */
  async reconnect(): Promise<boolean> {
    const handle = this.root();
    if (!handle) return false;
    if (!(await this.permission(handle, true))) return false;
    await this.scan();
    return true;
  }

  /** Adopt a folder the DM dragged in. The route that works under a blocked picker. */
  async adopt(handle: FileSystemDirectoryHandle): Promise<void> {
    this.root.set(handle);
    await idbSet(STORE_HANDLES, HANDLE_KEY, handle);
    await this.scan();
  }

  async choose(): Promise<boolean> {
    if (!folderPickerAvailable()) {
      this.error.set('This browser will not open a folder picker. Drag the folder in instead.');
      return false;
    }
    try {
      const handle = await (
        window as unknown as {
          showDirectoryPicker(o?: { mode?: 'read' | 'readwrite' }): Promise<FileSystemDirectoryHandle>;
        }
      ).showDirectoryPicker({ mode: 'read' });
      this.root.set(handle);
      await idbSet(STORE_HANDLES, HANDLE_KEY, handle);
      await this.scan();
      return true;
    } catch {
      // The DM dismissed the picker. Not an error worth showing.
      return false;
    }
  }

  async forget(): Promise<void> {
    await idbDelete(STORE_HANDLES, HANDLE_KEY);
    this.root.set(null);
    this.entries.set([]);
    this.truncated.set(false);
  }

  private async permission(handle: FileSystemDirectoryHandle, request: boolean): Promise<boolean> {
    const h = handle as PermissionCapableHandle;
    try {
      if (h.queryPermission) {
        const state = await h.queryPermission({ mode: 'read' });
        if (state === 'granted') return true;
        if (!request) return false;
      }
      if (request && h.requestPermission) {
        return (await h.requestPermission({ mode: 'read' })) === 'granted';
      }
    } catch {
      return false;
    }
    return false;
  }

  async scan(): Promise<void> {
    const root = this.root();
    if (!root) return;
    this.scanning.set(true);
    this.error.set(null);
    this.truncated.set(false);
    const found: LibraryEntry[] = [];
    try {
      await this.walk(root, '', 0, found);
      found.sort((a, b) => a.meta.path.localeCompare(b.meta.path, undefined, { numeric: true }));
      this.entries.set(found);
    } catch {
      this.error.set('That folder could not be read.');
      this.entries.set([]);
    } finally {
      this.scanning.set(false);
    }
  }

  private async walk(
    dir: FileSystemDirectoryHandle,
    prefix: string,
    depth: number,
    out: LibraryEntry[],
  ): Promise<void> {
    if (depth > MAX_DEPTH || out.length >= MAX_ENTRIES) return;
    const iterable = dir as unknown as AsyncIterable<[string, FileSystemHandle]>;
    for await (const [name, handle] of iterable) {
      if (out.length >= MAX_ENTRIES) {
        this.truncated.set(true);
        return;
      }
      const path = prefix ? `${prefix}/${name}` : name;
      if (handle.kind === 'directory') {
        await this.walk(handle as FileSystemDirectoryHandle, path, depth + 1, out);
      } else if (isMapFile(name)) {
        const kind = kindFor(name);
        if (!kind) continue;
        // Size needs the file, but only its metadata is touched — no bytes are read.
        let size = 0;
        try {
          size = (await (handle as FileSystemFileHandle).getFile()).size;
        } catch {
          continue;
        }
        out.push({ meta: { name, path, size, kind }, handle: handle as FileSystemFileHandle });
      }
    }
  }
}
