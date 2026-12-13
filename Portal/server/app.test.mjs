import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer, request } from 'node:http';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLIC_DIR, createPortal } from './app.mjs';
import { devSnapshot } from './dev.mjs';
import { PORTAL_AUD, TEAM, makeKey, signToken, stubJwks } from './testing.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const ACCOUNT = '0123456789abcdef0123456789abcdef';
const TOKEN = 'test-api-token';
const key = makeKey('key-1');

// Access as the DM would set it up: the DM sees everything, the table sees the maps and the Codex.
const dm = { group: { id: 'g-dm' } };
const table = { group: { id: 'g-table' } };
const accessApp = (sub, include, extra = {}) => ({
  id: `11111111-0000-0000-0000-00000000000${sub.length}`,
  type: 'self_hosted',
  name: sub,
  domain: `${sub}.umbraxakar.com`,
  policies: [{ id: `p-${sub}`, decision: 'allow', precedence: 1, include, exclude: [], require: [] }],
  ...extra,
});
const APPS = [
  accessApp('engine', [dm]),
  accessApp('maps', [dm, table]),
  accessApp('codex', [dm, table]),
  accessApp('olympus', [dm]),
  accessApp('umbraxakar', [dm, table], { domain: 'umbraxakar.com' }),
];
const GROUPS = [
  { id: 'g-dm', name: 'DM', include: [{ email: { email: 'dm@example.com' } }] },
  { id: 'g-table', name: 'The table', include: [{ email: { email: 'player@example.com' } }] },
];

function fakeCloudflare({ apps = APPS, groups = GROUPS, appPolicies = {}, groupPages = 1 } = {}) {
  const calls = [];
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetchApi = async (url, init) => {
    const u = new URL(url);
    calls.push(u.pathname);
    if (fetchApi.down) throw new TypeError('fetch failed');
    if (init?.headers?.authorization !== `Bearer ${TOKEN}`) return reply(403, { success: false, errors: [{ message: 'Authentication error' }] });
    const base = `/client/v4/accounts/${ACCOUNT}/access`;
    const page = Number(u.searchParams.get('page'));
    if (u.pathname === `${base}/apps`) return reply(200, { success: true, result: apps, result_info: { page: 1, total_pages: 1 } });
    if (u.pathname === `${base}/groups`) {
      // Split across pages to prove they are all read.
      const per = Math.ceil(groups.length / groupPages);
      return reply(200, { success: true, result: groups.slice((page - 1) * per, page * per), result_info: { page, total_pages: groupPages } });
    }
    const policies = /\/apps\/([^/]+)\/policies$/.exec(u.pathname);
    if (policies && appPolicies[policies[1]]) return reply(200, { success: true, result: appPolicies[policies[1]], result_info: { page: 1, total_pages: 1 } });
    return reply(404, { success: false, errors: [{ message: 'Not found' }] });
  };
  fetchApi.calls = calls;
  fetchApi.down = false;
  return fetchApi;
}

const ENV = { CF_ACCESS_TEAM_DOMAIN: TEAM, CF_ACCESS_AUD: PORTAL_AUD, CF_ACCOUNT_ID: ACCOUNT, CF_API_TOKEN: TOKEN };

async function portal(t, options = {}) {
  const fetchApi = options.fetchApi ?? fakeCloudflare();
  const handle = createPortal({ env: ENV, fetchJwks: stubJwks([key]), fetchApi, ...options });
  const server = createServer((req, res) => handle(req, res));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  // node:http rather than fetch, which will not send a Host header of our choosing.
  const get = (path, token, headers = {}) =>
    new Promise((done, fail) => {
      const req = request(base + path, { headers: { ...(token ? { 'cf-access-jwt-assertion': token } : {}), ...headers } }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          done({ status: res.statusCode, headers: { get: (n) => res.headers[n.toLowerCase()] ?? null }, text: async () => body, json: async () => JSON.parse(body) });
        });
      });
      req.on('error', fail);
      req.end();
    });
  return { base, get, fetchApi };
}

const as = (email) => signToken(key, { email });

/** Every trace an app could leave in a page: its name, its host, its description, its icon. */
function assertNoTrace(text, ...words) {
  for (const word of words) assert.equal(text.toLowerCase().includes(word.toLowerCase()), false, `"${word}" leaked`);
}

test('the DM sees every tile', async (t) => {
  const { get } = await portal(t);
  const res = await get('/', as('dm@example.com'));
  assert.equal(res.status, 200);
  const html = await res.text();
  for (const name of ['Chaos Engine', 'Chaos Maps', 'Codex', 'Olympus']) assert.match(html, new RegExp(name));
  for (const host of ['engine', 'maps', 'codex', 'olympus']) assert.match(html, new RegExp(`https://${host}\\.umbraxakar\\.com/`));
  assert.match(html, /dm@example\.com/);
  assert.match(html, /href="\/cdn-cgi\/access\/logout"/);
});

test('a disallowed app is nowhere in what a player receives: not the page, not an asset', async (t) => {
  const { get } = await portal(t);
  const res = await get('/', as('player@example.com'));
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Chaos Maps/);
  assert.match(html, /maps\.umbraxakar\.com/);
  assert.match(html, /Codex/);
  // The engine and Olympus: not hidden, absent. Not their names, hosts, descriptions or icons.
  assertNoTrace(html, 'Chaos Engine', 'engine.umbraxakar.com', 'engine', 'Edar', 'Olympus', 'olympus.umbraxakar.com', 'Lists to work through', 'm2.5 20 7-12');
  // Nor anything else the page loads.
  for (const path of ['/assets/portal.css', '/assets/theme.js', '/assets/favicon.svg']) {
    const asset = await get(path, as('player@example.com'));
    assert.equal(asset.status, 200, path);
    assertNoTrace(await asset.text(), 'engine', 'olympus', 'maps.', 'codex');
  }
});

test('the page is never cached for anyone else, and runs no inline script', async (t) => {
  const { get } = await portal(t);
  const res = await get('/', as('dm@example.com'));
  assert.match(res.headers.get('cache-control'), /no-store/);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  const html = await res.text();
  assert.doesNotMatch(html, /<script>|<script [^>]*>[^<]+<\/script>/);
});

test('no valid token: a bare 403 with nothing in it', async (t) => {
  const { get, fetchApi } = await portal(t);
  const cases = [
    [undefined, 'no token'],
    ['junk', 'garbage'],
    [signToken(key, { aud: ['someone-else'] }), 'another app'],
    [signToken(key, { exp: Math.floor(Date.now() / 1000) - 3600 }), 'expired'],
    [signToken(makeKey('key-1')), 'forged with the right kid'],
    [signToken(key, { email: undefined, common_name: 'service-token' }), 'a service token has no email'],
  ];
  for (const [token, label] of cases) {
    for (const path of ['/', '/assets/portal.css', '/assets/theme.js', '/nowhere']) {
      const res = await get(path, token);
      assert.equal(res.status, 403, `${label} at ${path}`);
      const text = await res.text();
      assert.equal(text, 'Forbidden\n');
    }
  }
  // Refused before Cloudflare is ever asked.
  assert.deepEqual(fetchApi.calls, []);
});

test('the public host does not change that: every request needs the token', async (t) => {
  const { get } = await portal(t);
  assert.equal((await get('/', undefined, { host: 'umbraxakar.com' })).status, 403);
  assert.equal((await get('/', undefined, { host: 'umbrel.local:7404' })).status, 403);
});

test('health is open and says nothing about anyone', async (t) => {
  const { get } = await portal(t);
  const res = await get('/api/health');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { app: 'portal', ok: true, configured: true });
});

test('Cloudflare unreachable: no tiles, a short error, and still nothing leaked', async (t) => {
  const fetchApi = fakeCloudflare();
  fetchApi.down = true;
  const { get } = await portal(t, { fetchApi });
  const res = await get('/', as('dm@example.com'));
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /cannot be listed right now/);
  assertNoTrace(html, 'Chaos Engine', 'Chaos Maps', 'Codex', 'Olympus', '.umbraxakar.com');
});

test('a wrong API token is the same: no tiles, a short error', async (t) => {
  const { get } = await portal(t, { env: { ...ENV, CF_API_TOKEN: 'wrong' } });
  const html = await (await get('/', as('dm@example.com'))).text();
  assert.match(html, /cannot be listed right now/);
  assertNoTrace(html, 'Chaos Maps', '.umbraxakar.com');
});

test('not configured for the API: the user is told, no tiles', async (t) => {
  const { get } = await portal(t, { env: { CF_ACCESS_TEAM_DOMAIN: TEAM, CF_ACCESS_AUD: PORTAL_AUD } });
  const html = await (await get('/', as('dm@example.com'))).text();
  assert.match(html, /not fully configured/);
  assertNoTrace(html, 'Chaos Maps', '.umbraxakar.com');
});

test('not configured for Access: everything is 403', async (t) => {
  const { get } = await portal(t, { env: { CF_ACCOUNT_ID: ACCOUNT, CF_API_TOKEN: TOKEN } });
  assert.equal((await get('/', as('dm@example.com'))).status, 403);
});

test('the Access configuration is cached, not fetched per request', async (t) => {
  const { get, fetchApi } = await portal(t);
  await get('/', as('dm@example.com'));
  const first = fetchApi.calls.length;
  assert.ok(first >= 2);
  await get('/', as('player@example.com'));
  await get('/', as('dm@example.com'));
  assert.equal(fetchApi.calls.length, first);
});

test('policies listed without their rules are fetched per app; group pages are all read', async (t) => {
  const engine = accessApp('engine', [dm]);
  const bare = { ...engine, policies: [{ id: 'p-engine', precedence: 1 }] };
  const fetchApi = fakeCloudflare({
    apps: [bare, ...APPS.slice(1)],
    appPolicies: { [engine.id]: engine.policies },
    groupPages: 2,
  });
  const { get } = await portal(t, { fetchApi });
  assert.match(await (await get('/', as('dm@example.com'))).text(), /Chaos Engine/);
  assert.ok(fetchApi.calls.some((p) => p.endsWith(`/apps/${engine.id}/policies`)));
  // The player is in the group on the second page.
  assert.match(await (await get('/', as('player@example.com'))).text(), /Chaos Maps/);
});

test('configuration from DATA_DIR files, which win over the environment', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'portal-data-'));
  await writeFile(join(dir, 'cf-api-token'), `${TOKEN}\n`);
  await writeFile(
    join(dir, 'config.json'),
    JSON.stringify({
      accountId: ACCOUNT,
      teamDomain: TEAM,
      aud: PORTAL_AUD,
      apps: [{ host: 'maps.umbraxakar.com', name: 'The Map Table', description: 'Renamed in config.', icon: 'map', path: '/control' }],
    }),
  );
  const { get } = await portal(t, { dataDir: dir, env: { CF_API_TOKEN: 'wrong', CF_ACCESS_AUD: 'wrong' } });
  const html = await (await get('/', as('dm@example.com'))).text();
  assert.match(html, /The Map Table/);
  assert.match(html, /href="https:\/\/maps\.umbraxakar\.com\/control"/);
  // Only the catalog's hosts are offered, even to the DM.
  assertNoTrace(html, 'Chaos Engine', 'engine.umbraxakar.com');
});

test('names from the catalog are escaped', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'portal-data-'));
  await writeFile(join(dir, 'cf-api-token'), TOKEN);
  await writeFile(
    join(dir, 'config.json'),
    JSON.stringify({ accountId: ACCOUNT, teamDomain: TEAM, aud: PORTAL_AUD, apps: [{ host: 'maps.umbraxakar.com', name: '<img src=x onerror=alert(1)>', path: 'javascript:alert(1)' }] }),
  );
  const { get } = await portal(t, { dataDir: dir, env: {} });
  const html = await (await get('/', as('dm@example.com'))).text();
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x/);
  assert.doesNotMatch(html, /javascript:/);
});

test('dev preview: a fake identity and a fake Cloudflare, switchable with ?as=', async (t) => {
  const { get, fetchApi } = await portal(t, { env: {}, dev: { email: 'dm@example.com', snapshot: devSnapshot() } });
  const dmPage = await (await get('/')).text();
  for (const name of ['Chaos Engine', 'Chaos Maps', 'Codex', 'Olympus']) assert.match(dmPage, new RegExp(name));
  assert.match(dmPage, /Dev preview/);
  const player = await (await get('/?as=player@example.com')).text();
  assert.match(player, /Chaos Maps/);
  assertNoTrace(player, 'Chaos Engine', 'Olympus');
  const stranger = await (await get('/?as=stranger@example.org')).text();
  assert.match(stranger, /No apps are open/);
  assert.deepEqual(fetchApi.calls, []);
});

test('dev preview is never on by default, and never off loopback', () => {
  const main = join(here, 'main.mjs');
  const run = (env) => spawnSync(process.execPath, [main], { env: { ...process.env, PORT: '0', ...env }, timeout: 5000, encoding: 'utf8' });
  const exposed = run({ PORTAL_DEV: '1', HOST: '0.0.0.0' });
  assert.equal(exposed.status, 1);
  assert.match(exposed.stderr, /loopback only/);
  const vague = run({ PORTAL_DEV: 'true', HOST: '127.0.0.1' });
  assert.equal(vague.status, 1);
});

test('the shipped stylesheet and script name no app', async () => {
  for (const file of ['portal.css', 'theme.js', 'favicon.svg']) {
    const text = await readFile(join(PUBLIC_DIR, file), 'utf8');
    assertNoTrace(text, 'engine', 'olympus', 'codex', 'chaos maps', '.umbraxakar.com');
  }
});
