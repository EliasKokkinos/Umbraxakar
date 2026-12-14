/**
 * The bridge's core: what it can change in Chaos Maps' documents, and the HTTP client that
 * changes them on the server, without rebuilding or redeploying the app.
 *
 * Everything written goes through the app's own readers (`readMonster`, `readSessions`, ...)
 * and the stat block parser the bestiary screen uses, so the bridge can never write
 * something the app would read differently. Every change is a read, an edit and a write at
 * the revision that was read (`If-Match`); if the app saved in between, the bridge reads
 * again and redoes its edit. An open app picks the change up within a few seconds.
 *
 * No Node APIs here: files, the key and the command line are `tools/bridge.mjs`'s job.
 * Bundled on the fly by esbuild, so it runs from source.
 */
import { Bestiary, Monster, PartyMember, MONSTER_LIMITS, readBestiary, readMonster } from '../../src/app/dice/monster';
import { parseStatBlock } from '../../src/app/dice/statblock';
import {
  CastMember,
  Handout,
  Session,
  TEXT_LIMITS,
  createSession,
  isMediaId,
  mediaInUse,
  newId,
  readCast,
  readHandouts,
  readSessions,
  sceneFor,
  sortSessions,
  toggleId,
  touch,
} from '../../src/app/data/session';
import { kindFor, mapKey } from '../../src/app/data/map-source';
import { Turn, WHOLE_MAP, normaliseTurn } from '../../src/app/grid/view';
import { DEFAULT_GRID, GridShape, GridSpec, normaliseSpec } from '../../src/app/grid/grid';
import { mergeDocs } from '../../src/app/data/merge';
import { actionChips, skillsText } from '../../src/app/dice/describe';
import { SECTION_ORDER, SECTION_TITLES, signed } from '../../src/app/dice/monster';

export { actionChips, mapKey, mergeDocs, readBestiary, SECTION_ORDER, SECTION_TITLES, signed, skillsText, readCast, readHandouts, readSessions, sortSessions };
export type { Bestiary, CastMember, Handout, Monster, PartyMember, Session };

export const KEY_HEADER = 'x-chaos-maps-key';
export const DOC_NAMES = ['sessions', 'presets', 'cast', 'handouts', 'bestiary'] as const;
export type DocName = (typeof DOC_NAMES)[number];

/** A refusal meant for the person at the command line. */
export class BridgeError extends Error {}

// ---------------------------------------------------------------- the client

export interface Health {
  app: string;
  storage: 'server' | 'browser';
}

export class Client {
  constructor(
    readonly url: string,
    private readonly key: string,
    private readonly http: typeof fetch = fetch,
  ) {}

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    let res: Response;
    try {
      res = await this.http(this.url.replace(/\/$/, '') + path, {
        ...init,
        headers: { ...(init.headers as Record<string, string>), [KEY_HEADER]: this.key },
      });
    } catch {
      throw new BridgeError(`Chaos Maps did not answer at ${this.url}.`);
    }
    if (res.status === 401) throw new BridgeError('The server refused the DM key.');
    if (res.status === 403) throw new BridgeError('Cloudflare Access refused the request. Use the LAN or Tailscale address.');
    return res;
  }

  async health(): Promise<Health> {
    const res = await this.call('/api/health');
    const body = (await res.json().catch(() => null)) as Partial<Health> | null;
    if (!res.ok || body?.app !== 'chaos-maps') throw new BridgeError(`${this.url} is not Chaos Maps.`);
    if (body.storage !== 'server') {
      throw new BridgeError('This Chaos Maps keeps its data in the browser (no DATA_DIR), so there is nothing to bridge to.');
    }
    return body as Health;
  }

  async auth(): Promise<void> {
    const res = await this.call('/api/auth');
    if (res.status !== 204) throw new BridgeError('The server refused the DM key.');
  }

  async revisions(): Promise<Record<string, string>> {
    const res = await this.call('/api/revisions');
    if (!res.ok) throw new BridgeError('This server is older than the bridge. Deploy Chaos Maps again.');
    return ((await res.json()) as { revisions: Record<string, string> }).revisions;
  }

  async read(name: DocName): Promise<{ value: unknown; rev: string }> {
    const res = await this.call(`/api/data/${name}`);
    if (!res.ok) throw new BridgeError(`Could not read ${name} (${res.status}).`);
    const rev = (res.headers.get('etag') ?? '"none"').replace(/^W\//, '').replace(/"/g, '');
    return { value: await res.json(), rev };
  }

  /**
   * Read a document, edit it, and write it back at the revision read. If the app wrote in
   * between, read again and redo the edit; it is pure, so redoing it is safe.
   */
  async change<R>(name: DocName, edit: (value: unknown) => { value: unknown; result: R }): Promise<R> {
    for (let attempt = 0; attempt < 6; attempt++) {
      const { value, rev } = await this.read(name);
      const next = edit(value);
      const res = await this.call(`/api/data/${name}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', 'if-match': `"${rev}"` },
        body: JSON.stringify(next.value),
      });
      if (res.status === 412) continue;
      if (res.status === 413) throw new BridgeError(`The ${name} document would be over 5 MB.`);
      if (!res.ok) throw new BridgeError(`Could not save ${name} (${res.status}).`);
      return next.result;
    }
    throw new BridgeError(`${name} kept changing under the bridge. Try again.`);
  }

  /** Keep an image on the server; the server checks its bytes. Returns its media id. */
  async upload(bytes: Uint8Array): Promise<string> {
    const res = await this.call('/api/media', {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: bytes as BodyInit,
    });
    const body = (await res.json().catch(() => ({}))) as { id?: unknown; error?: string };
    if (res.status === 413) throw new BridgeError('That image is over 25 MB.');
    if (!res.ok || !isMediaId(body.id)) throw new BridgeError(body.error ?? `The image was refused (${res.status}).`);
    return body.id;
  }

  async deleteMedia(id: string): Promise<void> {
    if (isMediaId(id)) await this.call(`/api/media/${id}`, { method: 'DELETE' });
  }

  /** Every map stored on the server. */
  async maps(): Promise<{ id: string; size: number }[]> {
    const res = await this.call('/api/maps');
    if (!res.ok) throw new BridgeError('This server cannot store maps yet. Deploy Chaos Maps again.');
    return ((await res.json()) as { maps: { id: string; size: number }[] }).maps;
  }

  /**
   * Store a map on the server, streamed. `body` may be a stream, so a large video never sits
   * in memory. The server names it by its content and checks its bytes.
   */
  async uploadMap(body: BodyInit, size: number): Promise<string> {
    const res = await this.call('/api/maps', {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', 'content-length': String(size) },
      body,
      duplex: 'half',
    } as RequestInit);
    const answer = (await res.json().catch(() => ({}))) as { id?: unknown; error?: string };
    if (res.status === 413) throw new BridgeError('That map is over 2 GB.');
    if (!res.ok || typeof answer.id !== 'string' || !MAP_ID.test(answer.id)) {
      throw new BridgeError(answer.error ?? `The map was refused (${res.status}).`);
    }
    return answer.id;
  }

  async deleteMap(id: string): Promise<void> {
    if (MAP_ID.test(id)) await this.call(`/api/maps/${id}`, { method: 'DELETE' });
  }
}

// ---------------------------------------------------------------- finding things

/** One item by id, or by name ignoring case. A miss lists what came close. */
export function findOne<T extends { id: string }>(items: readonly T[], ref: string, label: (t: T) => string, what: string): T {
  const want = ref.trim().toLowerCase();
  const byId = items.find((t) => t.id === ref.trim());
  if (byId) return byId;
  const exact = items.filter((t) => label(t).toLowerCase() === want);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) throw new BridgeError(`More than one ${what} is called "${ref}". Use its id: ${exact.map((t) => t.id).join(', ')}.`);
  const close = items.filter((t) => label(t).toLowerCase().includes(want)).map(label);
  throw new BridgeError(`No ${what} called "${ref}".${close.length ? ` Did you mean: ${close.slice(0, 6).join(', ')}?` : ''}`);
}

// ---------------------------------------------------------------- the bestiary

export interface MonsterInput {
  monster: Monster;
  /** What the parser could not place, for the DM to check. */
  warnings: string[];
}

/** A monster from a stat block: the archive's markdown, a 2014 or a 2024 book. */
export function monsterFromText(text: string, now: Date): MonsterInput {
  const parsed = parseStatBlock(text);
  const monster = readMonster({
    ...parsed.monster,
    name: parsed.monster.name || 'Unnamed monster',
    id: newId(),
    updatedAt: now.toISOString(),
  });
  if (!monster) throw new BridgeError('That stat block could not be read as a monster.');
  return { monster, warnings: parsed.warnings };
}

/** Monsters from JSON: one monster, a list, or a `.chaosbestiary.json` export. */
export function monstersFromJson(value: unknown, now: Date): MonsterInput[] {
  const list = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray((value as { monsters?: unknown }).monsters)
      ? (value as { monsters: unknown[] }).monsters
      : [value];
  return list.map((item, i) => {
    const raw = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    const monster = readMonster({
      ...raw,
      id: typeof raw['id'] === 'string' && raw['id'] ? raw['id'] : newId(),
      updatedAt: now.toISOString(),
    });
    if (!monster) throw new BridgeError(`Item ${i + 1} is not a monster Chaos Maps can read.`);
    return { monster, warnings: [] };
  });
}

/** Stat block text or JSON, told apart by the first character. */
export function readMonsterInput(text: string, now: Date): MonsterInput[] {
  const trimmed = text.trim();
  if (!trimmed) throw new BridgeError('That input is empty.');
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let value: unknown;
    try {
      value = JSON.parse(trimmed);
    } catch {
      throw new BridgeError('That looks like JSON but does not parse.');
    }
    return monstersFromJson(value, now);
  }
  return [monsterFromText(trimmed, now)];
}

export interface AddMonstersResult {
  added: Monster[];
  replaced: Monster[];
}

/**
 * Add monsters. A name already in the bestiary is refused unless `replace`, which keeps the
 * existing id, so a fight that has it keeps working.
 */
export function addMonsters(doc: unknown, incoming: readonly Monster[], replace: boolean): { value: Bestiary; result: AddMonstersResult } {
  const bestiary = readBestiary(doc);
  const monsters = [...bestiary.monsters];
  const result: AddMonstersResult = { added: [], replaced: [] };
  for (const monster of incoming) {
    const at = monsters.findIndex((m) => m.name.toLowerCase() === monster.name.toLowerCase());
    if (at >= 0) {
      if (!replace) throw new BridgeError(`"${monster.name}" is already in the bestiary. Add --replace to overwrite it.`);
      const kept = { ...monster, id: monsters[at].id };
      monsters[at] = kept;
      result.replaced.push(kept);
    } else {
      monsters.push(monster);
      result.added.push(monster);
    }
  }
  if (monsters.length > MONSTER_LIMITS.monsters) throw new BridgeError(`The bestiary holds at most ${MONSTER_LIMITS.monsters} monsters.`);
  return { value: { ...bestiary, monsters }, result };
}

export function removeMonster(doc: unknown, ref: string): { value: Bestiary; result: Monster } {
  const bestiary = readBestiary(doc);
  const gone = findOne(bestiary.monsters, ref, (m) => m.name, 'monster');
  return { value: { ...bestiary, monsters: bestiary.monsters.filter((m) => m.id !== gone.id) }, result: gone };
}

/** Set, add to or take from the party. Names keep their ids, so a fight's order survives. */
export function changeParty(doc: unknown, how: 'set' | 'add' | 'remove', names: readonly string[]): { value: Bestiary; result: PartyMember[] } {
  const bestiary = readBestiary(doc);
  const existing = new Map(bestiary.party.map((p) => [p.name.toLowerCase(), p]));
  const clean = names.map((n) => n.trim()).filter(Boolean);
  let wanted: string[];
  if (how === 'set') wanted = clean;
  else if (how === 'add') wanted = [...bestiary.party.map((p) => p.name), ...clean];
  else {
    for (const n of clean) findOne(bestiary.party, n, (p) => p.name, 'party member');
    const drop = new Set(clean.map((n) => n.toLowerCase()));
    wanted = bestiary.party.map((p) => p.name).filter((n) => !drop.has(n.toLowerCase()));
  }
  const party = wanted
    .filter((n, i, all) => all.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i)
    .map((name) => existing.get(name.toLowerCase()) ?? { id: newId(), name: name.slice(0, MONSTER_LIMITS.name) });
  if (party.length > MONSTER_LIMITS.party) throw new BridgeError(`The party holds at most ${MONSTER_LIMITS.party} names.`);
  return { value: { ...bestiary, party }, result: party };
}

// ---------------------------------------------------------------- sessions

export function findSession(sessions: readonly Session[], ref: string): Session {
  const byDate = sessions.filter((s) => s.date && s.date === ref.trim());
  if (byDate.length === 1) return byDate[0];
  return findOne(sessions, ref, (s) => s.name, 'session');
}

export function addSession(doc: unknown, name: string, date: string, now: Date): { value: Session[]; result: Session } {
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BridgeError('A date is written yyyy-mm-dd.');
  const session = createSession(name, now, date);
  return { value: [...readSessions(doc), session], result: session };
}

/** Change one session, found by id, name or date. */
export function editSession(doc: unknown, ref: string, now: Date, edit: (s: Session) => Session): { value: Session[]; result: Session } {
  const sessions = readSessions(doc);
  const target = findSession(sessions, ref);
  const next = readSessions([touch(edit(target), now)])[0];
  if (!next) throw new BridgeError('That change would break the session.');
  return { value: sessions.map((s) => (s.id === target.id ? next : s)), result: next };
}

export function setNotes(session: Session, text: string, append: boolean): Session {
  const notes = append && session.notes ? `${session.notes}\n\n${text}` : text;
  if (notes.length > TEXT_LIMITS.notes) throw new BridgeError(`A session's notes hold at most ${TEXT_LIMITS.notes} characters.`);
  return { ...session, notes };
}

export function setHoldLine(session: Session, text: string): Session {
  if (text.length > TEXT_LIMITS.holdLine) throw new BridgeError(`The hold line holds at most ${TEXT_LIMITS.holdLine} characters.`);
  return { ...session, holdLine: text.trim() };
}

/**
 * A scene for a map file, as "Add from the library" makes one: by name and size, whole map,
 * the map's own turn. `folder` is the folder below the library folder; the stored path is
 * that folder and the file name, as the app's library builds it, and only the file name for
 * a map at the top. The app finds the map by name and size first, and by that path second.
 */
export function addScene(session: Session, map: { name: string; size: number; folder: string; stored?: string }, title: string): Session {
  const kind = kindFor(map.name);
  if (!kind) throw new BridgeError(`${map.name} is not a map Chaos Maps can show (images and videos only).`);
  const folder = map.folder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const path = folder ? `${folder}/${map.name}` : map.name;
  const made = sceneFor({ name: map.name, size: map.size, path, kind }, { turn: 0, frame: WHOLE_MAP }, 0);
  const scene = { ...made, map: map.stored ? { ...made.map, stored: map.stored } : made.map };
  return { ...session, scenes: [...session.scenes, title ? { ...scene, title: title.slice(0, TEXT_LIMITS.name) } : scene] };
}

/** Point every scene that shows this map (by name and size) at its copy on the server. */
export function attachStored(session: Session, key: string, stored: string): { session: Session; count: number } {
  let count = 0;
  const scenes = session.scenes.map((scene) => {
    if (scene.map.key !== key) return scene;
    count++;
    return { ...scene, map: { ...scene.map, stored } };
  });
  return { session: { ...session, scenes }, count };
}

/** Every stored map a session still uses. */
export function storedInUse(sessions: readonly Session[]): Set<string> {
  return new Set(sessions.flatMap((s) => s.scenes.flatMap((scene) => (scene.map.stored ? [scene.map.stored] : []))));
}

// ---------------------------------------------------------------- grids

export const MAP_ID = /^[a-f0-9]{64}\.(png|jpg|webp|gif|avif|mp4|webm)$/;

export interface GridChoice {
  /** Cell pitch in source pixels (across the flats for hex). */
  size: number;
  shape?: GridShape;
  offsetX?: number;
  offsetY?: number;
  angle?: number;
  colour?: string;
  opacity?: number;
  turn?: number;
}

/**
 * A map's preset, stored against the map's identity as the app stores it (`presets.ts`,
 * version 2): every value through the grid's own normaliser, so it can never be broken.
 * Settings not given keep what the map already had, or the app's defaults.
 */
export function setGrid(doc: unknown, map: { name: string; size: number }, choice: GridChoice): { value: Record<string, unknown>; result: { key: string; grid: GridSpec; turn: Turn } } {
  const presets = doc && typeof doc === 'object' && !Array.isArray(doc) ? { ...(doc as Record<string, unknown>) } : {};
  const key = mapKey(map);
  const before = presets[key] as { grid?: Partial<GridSpec>; turn?: unknown } | undefined;
  const old: Partial<GridSpec> = before && typeof before === 'object' ? (before.grid ?? (before as Partial<GridSpec>)) : {};
  const given = Object.fromEntries(Object.entries(choice).filter(([k, v]) => k !== 'turn' && v !== undefined)) as Partial<GridSpec>;
  const grid = normaliseSpec({ ...DEFAULT_GRID, ...old, ...given, visible: true });
  if (Math.abs(grid.size - choice.size) > 1e-9) throw new BridgeError(`A cell must be between 8 and 1000 pixels; ${choice.size} is not.`);
  const turn = normaliseTurn(choice.turn ?? before?.turn ?? 0);
  presets[key] = { v: 2, grid, turn };
  return { value: presets, result: { key, grid, turn } };
}

export function gridOf(doc: unknown, map: { name: string; size: number }): { grid: GridSpec; turn: Turn } | null {
  const stored = doc && typeof doc === 'object' ? (doc as Record<string, unknown>)[mapKey(map)] : undefined;
  if (!stored || typeof stored !== 'object') return null;
  const v = stored as { grid?: Partial<GridSpec>; turn?: unknown };
  return { grid: normaliseSpec(v.grid ?? (stored as Partial<GridSpec>)), turn: normaliseTurn(v.turn) };
}

export function linkTo(session: Session, list: 'cast' | 'handouts', id: string): Session {
  return { ...session, [list]: toggleId(session[list], id, true) };
}

// ---------------------------------------------------------------- cast and handouts

export function addCastMember(doc: unknown, name: string, line: string, image: string): { value: CastMember[]; result: CastMember } {
  const member: CastMember = { id: newId(), name: name.trim().slice(0, TEXT_LIMITS.name) || 'Unnamed', line: line.trim().slice(0, TEXT_LIMITS.line), image };
  return { value: [...readCast(doc), member], result: member };
}

export function addHandout(doc: unknown, title: string, image: string): { value: Handout[]; result: Handout } {
  const handout: Handout = { id: newId(), title: title.trim().slice(0, TEXT_LIMITS.name) || 'Handout', image, turn: 0, fit: 'whole' };
  return { value: [...readHandouts(doc), handout], result: handout };
}

export function removeFrom<T extends { id: string }>(items: readonly T[], ref: string, label: (t: T) => string, what: string): { value: T[]; result: T } {
  const gone = findOne(items, ref, label, what);
  return { value: items.filter((t) => t.id !== gone.id), result: gone };
}

/** Sessions with an id taken out of their cast or handout lists. */
export function unlinkEverywhere(doc: unknown, list: 'cast' | 'handouts', id: string, now: Date): { value: Session[]; result: number } {
  let changed = 0;
  const value = readSessions(doc).map((s) => {
    if (!s[list].includes(id)) return s;
    changed++;
    return touch({ ...s, [list]: toggleId(s[list], id, false) }, now);
  });
  return { value, result: changed };
}

export { mediaInUse };
