// node --test tools/serve.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { looksLikeAsset, resolvePath, startServer } from './serve.mjs';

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
