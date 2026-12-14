// node --test tools/serve.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { request } from 'node:http';
import { mkdtemp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  KEY_HEADER,
  LIMITS,
  keyMatches,
  looksLikeAsset,
  matchHeader,
  revisionOf,
  sniffMap,
  resolveDmKey,
  resolvePath,
  sniffImage,
  startServer,
} from './serve.mjs';
import { accessGateFromEnv } from './cf-access.mjs';

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'chaos-maps-'));
  await writeFile(join(dir, 'index.html'), '<!doctype html><title>Chaos Maps</title>');
  await writeFile(join(dir, 'main-ABCD1234.js'), 'console.log(1)');
  await writeFile(join(dir, 'styles.css'), 'body{}');
  await mkdir(join(dir, 'maps'), { recursive: true });
  return dir;
}

test('resolvePath keeps requests inside the app directory', () => {
  const root = resolve('/srv/app');
  assert.equal(resolvePath(root, '/index.html'), join(root, 'index.html'));
  assert.equal(resolvePath(root, '/'), root);

  // Traversal, in the shapes that actually get tried.
  assert.equal(resolvePath(root, '/../secret'), join(root, 'secret'));
  assert.equal(resolvePath(root, '/../../etc/passwd'), join(root, 'etc', 'passwd'));
  assert.equal(resolvePath(root, '/%2e%2e%2f%2e%2e%2fetc/passwd'), join(root, 'etc', 'passwd'));
  // Normalisation happens before the root check, so these land inside rather than escaping.
  for (const path of ['/../secret', '/a/../../b', '/%2e%2e/x']) {
    const got = resolvePath(root, path);
    assert.ok(got === root || got.startsWith(root), `${path} escaped to ${got}`);
  }
});

test('resolvePath refuses malformed and NUL-bearing paths', () => {
  const root = resolve('/srv/app');
  assert.equal(resolvePath(root, '/%ZZ'), null);
  assert.equal(resolvePath(root, '/a%00b'), null);
});

test('looksLikeAsset separates routes from files', () => {
  assert.equal(looksLikeAsset('/control'), false);
  assert.equal(looksLikeAsset('/present'), false);
  assert.equal(looksLikeAsset('/main-ABCD1234.js'), true);
  assert.equal(looksLikeAsset('/styles.css?v=2'), true);
});

test('serves the app and both client routes', async (t) => {
  const dir = await fixture();
  const server = await startServer({ appDir: dir, host: '127.0.0.1', port: 0 });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const index = await fetch(`${base}/`);
  assert.equal(index.status, 200);
  assert.match(index.headers.get('content-type'), /text\/html/);

  // The DM and TV routes are client-side; both must return the shell, not a 404.
  for (const route of ['/control', '/present']) {
    const res = await fetch(base + route);
    assert.equal(res.status, 200, `${route} should serve the shell`);
    assert.match(await res.text(), /Chaos Maps/);
  }
});

test('a missing asset is a 404, never the HTML shell', async (t) => {
  const dir = await fixture();
  const server = await startServer({ appDir: dir, host: '127.0.0.1', port: 0 });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  // Answering a missing script with HTML turns a deploy slip into a baffling parse error.
  const res = await fetch(`${base}/missing-DEADBEEF.js`);
  assert.equal(res.status, 404);
});

test('fingerprinted assets cache hard, the shell never does', async (t) => {
  const dir = await fixture();
  const server = await startServer({ appDir: dir, host: '127.0.0.1', port: 0 });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const asset = await fetch(`${base}/main-ABCD1234.js`);
  assert.match(asset.headers.get('cache-control'), /immutable/);

  // If the shell were cached, a deploy would leave the DM on the old build.
  const shell = await fetch(`${base}/control`);
  assert.equal(shell.headers.get('cache-control'), 'no-cache');
});

test('health endpoint answers for the deploy check and the container probe', async (t) => {
  const dir = await fixture();
  const server = await startServer({ appDir: dir, host: '127.0.0.1', port: 0 });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { app: 'chaos-maps', storage: 'browser', ok: true });
});

test('rejects methods that are not reads', async (t) => {
  const dir = await fixture();
  const server = await startServer({ appDir: dir, host: '127.0.0.1', port: 0 });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const res = await fetch(`${base}/`, { method: 'POST' });
  assert.equal(res.status, 405);
});

// ---- the data API ----

const KEY = 'correct-horse-battery-staple';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

async function dataServer(t) {
  const app = await fixture();
  const dir = await mkdtemp(join(tmpdir(), 'chaos-maps-data-'));
  const server = await startServer({ appDir: app, host: '127.0.0.1', port: 0, data: { dir, key: KEY } });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (path, init = {}) =>
    fetch(base + path, { ...init, headers: { [KEY_HEADER]: KEY, ...(init.headers ?? {}) } });
  return { base, dir, call };
}

test('health says where data lives, and needs no key', async (t) => {
  const { base } = await dataServer(t);
  const res = await fetch(`${base}/api/health`);
  assert.deepEqual(await res.json(), { app: 'chaos-maps', storage: 'server', ok: true });
});

test('without DATA_DIR every data route is absent', async (t) => {
  const dir = await fixture();
  const server = await startServer({ appDir: dir, host: '127.0.0.1', port: 0 });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${base}/api/data/sessions`)).status, 404);
  assert.equal((await fetch(`${base}/api/media`, { method: 'POST', body: PNG })).status, 404);
});

test('every data route needs the DM key', async (t) => {
  const { base, call } = await dataServer(t);
  for (const [path, method] of [
    ['/api/auth', 'GET'],
    ['/api/data/sessions', 'GET'],
    ['/api/data/sessions', 'PUT'],
    ['/api/revisions', 'GET'],
    ['/api/maps', 'GET'],
    ['/api/maps', 'POST'],
    [`/api/maps/${'a'.repeat(64)}.mp4`, 'GET'],
    ['/api/media', 'POST'],
    [`/api/media/${'a'.repeat(64)}.png`, 'GET'],
  ]) {
    const none = await fetch(base + path, { method, body: method === 'GET' ? undefined : '{}' });
    assert.equal(none.status, 401, `${method} ${path} without a key`);
    const wrong = await fetch(base + path, {
      method,
      body: method === 'GET' ? undefined : '{}',
      headers: { [KEY_HEADER]: 'guess' },
    });
    assert.equal(wrong.status, 401, `${method} ${path} with a wrong key`);
  }
  assert.equal((await call('/api/auth')).status, 204);
});

test('keys compare exactly', () => {
  assert.equal(keyMatches(KEY, KEY), true);
  assert.equal(keyMatches(KEY + ' ', KEY), false);
  assert.equal(keyMatches(undefined, KEY), false);
  assert.equal(keyMatches('', ''), false);
});

test('documents round-trip, start as null, and only the five exist', async (t) => {
  const { call, dir } = await dataServer(t);
  assert.equal(await (await call('/api/data/sessions')).json(), null);

  const sessions = [{ id: 's1', name: 'Session 72' }];
  const put = await call('/api/data/sessions', { method: 'PUT', body: JSON.stringify(sessions) });
  assert.equal(put.status, 200);
  assert.deepEqual(await (await call('/api/data/sessions')).json(), sessions);
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'sessions.json'), 'utf8')), sessions);
  // No temporary files are left behind by the atomic write.
  assert.deepEqual((await readdir(dir)).filter((f) => f.endsWith('.tmp')), []);

  // The bestiary (monsters and the party) is the fifth document.
  const bestiary = { monsters: [], party: [{ id: 'p1', name: 'Morrow' }] };
  assert.equal((await call('/api/data/bestiary', { method: 'PUT', body: JSON.stringify(bestiary) })).status, 200);
  assert.deepEqual(await (await call('/api/data/bestiary')).json(), bestiary);

  assert.equal((await call('/api/data/secrets')).status, 404);
  assert.equal((await call('/api/data/sessions', { method: 'PUT', body: 'not json' })).status, 400);
  assert.equal((await call('/api/data/sessions', { method: 'PUT', body: '"a string"' })).status, 400);
  assert.equal((await call('/api/data/sessions', { method: 'DELETE' })).status, 405);
});

test('a document carries its revision, and If-Match refuses a stale write', async (t) => {
  const { call } = await dataServer(t);
  const first = await call('/api/data/bestiary');
  assert.equal(first.headers.get('etag'), '"none"');

  // Written blind, as the app always did: still accepted.
  const v1 = { monsters: [], party: [] };
  const put1 = await call('/api/data/bestiary', { method: 'PUT', body: JSON.stringify(v1) });
  const rev1 = (await put1.json()).revision;
  assert.equal(rev1, revisionOf(JSON.stringify(v1)));
  assert.equal(put1.headers.get('etag'), `"${rev1}"`);
  assert.equal((await call('/api/data/bestiary')).headers.get('etag'), `"${rev1}"`);

  // The bridge writes at rev1.
  const v2 = { monsters: [], party: [{ id: 'p1', name: 'Morrow' }] };
  const put2 = await call('/api/data/bestiary', { method: 'PUT', headers: { 'if-match': `"${rev1}"` }, body: JSON.stringify(v2) });
  assert.equal(put2.status, 200);
  const rev2 = (await put2.json()).revision;

  // The app, still at rev1, is refused and told the current revision; nothing is lost.
  const stale = await call('/api/data/bestiary', { method: 'PUT', headers: { 'if-match': `"${rev1}"` }, body: JSON.stringify(v1) });
  assert.equal(stale.status, 412);
  assert.equal((await stale.json()).revision, rev2);
  assert.deepEqual(await (await call('/api/data/bestiary')).json(), v2);

  // * means "whatever is there".
  assert.equal((await call('/api/data/bestiary', { method: 'PUT', headers: { 'if-match': '*' }, body: JSON.stringify(v1) })).status, 200);
});

test('concurrent writes at one revision: exactly one wins', async (t) => {
  const { call } = await dataServer(t);
  const rev = (await (await call('/api/data/cast', { method: 'PUT', body: '[]' })).json()).revision;
  const results = await Promise.all(
    [1, 2, 3, 4].map((n) =>
      call('/api/data/cast', { method: 'PUT', headers: { 'if-match': `"${rev}"` }, body: JSON.stringify([{ id: `c${n}`, name: `N${n}` }]) }),
    ),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 412, 412, 412]);
});

test('revisions lists every document and follows writes', async (t) => {
  const { call } = await dataServer(t);
  const before = (await (await call('/api/revisions')).json()).revisions;
  assert.deepEqual(Object.keys(before).sort(), ['bestiary', 'cast', 'handouts', 'presets', 'sessions']);
  assert.equal(before.sessions, 'none');
  await call('/api/data/sessions', { method: 'PUT', body: '[]' });
  const after = (await (await call('/api/revisions')).json()).revisions;
  assert.equal(after.sessions, revisionOf('[]'));
  assert.equal(after.cast, 'none');
  assert.equal((await call('/api/revisions', { method: 'POST' })).status, 405);
});

test('sniffMap knows images and videos by their bytes', () => {
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from('ftypisom'), Buffer.alloc(20)]);
  assert.equal(sniffMap(mp4), 'mp4');
  assert.equal(sniffMap(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0])), 'webm');
  assert.equal(sniffMap(PNG), 'png');
  assert.equal(sniffMap(Buffer.from('<svg></svg>')), null);
});

test('maps are stored by content, listed, served and deleted', async (t) => {
  const { call, dir } = await dataServer(t);
  const video = Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from('ftypM4V '), Buffer.alloc(5000, 7)]);
  const up = await call('/api/maps', { method: 'POST', body: video });
  assert.equal(up.status, 201);
  const { id, size, type } = await up.json();
  assert.match(id, /^[a-f0-9]{64}\.mp4$/);
  assert.equal(size, video.length);
  assert.equal(type, 'video/mp4');
  assert.equal((await call('/api/maps', { method: 'POST', body: video })).status, 201, 'the same map twice is one file');
  assert.deepEqual((await (await call('/api/maps')).json()).maps, [{ id, size: video.length }]);
  assert.deepEqual(await readdir(join(dir, 'maps')), [id], 'no temporary file is left behind');

  const back = await call(`/api/maps/${id}`);
  assert.equal(back.headers.get('content-type'), 'video/mp4');
  assert.equal(back.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await back.arrayBuffer()), video);

  const image = await (await call('/api/maps', { method: 'POST', body: PNG })).json();
  assert.match(image.id, /\.png$/);

  const refused = await call('/api/maps', { method: 'POST', body: '<html>not a map</html>' });
  assert.equal(refused.status, 415);
  assert.equal((await readdir(join(dir, 'maps'))).length, 2, 'a refused upload leaves nothing');

  assert.equal((await call(`/api/maps/${id}`, { method: 'DELETE' })).status, 204);
  assert.equal((await call(`/api/maps/${id}`)).status, 404);
  assert.equal((await call('/api/maps/..%2Fdm-key')).status, 400);
  assert.equal((await call(`/api/maps/${'a'.repeat(64)}.exe`)).status, 400);
});

test('a map over the cap is refused and leaves nothing', async (t) => {
  const { call, dir } = await dataServer(t);
  const cap = LIMITS.map;
  LIMITS.map = 1000;
  t.after(() => (LIMITS.map = cap));
  const res = await call('/api/maps', { method: 'POST', body: Buffer.concat([PNG, Buffer.alloc(5000)]) });
  assert.equal(res.status, 413);
  assert.deepEqual(await readdir(join(dir, 'maps')).catch(() => []), []);
});

test('matchHeader reads ETag forms', () => {
  assert.equal(matchHeader('"abc"'), 'abc');
  assert.equal(matchHeader('W/"abc"'), 'abc');
  assert.equal(matchHeader('*'), '*');
  assert.equal(matchHeader(''), null);
  assert.equal(matchHeader(undefined), null);
});

test('document and media paths cannot escape the data folder', async (t) => {
  const { call } = await dataServer(t);
  for (const path of [
    '/api/data/..%2F..%2Fetc%2Fpasswd',
    '/api/data/../presets',
    '/api/data/sessions.json',
    '/api/data/%2e%2e',
  ]) {
    const res = await call(path);
    assert.ok([400, 404].includes(res.status), `${path} answered ${res.status}`);
  }
  for (const id of ['..%2F..%2Fdm-key', '..%2Fsessions.json', 'dm-key', `${'a'.repeat(64)}.svg`, `${'A'.repeat(64)}.png`]) {
    const res = await call(`/api/media/${id}`);
    assert.equal(res.status, 400, `media id ${id} answered ${res.status}`);
  }
});

test('images are sniffed, stored by content and served back', async (t) => {
  const { call } = await dataServer(t);
  const up = await call('/api/media', { method: 'POST', body: PNG, headers: { 'content-type': 'image/png' } });
  assert.equal(up.status, 201);
  const { id, type } = await up.json();
  assert.match(id, /^[a-f0-9]{64}\.png$/);
  assert.equal(type, 'image/png');

  // The same bytes again give the same id: nothing is stored twice.
  const again = await call('/api/media', { method: 'POST', body: PNG });
  assert.equal((await again.json()).id, id);

  const back = await call(`/api/media/${id}`);
  assert.equal(back.status, 200);
  assert.equal(back.headers.get('content-type'), 'image/png');
  assert.equal(back.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await back.arrayBuffer()), PNG);

  assert.equal((await call(`/api/media/${id}`, { method: 'DELETE' })).status, 204);
  assert.equal((await call(`/api/media/${id}`)).status, 404);
});

test('an upload that is not an image is refused, whatever it claims', async (t) => {
  const { call } = await dataServer(t);
  for (const body of ['<svg onload=alert(1)>', '<!doctype html><script>', 'GIF']) {
    const res = await call('/api/media', { method: 'POST', body, headers: { 'content-type': 'image/png' } });
    assert.equal(res.status, 415, `${body} answered ${res.status}`);
  }
});

test('size limits hold for images and documents', async (t) => {
  const { call } = await dataServer(t);
  const huge = Buffer.alloc(LIMITS.image + 1);
  PNG.copy(huge);
  assert.equal((await call('/api/media', { method: 'POST', body: huge })).status, 413);
  const big = JSON.stringify({ x: 'a'.repeat(LIMITS.json) });
  assert.equal((await call('/api/data/presets', { method: 'PUT', body: big })).status, 413);
});

test('sniffImage knows the five formats by their bytes', () => {
  assert.equal(sniffImage(PNG), 'png');
  assert.equal(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'jpg');
  assert.equal(sniffImage(Buffer.from('GIF89a......')), 'gif');
  assert.equal(sniffImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 ')), 'webp');
  assert.equal(sniffImage(Buffer.from('\0\0\0\x1cftypavif')), 'avif');
  assert.equal(sniffImage(Buffer.from('<svg/>')), null);
});

test('the DM key is generated once and then kept', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'chaos-maps-key-'));
  const first = await resolveDmKey(dir, undefined);
  assert.ok(first.key.length >= 20);
  assert.equal(first.from, join(dir, 'dm-key'));
  const second = await resolveDmKey(dir, '');
  assert.equal(second.key, first.key);
  assert.deepEqual(await resolveDmKey(dir, '  from-env  '), { key: 'from-env', from: 'env' });
});

// ---- Cloudflare Access ----

const TEAM = 'umbraxakar-test.cloudflareaccess.com';
const AUD = 'maps-aud-0123456789abcdef';
const ACCESS_ENV = { CF_ACCESS_TEAM_DOMAIN: TEAM, CF_ACCESS_AUD: AUD };
const signingKey = (() => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return { privateKey, jwk: { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' } };
})();
const jwks = async () => ({ keys: [signingKey.jwk] });

function accessToken(claims = {}) {
  const now = Math.floor(Date.now() / 1000);
  const part = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const head = part({ alg: 'RS256', kid: 'k1', typ: 'JWT' });
  const body = part({ aud: [AUD], iss: `https://${TEAM}`, email: 'dm@example.com', exp: now + 600, nbf: now, iat: now, ...claims });
  return `${head}.${body}.${sign('RSA-SHA256', Buffer.from(`${head}.${body}`), signingKey.privateKey).toString('base64url')}`;
}

/** A GET with the Host and token of our choosing (fetch will not send a chosen Host). */
function hit(base, path, { host, token, headers = {} } = {}) {
  return new Promise((done, fail) => {
    const h = { ...headers };
    if (host) h.host = host;
    if (token) h['cf-access-jwt-assertion'] = token;
    const req = request(base + path, { headers: h }, (res) => {
      res.resume();
      res.on('end', () => done(res.statusCode));
    });
    req.on('error', fail);
    req.end();
  });
}

async function accessServer(t, env = ACCESS_ENV) {
  const app = await fixture();
  const dir = await mkdtemp(join(tmpdir(), 'chaos-maps-access-'));
  const access = accessGateFromEnv(env, { fetchJwks: jwks });
  const server = await startServer({ appDir: app, host: '127.0.0.1', port: 0, data: { dir, key: KEY }, access });
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}

test('access: off unless both CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD are set', async (t) => {
  assert.equal(accessGateFromEnv({}), null);
  assert.equal(accessGateFromEnv({ CF_ACCESS_TEAM_DOMAIN: TEAM }), null);
  assert.equal(accessGateFromEnv({ CF_ACCESS_AUD: AUD }), null);
  // Off: the public host without a token is served as before.
  const base = await accessServer(t, {});
  assert.equal(await hit(base, '/control', { host: 'maps.umbraxakar.com' }), 200);
});

test('access: a valid token for this app passes, on the public host and on the LAN', async (t) => {
  const base = await accessServer(t);
  assert.equal(await hit(base, '/control', { host: 'maps.umbraxakar.com', token: accessToken() }), 200);
  assert.equal(await hit(base, '/present', { host: 'umbrel.local:7401', token: accessToken() }), 200);
  // The DM key is still needed on top of Access.
  assert.equal(await hit(base, '/api/auth', { host: 'maps.umbraxakar.com', token: accessToken() }), 401);
  assert.equal(await hit(base, '/api/auth', { host: 'maps.umbraxakar.com', token: accessToken(), headers: { [KEY_HEADER]: KEY } }), 204);
});

test('access: an invalid token is refused wherever it is sent', async (t) => {
  const base = await accessServer(t);
  for (const token of ['junk', accessToken({ aud: ['engine-aud'] }), accessToken({ exp: 1 }), accessToken({ iss: 'https://other.cloudflareaccess.com' })]) {
    assert.equal(await hit(base, '/control', { host: 'maps.umbraxakar.com', token }), 403);
    assert.equal(await hit(base, '/control', { host: 'umbrel.local:7401', token }), 403);
  }
});

test('access: the public host without a token is refused, routes, assets and API alike', async (t) => {
  const base = await accessServer(t);
  for (const path of ['/', '/control', '/main-ABCD1234.js', '/api/data/sessions', '/api/auth']) {
    assert.equal(await hit(base, path, { host: 'maps.umbraxakar.com' }), 403, path);
  }
  assert.equal(await hit(base, '/control', { host: 'umbraxakar.com' }), 403);
  assert.equal(await hit(base, '/control', { host: 'umbrel.local', headers: { 'x-forwarded-host': 'maps.umbraxakar.com' } }), 403);
});

test('access: the LAN without a token passes, unless ALLOW_LAN=false', async (t) => {
  const base = await accessServer(t);
  for (const host of ['umbrel.local:7401', '192.168.1.20:7401', '100.78.163.65:7401', 'localhost:7401']) {
    assert.equal(await hit(base, '/control', { host }), 200, host);
  }
  assert.equal(await hit(base, '/control', { host: 'example.org' }), 403);
  const strict = await accessServer(t, { ...ACCESS_ENV, ALLOW_LAN: 'false' });
  assert.equal(await hit(strict, '/control', { host: 'umbrel.local:7401' }), 403);
  assert.equal(await hit(strict, '/control', { host: 'umbrel.local:7401', token: accessToken() }), 200);
});

test('access: the health check stays open', async (t) => {
  const base = await accessServer(t, { ...ACCESS_ENV, ALLOW_LAN: 'false' });
  assert.equal(await hit(base, '/api/health', { host: 'maps.umbraxakar.com' }), 200);
  assert.equal(await hit(base, '/api/health', { host: 'umbrel.local:7401' }), 200);
});
