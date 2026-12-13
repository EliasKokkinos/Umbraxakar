// node --test tools/   (the server has no dependencies, so neither do its tests)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { request } from 'node:http';
import { mkdtemp, mkdir, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, MAX_SNAPSHOTS } from './serve.mjs';
import { accessGateFromEnv } from './cf-access.mjs';

let appDir;
let dataDir;
let base;
let server;
let bare;
let bareBase;

before(async () => {
  appDir = await mkdtemp(join(tmpdir(), 'ce-app-'));
  dataDir = await mkdtemp(join(tmpdir(), 'ce-data-'));
  await writeFile(join(appDir, 'index.html'), '<title>Chaos Engine</title>');
  await mkdir(join(appDir, 'data'));
  await writeFile(join(appDir, 'data', 'map.json'), '{"ok":true}');

  server = createApp({ appDir, dataDir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;

  bare = createApp({ appDir });
  await new Promise((r) => bare.listen(0, '127.0.0.1', r));
  bareBase = `http://127.0.0.1:${bare.address().port}`;
});

after(async () => {
  server.close();
  bare.close();
  await rm(appDir, { recursive: true, force: true });
  await rm(dataDir, { recursive: true, force: true });
});

const put = (path, value, raw) =>
  fetch(base + path, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: raw ?? JSON.stringify(value) });

test('serves the app shell for app routes, files as files, and refuses to escape', async () => {
  for (const route of ['/dm', '/table']) {
    const r = await fetch(base + route);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /Chaos Engine/);
  }
  assert.deepEqual(await (await fetch(base + '/data/map.json')).json(), { ok: true });
  assert.equal((await fetch(base + '/missing.js')).status, 404);
  assert.equal((await fetch(base + '/..%2f..%2fetc%2fpasswd')).status, 403);
});

test('reports server storage when it has a data directory, and none without one', async () => {
  assert.deepEqual(await (await fetch(base + '/api/health')).json(), { ok: true, storage: 'server' });
  assert.equal((await fetch(bareBase + '/api/health')).status, 404);
});

test('keeps the autosave, and only real saves', async () => {
  assert.equal((await fetch(base + '/api/autosave')).status, 404);
  const save = { format: 'chaos-engine-save', version: 2, label: 'Autosave', state: { turn: 3 } };
  assert.equal((await put('/api/autosave', save)).status, 204);
  assert.deepEqual(await (await fetch(base + '/api/autosave')).json(), save);
  assert.deepEqual(JSON.parse(await readFile(join(dataDir, 'autosave.json'), 'utf8')), save);

  assert.equal((await put('/api/autosave', { hello: 1 })).status, 400);
  assert.equal((await put('/api/autosave', null, 'not json')).status, 400);
  assert.deepEqual(await (await fetch(base + '/api/autosave')).json(), save);
});

test('keeps at most ten snapshots', async () => {
  assert.deepEqual(await (await fetch(base + '/api/snapshots')).json(), []);
  const list = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, turn: 12 - i }));
  assert.equal((await put('/api/snapshots', list)).status, 204);
  const kept = await (await fetch(base + '/api/snapshots')).json();
  assert.equal(kept.length, MAX_SNAPSHOTS);
  assert.equal(kept[0].id, 's0');
  assert.equal((await put('/api/snapshots', { not: 'a list' })).status, 400);
});

test('portraits: add, remove, replace all; ids and images are checked', async () => {
  assert.equal((await put('/api/portraits/uruk', { dataUrl: 'data:image/jpeg;base64,UUU' })).status, 204);
  assert.equal((await put('/api/portraits/karsa-orlong', { dataUrl: 'data:image/jpeg;base64,KKK' })).status, 204);
  assert.deepEqual(Object.keys(await (await fetch(base + '/api/portraits')).json()).sort(), ['karsa-orlong', 'uruk']);

  assert.equal((await fetch(base + '/api/portraits/uruk', { method: 'DELETE' })).status, 204);
  assert.deepEqual(await (await fetch(base + '/api/portraits')).json(), { 'karsa-orlong': 'data:image/jpeg;base64,KKK' });

  assert.equal((await put('/api/portraits/..%2fescape', { dataUrl: 'data:image/png;base64,A' })).status, 400);
  assert.equal((await put('/api/portraits/uruk', { dataUrl: 'javascript:alert(1)' })).status, 400);

  assert.equal((await put('/api/portraits', { korlat: 'data:image/png;base64,C' })).status, 204);
  assert.deepEqual(await (await fetch(base + '/api/portraits')).json(), { korlat: 'data:image/png;base64,C' });
});

test('concurrent portrait uploads are all kept', async () => {
  await put('/api/portraits', {});
  const ids = Array.from({ length: 15 }, (_, i) => `hero-${i}`);
  await Promise.all(ids.map((id) => put(`/api/portraits/${id}`, { dataUrl: `data:image/png;base64,${id}` })));
  assert.deepEqual(Object.keys(await (await fetch(base + '/api/portraits')).json()).sort(), [...ids].sort());
});

test('writes are atomic: no temporary files are left behind', async () => {
  assert.deepEqual((await readdir(dataDir)).filter((f) => f.endsWith('.tmp')), []);
});

test('refuses bodies over the size limit', async () => {
  const huge = 'x'.repeat(33 * 1024 * 1024);
  const r = await put('/api/snapshots', null, `["${huge}"]`).catch(() => ({ status: 413 }));
  assert.equal(r.status, 413);
});

// ---------------------------------------------------------------- Cloudflare Access

const TEAM = 'umbraxakar-test.cloudflareaccess.com';
const AUD = 'engine-aud-0123456789abcdef';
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
  const access = accessGateFromEnv(env, { fetchJwks: jwks });
  const s = createApp({ appDir, dataDir, access });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  t.after(() => s.close());
  return `http://127.0.0.1:${s.address().port}`;
}

test('access: off unless both CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD are set', async (t) => {
  assert.equal(accessGateFromEnv({}), null);
  assert.equal(accessGateFromEnv({ CF_ACCESS_TEAM_DOMAIN: TEAM }), null);
  assert.equal(accessGateFromEnv({ CF_ACCESS_AUD: AUD }), null);
  const off = await accessServer(t, {});
  assert.equal(await hit(off, '/dm', { host: 'engine.umbraxakar.com' }), 200);
});

test('access: a valid token for this app passes, on the public host and on the LAN', async (t) => {
  const on = await accessServer(t);
  assert.equal(await hit(on, '/dm', { host: 'engine.umbraxakar.com', token: accessToken() }), 200);
  assert.equal(await hit(on, '/api/snapshots', { host: 'engine.umbraxakar.com', token: accessToken() }), 200);
  assert.equal(await hit(on, '/table', { host: 'umbrel.local:7400', token: accessToken() }), 200);
});

test('access: an invalid token is refused wherever it is sent', async (t) => {
  const on = await accessServer(t);
  for (const token of ['junk', accessToken({ aud: ['maps-aud'] }), accessToken({ exp: 1 }), accessToken({ iss: 'https://other.cloudflareaccess.com' })]) {
    assert.equal(await hit(on, '/dm', { host: 'engine.umbraxakar.com', token }), 403);
    assert.equal(await hit(on, '/dm', { host: 'umbrel.local:7400', token }), 403);
  }
});

test('access: the public host without a token is refused, the app and its data alike', async (t) => {
  const on = await accessServer(t);
  for (const path of ['/', '/dm', '/table', '/data/map.json', '/api/autosave', '/api/portraits']) {
    assert.equal(await hit(on, path, { host: 'engine.umbraxakar.com' }), 403, path);
  }
  assert.equal(await hit(on, '/dm', { host: 'umbrel.local', headers: { 'x-forwarded-host': 'engine.umbraxakar.com' } }), 403);
});

test('access: the LAN without a token passes, unless ALLOW_LAN=false', async (t) => {
  const on = await accessServer(t);
  for (const host of ['umbrel.local:7400', '192.168.1.20:7400', '100.78.163.65:7400', 'localhost:4200']) {
    assert.equal(await hit(on, '/dm', { host }), 200, host);
  }
  assert.equal(await hit(on, '/dm', { host: 'example.org' }), 403);
  const strict = await accessServer(t, { ...ACCESS_ENV, ALLOW_LAN: 'false' });
  assert.equal(await hit(strict, '/dm', { host: 'umbrel.local:7400' }), 403);
  assert.equal(await hit(strict, '/dm', { host: 'umbrel.local:7400', token: accessToken() }), 200);
});

test('access: the health check stays open', async (t) => {
  const strict = await accessServer(t, { ...ACCESS_ENV, ALLOW_LAN: 'false' });
  assert.equal(await hit(strict, '/api/health', { host: 'engine.umbraxakar.com' }), 200);
});
