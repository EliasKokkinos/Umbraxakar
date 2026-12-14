// node --test tools/serve.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { request } from 'node:http';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { looksLikeAsset, resolvePath, startServer } from './serve.mjs';
import { accessGateFromEnv } from './cf-access.mjs';

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'codex-'));
  await writeFile(join(dir, 'index.html'), '<!doctype html><title>The Codex</title>');
  await writeFile(join(dir, 'main-ABCD1234.js'), 'console.log(1)');
  await writeFile(join(dir, 'styles.css'), 'body{}');
  await mkdir(join(dir, 'portraits'), { recursive: true });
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
  assert.equal(looksLikeAsset('/forge'), false);
  assert.equal(looksLikeAsset('/npc/anomander-rake'), false);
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
  for (const route of ['/forge', '/npc/anomander-rake']) {
    const res = await fetch(base + route);
    assert.equal(res.status, 200, `${route} should serve the shell`);
    assert.match(await res.text(), /The Codex/);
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

test('a character sheet opens as a PDF, and an Aurora file is served as a download', async (t) => {
  const dir = await fixture();
  await mkdir(join(dir, 'company', 'sheets', 'tessaly'), { recursive: true });
  await writeFile(join(dir, 'company', 'sheets', 'tessaly', 'tessaly-9.pdf'), '%PDF-1.4');
  await writeFile(join(dir, 'company', 'sheets', 'tessaly', 'tessaly.dnd5e'), '<character />');
  const server = await startServer({ appDir: dir, host: '127.0.0.1', port: 0 });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const pdf = await fetch(`${base}/company/sheets/tessaly/tessaly-9.pdf`);
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  const aurora = await fetch(`${base}/company/sheets/tessaly/tessaly.dnd5e`);
  assert.equal(aurora.status, 200);
  assert.equal(aurora.headers.get('content-type'), 'application/octet-stream');
  // A missing sheet is a 404, never the app shell.
  assert.equal((await fetch(`${base}/company/sheets/tessaly/gone.pdf`)).status, 404);
});

test('fingerprinted assets cache hard, the shell never does', async (t) => {
  const dir = await fixture();
  const server = await startServer({ appDir: dir, host: '127.0.0.1', port: 0 });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const asset = await fetch(`${base}/main-ABCD1234.js`);
  assert.match(asset.headers.get('cache-control'), /immutable/);

  // If the shell were cached, a deploy would leave the DM on the old build.
  const shell = await fetch(`${base}/forge`);
  assert.equal(shell.headers.get('cache-control'), 'no-cache');
});

test('health endpoint answers for the deploy check and the container probe', async (t) => {
  const dir = await fixture();
  const server = await startServer({ appDir: dir, host: '127.0.0.1', port: 0 });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { app: 'codex', storage: 'none', ok: true });
});

test('rejects methods that are not reads', async (t) => {
  const dir = await fixture();
  const server = await startServer({ appDir: dir, host: '127.0.0.1', port: 0 });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const res = await fetch(`${base}/`, { method: 'POST' });
  assert.equal(res.status, 405);
});

// ---- Cloudflare Access ----

const TEAM = 'umbraxakar-test.cloudflareaccess.com';
const AUD = 'codex-aud-0123456789abcdef';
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
  const body = part({ aud: [AUD], iss: `https://${TEAM}`, email: 'player@example.com', exp: now + 600, nbf: now, iat: now, ...claims });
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
  const dir = await fixture();
  const access = accessGateFromEnv(env, { fetchJwks: jwks });
  const server = await startServer({ appDir: dir, host: '127.0.0.1', port: 0, access });
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}

test('access: off unless both CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD are set', async (t) => {
  assert.equal(accessGateFromEnv({}), null);
  assert.equal(accessGateFromEnv({ CF_ACCESS_TEAM_DOMAIN: TEAM }), null);
  assert.equal(accessGateFromEnv({ CF_ACCESS_AUD: AUD }), null);
  const off = await accessServer(t, {});
  assert.equal(await hit(off, '/forge', { host: 'codex.umbraxakar.com' }), 200);
});

test('access: a valid token for this app passes, on the public host and on the LAN', async (t) => {
  const on = await accessServer(t);
  assert.equal(await hit(on, '/forge', { host: 'codex.umbraxakar.com', token: accessToken() }), 200);
  assert.equal(await hit(on, '/main-ABCD1234.js', { host: 'codex.umbraxakar.com', token: accessToken() }), 200);
  assert.equal(await hit(on, '/npc/anomander-rake', { host: 'umbrel.local:7402', token: accessToken() }), 200);
});

test('access: an invalid token is refused wherever it is sent', async (t) => {
  const on = await accessServer(t);
  for (const token of ['junk', accessToken({ aud: ['maps-aud'] }), accessToken({ exp: 1 }), accessToken({ iss: 'https://other.cloudflareaccess.com' })]) {
    assert.equal(await hit(on, '/forge', { host: 'codex.umbraxakar.com', token }), 403);
    assert.equal(await hit(on, '/forge', { host: 'umbrel.local:7402', token }), 403);
  }
});

test('access: the public host without a token is refused, routes and assets alike', async (t) => {
  const on = await accessServer(t);
  for (const path of ['/', '/forge', '/main-ABCD1234.js', '/styles.css']) {
    assert.equal(await hit(on, path, { host: 'codex.umbraxakar.com' }), 403, path);
  }
  assert.equal(await hit(on, '/', { host: 'umbrel.local', headers: { 'x-forwarded-host': 'codex.umbraxakar.com' } }), 403);
});

test('access: the LAN without a token passes, unless ALLOW_LAN=false', async (t) => {
  const on = await accessServer(t);
  for (const host of ['umbrel.local:7402', '192.168.1.20:7402', '100.78.163.65:7402', 'localhost:7402']) {
    assert.equal(await hit(on, '/forge', { host }), 200, host);
  }
  assert.equal(await hit(on, '/forge', { host: 'example.org' }), 403);
  const strict = await accessServer(t, { ...ACCESS_ENV, ALLOW_LAN: 'false' });
  assert.equal(await hit(strict, '/forge', { host: 'umbrel.local:7402' }), 403);
  assert.equal(await hit(strict, '/forge', { host: 'umbrel.local:7402', token: accessToken() }), 200);
});

test('access: the health check stays open', async (t) => {
  const strict = await accessServer(t, { ...ACCESS_ENV, ALLOW_LAN: 'false' });
  assert.equal(await hit(strict, '/api/health', { host: 'codex.umbraxakar.com' }), 200);
});
