/**
 * Sessions, cast and handouts: the pure model.
 *
 * A session is a running order of scenes prepared before game night, plus the cast, the
 * handouts, the DM's notes and the line on the hold screen. Nothing here imports Angular,
 * and every value read back from storage or from an export file goes through a reader that
 * clamps it into shape, exactly as grids go through `normaliseSpec`.
 *
 * Two ownership rules keep this simple:
 *
 * - **The grid belongs to the map; the framing belongs to the scene.** A scene never holds a
 *   grid. Align a map once and every scene that uses it inherits the grid.
 * - **A scene points at a map, it never holds one.** The reference is the map's name and
 *   size (its `mapKey`) plus the path it was found at. Map files stay in the DM's folder.
 */
import { Turn, ViewFrame, normaliseFrame, normaliseTurn } from '../grid/view';
import { MapKind, MapMeta, mapKey } from './map-source';
import { readFilenameHints } from '../grid/filename-hints';

export interface MapRef {
  key: string;
  name: string;
  path: string;
  size: number;
  kind: MapKind;
  /**
   * A copy of the map kept on the Umbrel, put there by the bridge so the session is ready
   * without a library folder. Opened only when the library has no such map. Absent for a
   * scene made in the app.
   */
  stored?: string;
}

export interface SessionScene {
  id: string;
  /** DM-only. Never sent to the TV. */
  title: string;
  map: MapRef;
  /** Overrides the map's own default turn; null means "the map's default". */
  turn: Turn | null;
  frame: ViewFrame;
  notes: string;
}

export interface Session {
  id: string;
  name: string;
  /** The real-world session date, `yyyy-mm-dd`, or empty. */
  date: string;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string | null;
  archived: boolean;
  scenes: SessionScene[];
  /** Ids into the shared cast and handout stores. */
  cast: string[];
  handouts: string[];
  /** DM-only. Never sent to the TV. */
  notes: string;
  /** Shown on the hold screen under the campaign mark. Empty for none. */
  holdLine: string;
  /** Where "Resume" lands: prepared, never sent. */
  resume: { sceneId: string | null };
}

export interface CastMember {
  id: string;
  /** Shown on the TV only when the DM chooses to, for that send. */
  name: string;
  /** An optional epithet, shown with the name under the same choice. */
  line: string;
  /** A media id. */
  image: string;
}

export type HandoutFit = 'whole' | 'fill';

export interface Handout {
  id: string;
  /** DM-only. Never sent to the TV. */
  title: string;
  image: string;
  turn: Turn;
  fit: HandoutFit;
}

export const TEXT_LIMITS = { name: 120, line: 160, notes: 20_000, holdLine: 140 } as const;

// ---- ids ----

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * A media id: a hex digest plus the image's extension. The server names files this way,
 * so the shape alone rules out traversal; the browser store uses the same shape.
 */
export const MEDIA_ID = /^[a-f0-9]{64}\.(png|jpg|webp|gif|avif)$/;
/** A stored map's id on the server: a hex digest and the extension its bytes say it has. */
export const MAP_ID = /^[a-f0-9]{64}\.(png|jpg|webp|gif|avif|mp4|webm)$/;

export function isId(value: unknown): value is string {
  return typeof value === 'string' && ID.test(value);
}

export function isMediaId(value: unknown): value is string {
  return typeof value === 'string' && MEDIA_ID.test(value);
}

/** A short random id. `getRandomValues` works on plain http, unlike `randomUUID`. */
export function newId(): string {
  const bytes = new Uint8Array(9);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 14);
}

// ---- readers ----

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function isoOr(value: unknown, fallback: string): string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : fallback;
}

function readDate(value: unknown): string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
}

function ids(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(isId))] : [];
}

function list<T>(value: unknown, read: (item: unknown) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  const out: T[] = [];
  for (const item of value) {
    const read1 = read(item);
    if (read1) out.push(read1);
  }
  return out;
}

export function readMapRef(value: unknown): MapRef | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<MapRef>;
  const name = text(v.name, 400);
  const size = Number(v.size);
  if (!name || !Number.isFinite(size) || size < 0) return null;
  return {
    key: mapKey({ name, size }),
    name,
    path: text(v.path, 1000) || name,
    size,
    kind: v.kind === 'video' ? 'video' : 'image',
    ...(typeof v.stored === 'string' && MAP_ID.test(v.stored) ? { stored: v.stored } : {}),
  };
}

export function readScene(value: unknown): SessionScene | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const map = readMapRef(v['map']);
  if (!isId(v['id']) || !map) return null;
  return {
    id: v['id'],
    title: text(v['title'], TEXT_LIMITS.name) || titleFromName(map.name),
    map,
    turn: v['turn'] === null || v['turn'] === undefined ? null : normaliseTurn(v['turn']),
    frame: normaliseFrame(v['frame']),
    notes: text(v['notes'], TEXT_LIMITS.notes),
  };
}

export function readSession(value: unknown): Session | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (!isId(v['id'])) return null;
  const epoch = new Date(0).toISOString();
  const createdAt = isoOr(v['createdAt'], epoch);
  const scenes = list(v['scenes'], readScene);
  const resume = (v['resume'] ?? {}) as { sceneId?: unknown };
  const sceneId = isId(resume.sceneId) && scenes.some((s) => s.id === resume.sceneId) ? resume.sceneId : null;
  return {
    id: v['id'],
    name: text(v['name'], TEXT_LIMITS.name) || 'Untitled session',
    date: readDate(v['date']),
    createdAt,
    updatedAt: isoOr(v['updatedAt'], createdAt),
    lastOpenedAt: typeof v['lastOpenedAt'] === 'string' ? isoOr(v['lastOpenedAt'], createdAt) : null,
    archived: v['archived'] === true,
    scenes,
    cast: ids(v['cast']),
    handouts: ids(v['handouts']),
    notes: text(v['notes'], TEXT_LIMITS.notes),
    holdLine: text(v['holdLine'], TEXT_LIMITS.holdLine),
    resume: { sceneId },
  };
}

export function readCastMember(value: unknown): CastMember | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (!isId(v['id']) || !isMediaId(v['image'])) return null;
  return {
    id: v['id'],
    name: text(v['name'], TEXT_LIMITS.name).trim() || 'Unnamed',
    line: text(v['line'], TEXT_LIMITS.line),
    image: v['image'],
  };
}

export function readHandout(value: unknown): Handout | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (!isId(v['id']) || !isMediaId(v['image'])) return null;
  return {
    id: v['id'],
    title: text(v['title'], TEXT_LIMITS.name).trim() || 'Handout',
    image: v['image'],
    turn: normaliseTurn(v['turn']),
    fit: v['fit'] === 'fill' ? 'fill' : 'whole',
  };
}

export const readSessions = (value: unknown): Session[] => uniqueById(list(value, readSession));
export const readCast = (value: unknown): CastMember[] => uniqueById(list(value, readCastMember));
export const readHandouts = (value: unknown): Handout[] => uniqueById(list(value, readHandout));

function uniqueById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(item.id) && !!seen.add(item.id));
}

// ---- building and editing ----

export function createSession(name: string, now: Date, date = ''): Session {
  const at = now.toISOString();
  return {
    id: newId(),
    name: name.trim().slice(0, TEXT_LIMITS.name) || 'Untitled session',
    date: readDate(date),
    createdAt: at,
    updatedAt: at,
    lastOpenedAt: null,
    archived: false,
    scenes: [],
    cast: [],
    handouts: [],
    notes: '',
    holdLine: '',
    resume: { sceneId: null },
  };
}

export function duplicateSession(session: Session, now: Date): Session {
  const copy = createSession(`${session.name} (copy)`, now, session.date);
  return {
    ...copy,
    scenes: session.scenes.map((s) => ({ ...s, id: newId() })),
    cast: [...session.cast],
    handouts: [...session.handouts],
    notes: session.notes,
    holdLine: session.holdLine,
  };
}

export function mapRef(meta: MapMeta): MapRef {
  return { key: mapKey(meta), name: meta.name, path: meta.path, size: meta.size, kind: meta.kind };
}

/**
 * A readable scene title from a VTT asset name.
 *
 * `ROCK_CUT_TEMPLE_ENTRANCE_DAY_40grid.m4v` becomes "Rock cut temple entrance day". The
 * grid tags are dropped because they describe the file, not the place.
 */
export function titleFromName(name: string): string {
  const words = name
    .replace(/\.[a-z0-9]{2,4}$/i, '')
    .replace(/(^|[_\-\s])(gridless|\d+\s*grid|uhd\s*\d*|hd|\d+x\d+)(?=$|[_\-\s])/gi, ' ')
    .replace(/(uhd|hd)\d+$/i, '')
    .replace(/[_\-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!words) return name;
  return words[0].toUpperCase() + words.slice(1);
}

/**
 * A scene for the prepared map. The turn is stored only when it differs from the map's own
 * default, so changing the default later still reaches every scene that never overrode it.
 */
export function sceneFor(meta: MapMeta, view: { turn: Turn; frame: ViewFrame }, defaultTurn: Turn): SessionScene {
  return {
    id: newId(),
    title: titleFromName(meta.name),
    map: mapRef(meta),
    turn: view.turn === defaultTurn ? null : view.turn,
    frame: view.frame,
    notes: '',
  };
}

export function sceneTurn(scene: SessionScene, defaultTurn: Turn): Turn {
  return scene.turn ?? defaultTurn;
}

export function touch(session: Session, now: Date): Session {
  return { ...session, updatedAt: now.toISOString() };
}

export function addScene(session: Session, scene: SessionScene): Session {
  return { ...session, scenes: [...session.scenes, scene] };
}

export function updateScene(session: Session, id: string, patch: Partial<Omit<SessionScene, 'id' | 'map'>>): Session {
  return { ...session, scenes: session.scenes.map((s) => (s.id === id ? { ...s, ...patch } : s)) };
}

export function removeScene(session: Session, id: string): Session {
  return {
    ...session,
    scenes: session.scenes.filter((s) => s.id !== id),
    resume: session.resume.sceneId === id ? { sceneId: null } : session.resume,
  };
}

/** Move a scene from one place in the running order to another, clamped to the list. */
export function moveScene(session: Session, from: number, to: number): Session {
  const scenes = [...session.scenes];
  if (from < 0 || from >= scenes.length) return session;
  const target = Math.max(0, Math.min(scenes.length - 1, to));
  if (target === from) return session;
  const [moved] = scenes.splice(from, 1);
  scenes.splice(target, 0, moved);
  return { ...session, scenes };
}

/** Add an id to a list once, or take it out. */
export function toggleId(list: readonly string[], id: string, on: boolean): string[] {
  const without = list.filter((x) => x !== id);
  return on ? [...without, id] : without;
}

/**
 * The next scene index for ← and →. With nothing prepared, → starts at the top and ←
 * at the bottom. It stops at the ends rather than wrapping: wrapping from the last scene
 * back to the first is a surprise in the middle of a session.
 */
export function stepIndex(current: number | null, delta: number, length: number): number | null {
  if (length <= 0) return null;
  if (current === null || current < 0 || current >= length) return delta >= 0 ? 0 : length - 1;
  return Math.max(0, Math.min(length - 1, current + delta));
}

export interface FoundMap<E> {
  entry: E;
  /** Found by path only: the file changed size, so its grid preset will not match. */
  byPathOnly: boolean;
}

/**
 * Find a scene's map in the library: by name and size first, then by path.
 *
 * A miss returns null and the control screen says so ("not in the library"); nothing fails
 * silently and nothing is guessed from a similar name.
 */
export function findMap<E extends { meta: MapMeta }>(ref: MapRef, entries: readonly E[]): FoundMap<E> | null {
  const byKey = entries.find((e) => mapKey(e.meta) === ref.key);
  if (byKey) return { entry: byKey, byPathOnly: false };
  const path = ref.path.toLowerCase();
  const byPath = entries.find((e) => e.meta.path.toLowerCase() === path);
  return byPath ? { entry: byPath, byPathOnly: true } : null;
}

export interface GridStatus {
  tone: 'ok' | 'warn' | 'bad';
  label: string;
}

/**
 * How ready a scene's map is, for the running order: a saved grid, a pitch the filename
 * states that has not been confirmed yet, or nothing at all.
 */
export function gridStatus(ref: Pick<MapRef, 'key' | 'name'>, presetKeys: ReadonlySet<string>): GridStatus {
  if (presetKeys.has(ref.key)) return { tone: 'ok', label: 'Grid set' };
  const hints = readFilenameHints(ref.name);
  if (hints.pitch) return { tone: 'warn', label: `Confirm ${hints.pitch} px` };
  return { tone: 'warn', label: 'Needs a grid' };
}

/** Sessions to list: newest date first, then most recently changed. */
export function sortSessions(sessions: readonly Session[]): Session[] {
  return [...sessions].sort(
    (a, b) => (b.date || '').localeCompare(a.date || '') || b.updatedAt.localeCompare(a.updatedAt),
  );
}

/** Media still referenced by any cast member or handout. */
export function mediaInUse(cast: readonly CastMember[], handouts: readonly Handout[]): Set<string> {
  return new Set([...cast.map((c) => c.image), ...handouts.map((h) => h.image)]);
}

// ---- export files ----

export const EXPORT_FORMAT = 'chaos-maps';
export const EXPORT_VERSION = 1;
export const EXPORT_EXTENSION = '.chaosmaps.json';

const DATA_URL = /^data:image\/(png|jpeg|webp|gif|avif);base64,[A-Za-z0-9+/]+=*$/;

export interface ExportBundle {
  format: typeof EXPORT_FORMAT;
  v: typeof EXPORT_VERSION;
  exportedAt: string;
  sessions: Session[];
  /** Stored presets keyed by `mapKey`, read back through `readPreset`. */
  presets: Record<string, unknown>;
  cast: CastMember[];
  handouts: Handout[];
  /** Media id to a `data:` URL of the image. */
  media: Record<string, string>;
}

/** Validate an export file. Anything unrecognised is dropped; nothing in it is trusted. */
export function readExport(value: unknown): ExportBundle | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (v['format'] !== EXPORT_FORMAT) return null;
  const presets: Record<string, unknown> = {};
  const rawPresets = v['presets'];
  if (rawPresets && typeof rawPresets === 'object' && !Array.isArray(rawPresets)) {
    for (const [key, preset] of Object.entries(rawPresets)) {
      if (/^.{1,500}:\d+$/.test(key) && preset && typeof preset === 'object') presets[key] = preset;
    }
  }
  const media: Record<string, string> = {};
  const rawMedia = v['media'];
  if (rawMedia && typeof rawMedia === 'object' && !Array.isArray(rawMedia)) {
    for (const [id, url] of Object.entries(rawMedia)) {
      if (isMediaId(id) && typeof url === 'string' && DATA_URL.test(url)) media[id] = url;
    }
  }
  return {
    format: EXPORT_FORMAT,
    v: EXPORT_VERSION,
    exportedAt: isoOr(v['exportedAt'], new Date(0).toISOString()),
    sessions: readSessions(v['sessions']),
    presets,
    cast: readCast(v['cast']),
    handouts: readHandouts(v['handouts']),
    media,
  };
}

/** Merge incoming records into existing ones by id; incoming wins. Order is kept. */
export function mergeById<T extends { id: string }>(existing: readonly T[], incoming: readonly T[]): T[] {
  const byId = new Map(incoming.map((i) => [i.id, i]));
  const kept = existing.map((e) => byId.get(e.id) ?? e);
  const known = new Set(existing.map((e) => e.id));
  return [...kept, ...incoming.filter((i) => !known.has(i.id))];
}

/**
 * Merge presets. `fill` only adds maps the target has no preset for, which is how this
 * browser's old grids are brought in without overwriting work already on the Umbrel.
 */
export function mergePresets(
  target: Record<string, unknown>,
  incoming: Record<string, unknown>,
  mode: 'fill' | 'overwrite',
): Record<string, unknown> {
  const out = { ...target };
  for (const [key, value] of Object.entries(incoming)) {
    if (mode === 'overwrite' || !(key in out)) out[key] = value;
  }
  return out;
}

