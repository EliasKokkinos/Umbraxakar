// Serves the built Chaos Maps, and optionally keeps its data. No dependencies: plain Node.
//
//   Local:           node tools/serve.mjs 4300
//   Umbrel (Docker): APP_DIR=/app/browser HOST=0.0.0.0 PORT=7401 DATA_DIR=/data node serve.mjs
//
// Without DATA_DIR the server is purely static, and the app keeps sessions, presets and
// images in the browser (IndexedDB), as it always has.
//
// With DATA_DIR it also answers a small JSON API, so every browser and every address for the
// same Umbrel sees the same sessions:
//
//   GET  /api/health              open; says whether the server stores data
//   GET  /api/auth                204 if the DM key is right, else 401
//   GET  /api/data/:doc           sessions | presets | cast | handouts | bestiary  (null if never written)
//   PUT  /api/data/:doc           replace the document (JSON, at most 5 MB)
//   GET  /api/revisions           every document's current revision, for noticing outside changes
//
// Revisions: a document's revision is a hash of its bytes, sent as its ETag. A PUT that carries
// `If-Match` is written only if the document is still at that revision, else it gets 412 and
// the current revision, so the writer can read again and merge. The app and the bridge
// (tools/bridge) both write this way, which is what lets the bridge add a monster while the
// app is open without either one losing the other's change. A PUT without `If-Match` replaces
// the document as before.
//   POST /api/media               an image body (png, jpeg, webp, gif, avif; at most 25 MB)
//   GET  /api/media/:id           the image back
//   DELETE /api/media/:id
//   POST /api/maps                a map, for a session's scene (image or video; at most 2 GB, streamed to disk)
//   GET  /api/maps                every stored map's id and size
//   GET  /api/maps/:id            the map back
//   DELETE /api/maps/:id
//
// Every route but health needs the DM key in the `x-chaos-maps-key` header. The Umbrel sits
// on the LAN and the tailnet with no login in front of the app, and these documents hold the
// DM's notes and portraits the players have not met yet. The key comes from DM_KEY, or is
// generated into DATA_DIR/dm-key on first run. The TV never needs it.
//
// Maps are stored only when the bridge (tools/bridge.mjs) uploads one for a session's scene,
// so a session built from the PC is ready at the table without a library folder. The app
// itself never uploads a map; its library stays read-only on the DM's disk. Stored maps are
// named by content (SHA-256), never by file name, and their type comes from their bytes.
//
// Cloudflare Access (cf-access.mjs): with CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD both set,
// every request but /api/health is checked before anything else, the DM key included. A
// request that carries an Access token, or that names the public domain (PUBLIC_DOMAIN,
// default umbraxakar.com), needs a valid token for this app, or it gets 403. On the LAN and
// the tailnet a request without a token still passes, unless ALLOW_LAN=false. Without the
// two variables nothing changes.
import { createServer } from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { accessGateFromEnv, describeGate, refuse } from './cf-access.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

/**
 * Resolve a URL path to a file inside the app directory, or null if it escapes.
 *
 * Exported so the tests can hammer it with traversal attempts without starting a server.
 */
export function resolvePath(appDir, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath.split('?')[0]);
  } catch {
    return null; // Malformed percent-encoding.
  }
  // A NUL byte can truncate a path inside some syscalls; refuse outright.
  if (decoded.includes('\0')) return null;
  const root = resolve(appDir);
  const target = resolve(join(root, normalize(decoded)));
  if (target !== root && !target.startsWith(root + sep)) return null;
  return target;
}

/** A request for a file (it has an extension) rather than a client-side route. */
export function looksLikeAsset(urlPath) {
  return extname(urlPath.split('?')[0]) !== '';
}

// ---- the data API ----

export const KEY_HEADER = 'x-chaos-maps-key';
export const DOCS = new Set(['sessions', 'presets', 'cast', 'handouts', 'bestiary']);
export const LIMITS = { json: 5 * 1024 * 1024, image: 25 * 1024 * 1024, map: 2 * 1024 * 1024 * 1024 };

/** A media id: the SHA-256 of the bytes plus the extension. The shape alone rules out traversal. */
export const MEDIA_ID = /^[a-f0-9]{64}\.(png|jpg|webp|gif|avif)$/;

const IMAGE_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
};

/** A stored map's id: the SHA-256 of its bytes plus the extension its bytes say it has. */
export const MAP_ID = /^[a-f0-9]{64}\.(png|jpg|webp|gif|avif|mp4|webm)$/;

const MAP_TYPES = { ...IMAGE_TYPES, mp4: 'video/mp4', webm: 'video/webm' };

/** What a map really is, from its first bytes: an image, an MP4 (and M4V), or a WebM. */
export function sniffMap(bytes) {
  const image = sniffImage(bytes);
  if (image) return image;
  const ascii = (start, end) => bytes.subarray(start, end).toString('latin1');
  if (bytes.length >= 12 && ascii(4, 8) === 'ftyp') return 'mp4';
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'webm';
  return null;
}

/**
 * Stream a request body into a temporary file in `dir`, hashing it on the way, so a map of
 * a gigabyte never sits in memory. Refused the moment it passes `limit`.
 */
function receiveFile(req, dir, limit) {
  return new Promise((done, fail) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > limit) {
      fail(new TooLarge());
      return;
    }
    const temp = join(dir, `${randomBytes(6).toString('hex')}.upload`);
    const out = createWriteStream(temp);
    const hash = createHash('sha256');
    let size = 0;
    let finished = false;
    const stop = (error) => {
      if (finished) return;
      finished = true;
      req.unpipe(out);
      out.destroy();
      void rm(temp, { force: true }).finally(() => fail(error));
    };
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        stop(new TooLarge());
        req.resume();
        return;
      }
      hash.update(chunk);
    });
    req.on('error', stop);
    out.on('error', stop);
    out.on('finish', () => {
      if (finished) return;
      finished = true;
      done({ temp, size, hash: hash.digest('hex') });
    });
    req.pipe(out);
  });
}

async function firstBytes(file, count) {
  const handle = await open(file, 'r');
  try {
    const buffer = Buffer.alloc(count);
    const { bytesRead } = await handle.read(buffer, 0, count, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

/**
 * What an image really is, from its first bytes. The declared type is not trusted: an
 * upload claiming to be a PNG that is really HTML or SVG would otherwise be served back
 * with an image type to a browser that sniffs.
 */
export function sniffImage(bytes) {
  const b = bytes;
  const ascii = (start, end) => b.subarray(start, end).toString('latin1');
  if (b.length >= 8 && b[0] === 0x89 && ascii(1, 4) === 'PNG') return 'png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length >= 6 && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) return 'gif';
  if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (b.length >= 12 && ascii(4, 8) === 'ftyp' && ['avif', 'avis'].includes(ascii(8, 12))) return 'avif';
  return null;
}

/**
 * The DM key: DM_KEY if set, otherwise one generated into DATA_DIR on first run and reused
 * after. Returns the key and where it came from, so the server can say where to find it.
 */
export async function resolveDmKey(dataDir, envKey) {
  if (envKey && envKey.trim()) return { key: envKey.trim(), from: 'env' };
  const file = join(dataDir, 'dm-key');
  const existing = await readFile(file, 'utf8').catch(() => '');
  if (existing.trim()) return { key: existing.trim(), from: file };
  const key = randomBytes(18).toString('base64url');
  await mkdir(dataDir, { recursive: true });
  await writeFile(file, key + '\n', { mode: 0o600 });
  return { key, from: file };
}

/** Constant-time comparison, so the key cannot be found a character at a time. */
export function keyMatches(given, expected) {
  if (typeof given !== 'string' || !expected) return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

class TooLarge extends Error {}

/** Read a request body, refusing it the moment it passes `limit` bytes. */
function readBody(req, limit) {
  return new Promise((done, fail) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > limit) {
      fail(new TooLarge());
      return;
    }
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        req.removeAllListeners('data');
        req.resume();
        fail(new TooLarge());
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => done(Buffer.concat(chunks)));
    req.on('error', fail);
  });
}

/** Write through a temporary file and a rename, so a crash never leaves half a document. */
async function writeAtomic(file, data) {
  const temp = `${file}.${randomBytes(6).toString('hex')}.tmp`;
  await writeFile(temp, data);
  await rename(temp, file);
}

/** A document's revision: a short hash of its bytes. `none` before it is first written. */
export function revisionOf(text) {
  return text === null ? 'none' : createHash('sha256').update(text).digest('hex').slice(0, 20);
}

/** `If-Match: "abc"` (or `W/"abc"`) to `abc`; `*` stays `*`; absent is null. */
export function matchHeader(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const v = value.trim();
  if (v === '*') return '*';
  return v.replace(/^W\//, '').replace(/^"(.*)"$/, '$1');
}

/** One write at a time per document, so a revision check and its write cannot interleave. */
function serially(locks, name, task) {
  const run = (locks.get(name) ?? Promise.resolve()).then(task, task);
  locks.set(name, run.catch(() => {}));
  return run;
}

async function readDoc(file) {
  return readFile(file, 'utf8').catch(() => null);
}

function json(res, status, body) {
  res.writeHead(status, { 'content-type': TYPES['.json'], 'cache-control': 'no-store' });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

async function handleApi(req, res, path, data) {
  const method = req.method;

  if (path === '/api/health') {
    json(res, 200, { app: 'chaos-maps', storage: data ? 'server' : 'browser', ok: true });
    return;
  }
  if (!data) {
    json(res, 404, { error: 'This server keeps no data. The app stores everything in the browser.' });
    return;
  }
  if (!keyMatches(req.headers[KEY_HEADER], data.key)) {
    json(res, 401, { error: 'The DM key is missing or wrong.' });
    return;
  }

  if (path === '/api/auth') {
    if (method !== 'GET') return json(res, 405, { error: 'GET only.' });
    res.writeHead(204, { 'cache-control': 'no-store' }).end();
    return;
  }

  if (path === '/api/revisions') {
    if (method !== 'GET') return json(res, 405, { error: 'GET only.' });
    const revisions = {};
    for (const name of DOCS) revisions[name] = await data.revision(name);
    return json(res, 200, { revisions });
  }

  const doc = /^\/api\/data\/([a-z]+)$/.exec(path);
  if (doc) {
    const name = doc[1];
    if (!DOCS.has(name)) return json(res, 404, { error: 'No such document.' });
    const file = join(data.dir, `${name}.json`);
    if (method === 'GET') {
      const text = await readDoc(file);
      res.writeHead(200, { 'content-type': TYPES['.json'], 'cache-control': 'no-store', etag: `"${revisionOf(text)}"` });
      res.end(text ?? 'null');
      return;
    }
    if (method === 'PUT') {
      const body = await readBody(req, LIMITS.json);
      let parsed;
      try {
        parsed = JSON.parse(body.toString('utf8'));
      } catch {
        return json(res, 400, { error: 'Not JSON.' });
      }
      if (parsed === null || typeof parsed !== 'object') return json(res, 400, { error: 'Expected an object or a list.' });
      const expected = matchHeader(req.headers['if-match']);
      const text = JSON.stringify(parsed);
      const outcome = await serially(data.locks, name, async () => {
        if (expected !== null && expected !== '*') {
          const current = revisionOf(await readDoc(file));
          if (current !== expected) return { conflict: current };
        }
        await writeAtomic(file, text);
        data.forget(name);
        return { revision: revisionOf(text) };
      });
      if (outcome.conflict) {
        res.setHeader('etag', `"${outcome.conflict}"`);
        return json(res, 412, { error: 'The document changed since it was read.', revision: outcome.conflict });
      }
      res.setHeader('etag', `"${outcome.revision}"`);
      json(res, 200, { ok: true, savedAt: new Date().toISOString(), revision: outcome.revision });
      return;
    }
    res.writeHead(405, { allow: 'GET, PUT' }).end();
    return;
  }

  if (path === '/api/media') {
    if (method !== 'POST') {
      res.writeHead(405, { allow: 'POST' }).end();
      return;
    }
    const body = await readBody(req, LIMITS.image);
    const ext = sniffImage(body);
    if (!ext) return json(res, 415, { error: 'Only PNG, JPEG, WebP, GIF and AVIF images are kept.' });
    const id = `${createHash('sha256').update(body).digest('hex')}.${ext}`;
    const dir = join(data.dir, 'media');
    await mkdir(dir, { recursive: true });
    const file = join(dir, id);
    if (!(await stat(file).catch(() => null))) await writeAtomic(file, body);
    json(res, 201, { id, size: body.length, type: IMAGE_TYPES[ext] });
    return;
  }

  if (path === '/api/maps') {
    const dir = join(data.dir, 'maps');
    if (method === 'GET') {
      const names = (await readdir(dir).catch(() => [])).filter((n) => MAP_ID.test(n));
      const maps = [];
      for (const id of names) maps.push({ id, size: (await stat(join(dir, id))).size });
      return json(res, 200, { maps });
    }
    if (method !== 'POST') {
      res.writeHead(405, { allow: 'GET, POST' }).end();
      return;
    }
    await mkdir(dir, { recursive: true });
    const { temp, size, hash } = await receiveFile(req, dir, LIMITS.map);
    const ext = sniffMap(await firstBytes(temp, 32));
    if (!ext) {
      await rm(temp, { force: true });
      return json(res, 415, { error: 'A map must be a PNG, JPEG, WebP, GIF or AVIF image, or an MP4 or WebM video.' });
    }
    const id = `${hash}.${ext}`;
    const file = join(dir, id);
    if (await stat(file).catch(() => null)) await rm(temp, { force: true });
    else await rename(temp, file);
    json(res, 201, { id, size, type: MAP_TYPES[ext] });
    return;
  }

  const map = /^\/api\/maps\/([^/]+)$/.exec(path);
  if (map) {
    const id = map[1];
    if (!MAP_ID.test(id)) return json(res, 400, { error: 'Not a map id.' });
    const file = join(data.dir, 'maps', id);
    if (method === 'GET') {
      const info = await stat(file).catch(() => null);
      if (!info) return json(res, 404, { error: 'No such map.' });
      res.writeHead(200, {
        'content-type': MAP_TYPES[id.split('.')[1]],
        'content-length': info.size,
        'cache-control': 'private, max-age=31536000, immutable',
        'x-content-type-options': 'nosniff',
      });
      createReadStream(file).pipe(res);
      return;
    }
    if (method === 'DELETE') {
      await rm(file, { force: true });
      res.writeHead(204).end();
      return;
    }
    res.writeHead(405, { allow: 'GET, DELETE' }).end();
    return;
  }

  const media = /^\/api\/media\/([^/]+)$/.exec(path);
  if (media) {
    const id = media[1];
    if (!MEDIA_ID.test(id)) return json(res, 400, { error: 'Not a media id.' });
    const file = join(data.dir, 'media', id);
    if (method === 'GET') {
      const bytes = await readFile(file).catch(() => null);
      if (!bytes) return json(res, 404, { error: 'No such image.' });
      res.writeHead(200, {
        'content-type': IMAGE_TYPES[id.split('.')[1]],
        'content-length': bytes.length,
        // Named by content, so it never changes; private, because it may be a spoiler.
        'cache-control': 'private, max-age=31536000, immutable',
        'x-content-type-options': 'nosniff',
      });
      res.end(bytes);
      return;
    }
    if (method === 'DELETE') {
      await rm(file, { force: true });
      res.writeHead(204).end();
      return;
    }
    res.writeHead(405, { allow: 'GET, DELETE' }).end();
    return;
  }

  json(res, 404, { error: 'No such route.' });
}

/**
 * The data folder, its key, the per-document write locks, and a revision cache keyed by each
 * file's size and modification time, so polling `/api/revisions` does not hash every document.
 */
function dataStore(dir, key) {
  const cache = new Map();
  return {
    dir,
    key,
    locks: new Map(),
    forget: (name) => cache.delete(name),
    async revision(name) {
      const file = join(dir, `${name}.json`);
      const info = await stat(file).catch(() => null);
      if (!info) return 'none';
      const seen = cache.get(name);
      if (seen && seen.size === info.size && seen.mtime === info.mtimeMs) return seen.revision;
      const revision = revisionOf(await readDoc(file));
      cache.set(name, { size: info.size, mtime: info.mtimeMs, revision });
      return revision;
    },
  };
}

/**
 * `options.data`, when given, is `{ dir, key }` and turns on the data API. Without it the
 * server is static and every data route answers 404.
 *
 * `options.access`, when given, is the Cloudflare Access gate from cf-access.mjs. Every
 * request but the health check has to pass it first.
 */
export function createApp(appDir, options = {}) {
  const indexPath = join(resolve(appDir), 'index.html');
  const data = options.data ? dataStore(resolve(options.data.dir), options.data.key) : null;
  const access = options.access ?? null;

  return async function handle(req, res) {
    const url = req.url ?? '/';
    const path = url.split('?')[0];

    if (access && path !== '/api/health' && !(await access.check(req)).allow) {
      refuse(res);
      return;
    }

    if (path === '/api' || path.startsWith('/api/')) {
      try {
        await handleApi(req, res, path, data);
      } catch (error) {
        if (error instanceof TooLarge) json(res, 413, { error: 'Too large.' });
        else throw error;
      }
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD' }).end();
      return;
    }

    const target = resolvePath(appDir, url);
    if (!target) {
      res.writeHead(400).end('Bad path');
      return;
    }

    let file = target;
    let info = await stat(file).catch(() => null);
    if (info?.isDirectory()) {
      file = join(file, 'index.html');
      info = await stat(file).catch(() => null);
    }

    if (!info?.isFile()) {
      // `/control` and `/present` are client-side routes: hand back the app shell. A
      // missing *asset* is a genuine 404 and must not be answered with HTML, or a broken
      // script tag turns into a confusing parse error instead of a clear failure.
      if (looksLikeAsset(url)) {
        res.writeHead(404).end('Not found');
        return;
      }
      file = indexPath;
      info = await stat(file).catch(() => null);
      if (!info?.isFile()) {
        res.writeHead(500).end('The app is not built.');
        return;
      }
    }

    const ext = extname(file);
    // Angular fingerprints its build output, so those may be cached hard. The shell must
    // not be, or a deploy leaves the browser on the previous version indefinitely.
    const immutable = file !== indexPath && /-[A-Z0-9]{8,}\./i.test(file);
    res.writeHead(200, {
      'content-type': TYPES[ext] ?? 'application/octet-stream',
      'content-length': info.size,
      'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(await readFile(file));
  };
}

export function startServer({ appDir, host, port, data, access }) {
  const app = createApp(appDir, { data, access });
  const server = createServer((req, res) => {
    app(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end('Server error');
    });
  });
  return new Promise((ready) => server.listen(port, host, () => ready(server)));
}

// Only run when invoked directly, so the tests can import the pieces above.
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const port = Number(process.argv[2] ?? process.env['PORT'] ?? 4300);
  const host = process.env['HOST'] ?? '127.0.0.1';
  const appDir = process.env['APP_DIR'] ?? resolve('dist/chaos-maps/browser');
  const dataDir = process.env['DATA_DIR'];
  let data;
  if (dataDir) {
    await mkdir(dataDir, { recursive: true });
    const { key, from } = await resolveDmKey(dataDir, process.env['DM_KEY']);
    data = { dir: dataDir, key };
    console.log(`Keeping data in ${resolve(dataDir)}. DM key: ${from === 'env' ? 'from DM_KEY' : `in ${from}`}`);
  }
  const access = accessGateFromEnv(process.env);
  console.log(describeGate(access));
  const server = await startServer({ appDir, host, port, data, access });
  const shown = host === '0.0.0.0' ? 'localhost' : host;
  console.log(`Chaos Maps on http://${shown}:${port}/control  (TV: /present)`);
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => server.close(() => process.exit(0)));
  }
}
