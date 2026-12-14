import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataStore, KEY_STORAGE } from './store';

/**
 * A pretend Umbrel: the data routes with revisions and If-Match, as tools/serve.mjs answers
 * them. `outside` writes the way the bridge does.
 */
function fakeServer() {
  const docs = new Map<string, string>();
  let counter = 0;
  const revs = new Map<string, string>();
  const rev = (name: string) => revs.get(name) ?? 'none';
  const put = (name: string, text: string) => {
    docs.set(name, text);
    revs.set(name, `r${++counter}`);
  };
  const handler = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = String(input);
    const method = init.method ?? 'GET';
    if (url === '/api/health') return Response.json({ app: 'chaos-maps', storage: 'server', ok: true });
    if (url === '/api/auth') return new Response(null, { status: 204 });
    if (url === '/api/revisions') return Response.json({ revisions: Object.fromEntries(['bestiary'].map((n) => [n, rev(n)])) });
    const name = /^\/api\/data\/(\w+)$/.exec(url)?.[1];
    if (!name) return new Response(null, { status: 404 });
    if (method === 'GET') return new Response(docs.get(name) ?? 'null', { headers: { etag: `"${rev(name)}"` } });
    const match = (init.headers as Record<string, string>)['if-match']?.replace(/"/g, '');
    if (match && match !== rev(name)) return Response.json({ revision: rev(name) }, { status: 412 });
    put(name, String(init.body));
    return Response.json({ ok: true, revision: rev(name) });
  };
  return {
    handler,
    outside: (name: string, value: unknown) => put(name, JSON.stringify(value)),
    read: (name: string) => JSON.parse(docs.get(name) ?? 'null') as unknown,
  };
}

const monster = (id: string, ac = 12) => ({ id, name: id, ac });

/** A reader from an older build: it knows a monster's id, name and AC, and drops the rest. */
const oldReader = (v: unknown) => {
  const doc = (v ?? { monsters: [], party: [] }) as { monsters: Record<string, unknown>[]; party: unknown[] };
  return { monsters: doc.monsters.map((m) => ({ id: m['id'], name: m['name'], ac: m['ac'] })), party: doc.party };
};

describe('DataStore against the server', () => {
  let server: ReturnType<typeof fakeServer>;

  beforeEach(() => {
    server = fakeServer();
    localStorage.setItem(KEY_STORAGE, 'test-key');
    vi.stubGlobal('fetch', vi.fn(server.handler));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem(KEY_STORAGE);
  });

  it('a write made from a stale copy merges with the bridge instead of erasing it', async () => {
    server.outside('bestiary', { monsters: [monster('a')], party: [] });
    const store = new DataStore();
    await store.ready();
    await store.getDoc('bestiary');

    let held: unknown = null;
    store.watch('bestiary', { current: () => held, apply: (v) => (held = v), read: (v) => v });

    // The bridge adds a monster; the app, unaware, edits the one it has.
    server.outside('bestiary', { monsters: [monster('a'), monster('b')], party: [] });
    held = { monsters: [monster('a', 16)], party: [] };
    expect(await store.putDoc('bestiary', held)).toBe(true);

    const expected = { monsters: [monster('a', 16), monster('b')], party: [] };
    expect(server.read('bestiary')).toEqual(expected);
    expect(held).toEqual(expected);
    expect(store.outside()?.name).toBe('bestiary');
  });

  it('a change made elsewhere arrives through the watch, keeping unsaved edits', async () => {
    server.outside('bestiary', { monsters: [monster('a')], party: [] });
    const store = new DataStore();
    await store.ready();
    let held: unknown = await store.getDoc('bestiary');
    store.watch('bestiary', { current: () => held, apply: (v) => (held = v), read: (v) => v });

    held = { monsters: [monster('a')], party: [{ id: 'p', name: 'Morrow' }] }; // typed, not yet saved
    server.outside('bestiary', { monsters: [monster('a'), monster('c')], party: [] });
    await (store as unknown as { poll(): Promise<void> }).poll();

    expect(held).toEqual({ monsters: [monster('a'), monster('c')], party: [{ id: 'p', name: 'Morrow' }] });
    // The unsaved edit is written back over the new revision.
    await vi.waitFor(() =>
      expect(server.read('bestiary')).toEqual({ monsters: [monster('a'), monster('c')], party: [{ id: 'p', name: 'Morrow' }] }),
    );
  });

  it('a window that cannot read a new field never erases it while it only watches', async () => {
    server.outside('bestiary', { monsters: [monster('a'), monster('b')], party: [] });
    const store = new DataStore();
    await store.ready();
    let held: unknown = oldReader(await store.getDoc('bestiary'));
    store.watch('bestiary', { current: () => held, apply: (v) => (held = oldReader(v)), read: oldReader });

    // The bridge sets a field this build does not know, one monster at a time, as the
    // bridge did for each scene's stored map. The window polls between the two.
    server.outside('bestiary', { monsters: [{ ...monster('a'), stored: 'x' }, monster('b')], party: [] });
    await (store as unknown as { poll(): Promise<void> }).poll();
    server.outside('bestiary', { monsters: [{ ...monster('a'), stored: 'x' }, { ...monster('b'), stored: 'y' }], party: [] });
    await (store as unknown as { poll(): Promise<void> }).poll();
    await new Promise((done) => setTimeout(done, 30)); // a write a poll fires is not awaited

    const puts = vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'PUT');
    expect(puts).toHaveLength(0);
    expect(server.read('bestiary')).toEqual({ monsters: [{ ...monster('a'), stored: 'x' }, { ...monster('b'), stored: 'y' }], party: [] });
  });

  it('a window that edits keeps the fields it cannot read', async () => {
    server.outside('bestiary', { monsters: [{ ...monster('a'), stored: 'x' }, { ...monster('b'), stored: 'y' }], party: [] });
    const store = new DataStore();
    await store.ready();
    let held = oldReader(await store.getDoc('bestiary'));
    store.watch('bestiary', { current: () => held, apply: (v) => (held = oldReader(v)), read: oldReader });

    // An edit to one monster, and one deleted: the unknown field rides along on the other.
    held = { monsters: [monster('a', 18)], party: [] };
    expect(await store.putDoc('bestiary', held)).toBe(true);
    expect(server.read('bestiary')).toEqual({ monsters: [{ ...monster('a', 18), stored: 'x' }], party: [] });
  });

  it('nothing changes when nobody else wrote', async () => {
    server.outside('bestiary', { monsters: [monster('a')], party: [] });
    const store = new DataStore();
    await store.ready();
    let held: unknown = await store.getDoc('bestiary');
    const apply = vi.fn((v: unknown) => (held = v));
    store.watch('bestiary', { current: () => held, apply, read: (v) => v });
    await (store as unknown as { poll(): Promise<void> }).poll();
    expect(apply).not.toHaveBeenCalled();
    expect(await store.putDoc('bestiary', { monsters: [], party: [] })).toBe(true);
    expect(apply).not.toHaveBeenCalled();
  });
});
