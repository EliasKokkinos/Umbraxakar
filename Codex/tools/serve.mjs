// Serves the built Codex. No dependencies: plain Node.
//
//   Local:           node tools/serve.mjs 7402
//   Umbrel (Docker): APP_DIR=/app/browser HOST=0.0.0.0 PORT=7402 node serve.mjs
//
// Purely static, like the Chaos Maps server it was taken from. The Codex is generated
// from the archive at build time and the Forge records nothing, so the image holds the
// whole app and there is nothing on the Umbrel's disk to back up.
//
// Cloudflare Access (cf-access.mjs): with CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD both set,
// every request but /api/health is checked first. A request that carries an Access token, or
// that names the public domain (PUBLIC_DOMAIN, default umbraxakar.com), needs a valid token
// for this app, or it gets 403. On the LAN and the tailnet a request without a token still
// passes, unless ALLOW_LAN=false. Without the two variables nothing changes.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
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
  // The Company's character sheets: a PDF opens in the browser's own viewer, an Aurora
  // Builder file is only ever saved.
  '.pdf': 'application/pdf',
  '.dnd5e': 'application/octet-stream',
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

/** `options.access`, when given, is the Cloudflare Access gate from cf-access.mjs. */
export function createApp(appDir, options = {}) {
  const indexPath = join(resolve(appDir), 'index.html');
  const access = options.access ?? null;

  return async function handle(req, res) {
    const url = req.url ?? '/';

    if (access && url.split('?')[0] !== '/api/health' && !(await access.check(req)).allow) {
      refuse(res);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD' }).end();
      return;
    }

    if (url.split('?')[0] === '/api/health') {
      const body = JSON.stringify({ app: 'codex', storage: 'none', ok: true });
      res.writeHead(200, { 'content-type': TYPES['.json'], 'cache-control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : body);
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
      // `/forge` and every dossier page are client-side routes: hand back the app shell. A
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

export function startServer({ appDir, host, port, access }) {
  const app = createApp(appDir, { access });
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
  const port = Number(process.argv[2] ?? process.env['PORT'] ?? 7402);
  const host = process.env['HOST'] ?? '127.0.0.1';
  const appDir = process.env['APP_DIR'] ?? resolve('dist/codex/browser');
  const access = accessGateFromEnv(process.env);
  console.log(describeGate(access));
  const server = await startServer({ appDir, host, port, access });
  const shown = host === '0.0.0.0' ? 'localhost' : host;
  console.log(`The Codex on http://${shown}:${port}/  (the Forge: /forge)`);
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => server.close(() => process.exit(0)));
  }
}
