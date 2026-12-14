import { Injectable, computed, inject, signal } from '@angular/core';
import { DataStore, DocName } from './store';
import { PresetStore } from './presets';
import {
  CastMember,
  EXPORT_FORMAT,
  EXPORT_VERSION,
  ExportBundle,
  Handout,
  Session,
  createSession,
  mediaInUse,
  mergeById,
  mergePresets,
  newId,
  readCast,
  readHandouts,
  readSessions,
  sortSessions,
  toggleId,
  touch,
} from './session';

const ACTIVE_KEY = 'chaos-maps.session';
const SAVE_DELAY_MS = 700;

/**
 * Sessions, the cast and the handouts, held as signals and written through the `DataStore`.
 *
 * Root-provided, so `/sessions` and `/control` share one copy while the DM moves between
 * them. Session edits are saved after a short pause, because framing a scene emits a change
 * per wheel step; cast and handout changes are saved at once.
 *
 * Which session this laptop is running is a browser preference, kept in localStorage, not
 * in the shared store: two browsers may well be looking at different sessions.
 */
@Injectable({ providedIn: 'root' })
export class SessionStore {
  private readonly store = inject(DataStore);
  private readonly presets = inject(PresetStore);

  readonly sessions = signal<Session[]>([]);
  readonly cast = signal<CastMember[]>([]);
  readonly handouts = signal<Handout[]>([]);
  readonly loaded = signal(false);
  readonly activeId = signal<string | null>(readActive());
  /** Set by "Resume" on the sessions screen; the control screen prepares it and clears it. */
  readonly pendingResume = signal<string | null>(null);

  readonly active = computed(() => this.sessions().find((s) => s.id === this.activeId()) ?? null);
  readonly sorted = computed(() => sortSessions(this.sessions()));

  /** Object URLs for images shown on the laptop, by media id. */
  private readonly urls = signal<Readonly<Record<string, string>>>({});
  private readonly requested = new Set<string>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    void this.load();
    // Changes made by the bridge, or on another laptop, arrive within seconds.
    this.store.watch('sessions', { current: () => this.sessions(), apply: (v) => this.sessions.set(readSessions(v)), read: readSessions });
    this.store.watch('cast', { current: () => this.cast(), apply: (v) => this.cast.set(readCast(v)), read: readCast });
    this.store.watch('handouts', { current: () => this.handouts(), apply: (v) => this.handouts.set(readHandouts(v)), read: readHandouts });
  }

  async load(): Promise<void> {
    const [sessions, cast, handouts] = await Promise.all([
      this.store.getDoc('sessions'),
      this.store.getDoc('cast'),
      this.store.getDoc('handouts'),
    ]);
    this.sessions.set(readSessions(sessions));
    this.cast.set(readCast(cast));
    this.handouts.set(readHandouts(handouts));
    this.loaded.set(true);
    void this.presets.refresh();
  }

  // ---- sessions ----

  setActive(id: string | null): void {
    this.activeId.set(id);
    try {
      if (id) localStorage.setItem(ACTIVE_KEY, id);
      else localStorage.removeItem(ACTIVE_KEY);
    } catch {
      // A preference that is not remembered.
    }
  }

  create(name: string, date = ''): Session {
    const session = createSession(name, new Date(), date);
    this.sessions.update((all) => [...all, session]);
    this.flushSessions();
    return session;
  }

  add(session: Session): void {
    this.sessions.update((all) => [...all, session]);
    this.flushSessions();
  }

  /** Change one session. Saved after a short pause. */
  update(id: string, change: (session: Session) => Session): void {
    const now = new Date();
    this.sessions.update((all) => all.map((s) => (s.id === id ? touch(change(s), now) : s)));
    this.scheduleSave();
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flushSessions(), SAVE_DELAY_MS);
  }

  flushSessions(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    void this.store.putDoc('sessions', this.sessions());
  }

  // ---- cast and handouts ----

  async addCastMember(name: string, line: string, image: Blob, sessionId?: string): Promise<CastMember | null> {
    const id = await this.store.putMedia(image);
    if (!id) return null;
    const member: CastMember = { id: newId(), name: name.trim() || 'Unnamed', line: line.trim(), image: id };
    this.cast.update((all) => [...all, member]);
    await this.save('cast', this.cast());
    if (sessionId) this.update(sessionId, (s) => ({ ...s, cast: toggleId(s.cast, member.id, true) }));
    return member;
  }

  updateCastMember(id: string, patch: Partial<Omit<CastMember, 'id' | 'image'>>): void {
    this.cast.update((all) => all.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    void this.save('cast', this.cast());
  }

  async removeCastMember(id: string): Promise<void> {
    this.cast.update((all) => all.filter((c) => c.id !== id));
    this.sessions.update((all) => all.map((s) => (s.cast.includes(id) ? { ...s, cast: toggleId(s.cast, id, false) } : s)));
    this.flushSessions();
    await this.save('cast', this.cast());
    await this.dropUnusedMedia();
  }

  async addHandout(title: string, image: Blob, sessionId?: string): Promise<Handout | null> {
    const id = await this.store.putMedia(image);
    if (!id) return null;
    const handout: Handout = { id: newId(), title: title.trim() || 'Handout', image: id, turn: 0, fit: 'whole' };
    this.handouts.update((all) => [...all, handout]);
    await this.save('handouts', this.handouts());
    if (sessionId) this.update(sessionId, (s) => ({ ...s, handouts: toggleId(s.handouts, handout.id, true) }));
    return handout;
  }

  updateHandout(id: string, patch: Partial<Omit<Handout, 'id' | 'image'>>): void {
    this.handouts.update((all) => all.map((h) => (h.id === id ? { ...h, ...patch } : h)));
    void this.save('handouts', this.handouts());
  }

  async removeHandout(id: string): Promise<void> {
    this.handouts.update((all) => all.filter((h) => h.id !== id));
    this.sessions.update((all) =>
      all.map((s) => (s.handouts.includes(id) ? { ...s, handouts: toggleId(s.handouts, id, false) } : s)),
    );
    this.flushSessions();
    await this.save('handouts', this.handouts());
    await this.dropUnusedMedia();
  }

  /** The app's own copy of an image goes when nothing uses it. The DM's original is never touched. */
  private async dropUnusedMedia(): Promise<void> {
    const used = mediaInUse(this.cast(), this.handouts());
    for (const id of Object.keys(this.urls())) {
      if (!used.has(id)) {
        URL.revokeObjectURL(this.urls()[id]);
        this.urls.update(({ [id]: _gone, ...rest }) => rest);
        this.requested.delete(id);
        await this.store.deleteMedia(id);
      }
    }
  }

  private async save(name: DocName, value: unknown): Promise<void> {
    await this.store.putDoc(name, value);
  }

  // ---- images ----

  /**
   * An object URL for an image, for thumbnails on the laptop. Null until it has loaded; the
   * signal read makes the template update when it arrives. Kept for the visit: the gallery
   * is small, and these are a few MB each, not the hundreds a map runs to.
   */
  imageUrl(id: string): string | null {
    const url = this.urls()[id];
    if (url) return url;
    if (!this.requested.has(id)) {
      this.requested.add(id);
      queueMicrotask(async () => {
        const blob = await this.store.getMedia(id);
        if (blob) this.urls.update((all) => ({ ...all, [id]: URL.createObjectURL(blob) }));
        else this.requested.delete(id);
      });
    }
    return null;
  }

  image(id: string): Promise<Blob | null> {
    return this.store.getMedia(id);
  }

  // ---- export and import ----

  /**
   * One file holding sessions, presets, the cast, the handouts and their images. With
   * `sessionIds`, only those sessions and what they use; the presets are always all of
   * them, including this browser's old ones, so an export is also the way to move grids.
   */
  async exportBundle(sessionIds?: readonly string[]): Promise<ExportBundle> {
    const sessions = sessionIds ? this.sessions().filter((s) => sessionIds.includes(s.id)) : this.sessions();
    const castIds = sessionIds ? new Set(sessions.flatMap((s) => s.cast)) : null;
    const handoutIds = sessionIds ? new Set(sessions.flatMap((s) => s.handouts)) : null;
    const cast = castIds ? this.cast().filter((c) => castIds.has(c.id)) : this.cast();
    const handouts = handoutIds ? this.handouts().filter((h) => handoutIds.has(h.id)) : this.handouts();

    const media: Record<string, string> = {};
    for (const id of mediaInUse(cast, handouts)) {
      const blob = await this.store.getMedia(id);
      if (blob) media[id] = await blobToDataUrl(blob);
    }
    const presets = mergePresets(await this.presets.all(), await this.presets.legacy(), 'fill');
    return {
      format: EXPORT_FORMAT,
      v: EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      sessions,
      presets,
      cast,
      handouts,
      media,
    };
  }

  /**
   * Restore an export. Records with the same id are replaced; the rest are added. Images
   * are stored again and may get new ids, which are rewritten in the cast and handouts.
   * This browser's own old grids are brought in too, without overwriting any.
   */
  async importBundle(bundle: ExportBundle): Promise<{ sessions: number; images: number; grids: number }> {
    const remap = new Map<string, string>();
    for (const [oldId, url] of Object.entries(bundle.media)) {
      const blob = await dataUrlToBlob(url);
      const id = blob ? await this.store.putMedia(blob) : null;
      if (id) remap.set(oldId, id);
    }
    const cast = bundle.cast.filter((c) => remap.has(c.image)).map((c) => ({ ...c, image: remap.get(c.image)! }));
    const handouts = bundle.handouts
      .filter((h) => remap.has(h.image))
      .map((h) => ({ ...h, image: remap.get(h.image)! }));

    this.cast.update((all) => mergeById(all, cast));
    this.handouts.update((all) => mergeById(all, handouts));
    this.sessions.update((all) => mergeById(all, bundle.sessions));
    await this.save('cast', this.cast());
    await this.save('handouts', this.handouts());
    this.flushSessions();

    const grids =
      (await this.presets.importMany(bundle.presets, 'overwrite')) +
      (await this.presets.importMany(await this.presets.legacy(), 'fill'));
    return { sessions: bundle.sessions.length, images: remap.size, grids };
  }

  /** Copy this browser's old grids into the shared store, keeping any already there. */
  async bringBrowserGrids(): Promise<number> {
    return this.presets.importMany(await this.presets.legacy(), 'fill');
  }
}

function readActive(): string | null {
  try {
    return localStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(url: string): Promise<Blob | null> {
  try {
    return await (await fetch(url)).blob();
  } catch {
    return null;
  }
}

/** Offer a bundle as a download. The DM chooses where it goes. */
/** Save a JSON export file: a session bundle or a bestiary. */
export function downloadBundle(bundle: object, name: string): void {
  const blob = new Blob([JSON.stringify(bundle)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
