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
    store.watch('bestiary', { current: () => held, apply: (v) => (held = v) });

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
    store.watch('bestiary', { current: () => held, apply: (v) => (held = v) });

    held = { monsters: [monster('a')], party: [{ id: 'p', name: 'Morrow' }] }; // typed, not yet saved
    server.outside('bestiary', { monsters: [monster('a'), monster('c')], party: [] });
    await (store as unknown as { poll(): Promise<void> }).poll();

    expect(held).toEqual({ monsters: [monster('a'), monster('c')], party: [{ id: 'p', name: 'Morrow' }] });
    // The unsaved edit is written back over the new revision.
    await vi.waitFor(() =>
      expect(server.read('bestiary')).toEqual({ monsters: [monster('a'), monster('c')], party: [{ id: 'p', name: 'Morrow' }] }),
    );
  });

  it('nothing changes when nobody else wrote', async () => {
    server.outside('bestiary', { monsters: [monster('a')], party: [] });
    const store = new DataStore();
    await store.ready();
    let held: unknown = await store.getDoc('bestiary');
    const apply = vi.fn((v: unknown) => (held = v));
    store.watch('bestiary', { current: () => held, apply });
    await (store as unknown as { poll(): Promise<void> }).poll();
    expect(apply).not.toHaveBeenCalled();
    expect(await store.putDoc('bestiary', { monsters: [], party: [] })).toBe(true);
    expect(apply).not.toHaveBeenCalled();
  });
});
