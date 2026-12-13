// The HTTP side of the Portal. No dependencies: plain Node 24.
//
//   GET /api/health   open; says the Portal is up and whether it is configured
//   GET /             the page: a greeting and the tiles for the apps this user may open
//   GET /assets/...   the stylesheet, the theme toggle, the font and the favicon
//
// Every route but health needs a valid Cloudflare Access token for the Portal's own AUD.
// Without one the answer is a plain 403, assets included. There is no LAN exception here:
// the Portal is only ever meant to be reached through Cloudflare.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACCESS_HEADER, createAccessVerifier, fetchJwksOverHttps, refuse } from './cf-access.mjs';
import { createSnapshotSource, loadSnapshot } from './cloudflare-api.mjs';
import { createConfigSource } from './config.mjs';
import { appRootHosts, visibleApps } from './policy.mjs';
import { renderPortal } from './render.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const PUBLIC_DIR = join(here, '..', 'public');

/** The only files /assets serves. A fixed list: nothing else in the image is reachable. */
const ASSETS = {
  '/assets/portal.css': { file: 'portal.css', type: 'text/css; charset=utf-8' },
  '/assets/theme.js': { file: 'theme.js', type: 'text/javascript; charset=utf-8' },
  '/assets/favicon.svg': { file: 'favicon.svg', type: 'image/svg+xml' },
  '/assets/fonts/inter-latin-wght-normal.woff2': { file: 'fonts/inter-latin-wght-normal.woff2', type: 'font/woff2', immutable: true },
};

const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  // The page is one user's view. Nothing may keep it for anyone else.
  'cache-control': 'private, no-store',
  vary: 'Cf-Access-Jwt-Assertion, Cookie',
  'content-security-policy':
    "default-src 'none'; style-src 'self'; script-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
};

const ERRORS = {
  config: 'The Portal is not fully configured yet. The DM has been told.',
  api: 'Cloudflare could not be asked which apps are yours. Try again in a minute.',
};

const isEmail = (v) => typeof v === 'string' && /^[^\s@]+@[^\s@]+$/.test(v);

/**
 * Builds the Portal's request handler.
 *
 * @param {{ dataDir?: string, env?: Record<string, string | undefined>, publicDir?: string,
 *           fetchJwks?: (url: string) => Promise<object>, fetchApi?: typeof fetch,
 *           dev?: { email: string, snapshot: object } | null, log?: (m: string) => void }} options
 */
export function createPortal({ dataDir, env = process.env, publicDir = PUBLIC_DIR, fetchJwks = fetchJwksOverHttps, fetchApi = fetch, dev = null, log = () => {} } = {}) {
  const config = createConfigSource({ dataDir, env });
  const snapshots = createSnapshotSource({
    load: async () => {
      const { config: c } = await config();
      return loadSnapshot({
        accountId: c.accountId,
        token: c.token,
        hosts: c.apps.map((a) => a.host),
        fetchImpl: fetchApi,
        coversHost: (app, host) => appRootHosts(app).has(host),
      });
    },
  });

  let verifier = null;
  let verifierKey = '';
  const verifierFor = (c) => {
    const key = `${c.teamDomain}|${c.aud}`;
    if (key !== verifierKey) {
      verifierKey = key;
      try {
        verifier = createAccessVerifier({ teamDomain: c.teamDomain, aud: c.aud, fetchJwks });
      } catch (e) {
        verifier = null;
        log(`Access verification is off: ${e.message}`);
      }
    }
    return verifier;
  };

  let lastLogged = '';
  const logOnce = (message) => {
    if (message !== lastLogged) log(message);
    lastLogged = message;
  };

  /** The signed-in email, or null. In dev mode, the fake identity. */
  async function identify(req, url, c) {
    if (dev) {
      const as = url.searchParams.get('as');
      return isEmail(as) ? as.toLowerCase() : dev.email;
    }
    if (!c.teamDomain || !c.aud) return null;
    const v = verifierFor(c);
    if (!v) return null;
    const raw = req.headers[ACCESS_HEADER];
    const result = await v.verify(Array.isArray(raw) ? raw[0] : raw);
    // A service token has no email: it is a machine, and machines get no tiles.
    if (!result.ok || !isEmail(result.claims.email)) return null;
    return result.claims.email.toLowerCase();
  }

  async function tilesFor(email, c, problems) {
    if (dev) return { tiles: visibleApps(c.apps, email, dev.snapshot), error: null };
    if (!c.ready) {
      logOnce(`Not configured: ${problems.join(' ')}`);
      return { tiles: [], error: ERRORS.config };
    }
    const key = `${c.accountId}|${createHash('sha256').update(c.token).digest('hex')}|${c.apps.map((a) => a.host).join(',')}`;
    const { snapshot, error } = await snapshots.get(key);
    if (error) {
      logOnce(`Cloudflare API: ${error}`);
      return { tiles: [], error: ERRORS.api };
    }
    lastLogged = '';
    return { tiles: visibleApps(c.apps, email, snapshot), error: null };
  }

  return async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'http://portal');
    const path = url.pathname;

    if (path === '/api/health') {
      const { config: c } = await config();
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ app: 'portal', ok: true, configured: Boolean(dev) || c.ready }));
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' }).end('Method not allowed\n');
      return;
    }

    const { config: c, problems } = await config();
    const email = await identify(req, url, c);
    if (!email) return refuse(res);

    const asset = ASSETS[path];
    if (asset) {
      const bytes = await readFile(join(publicDir, asset.file));
      res.writeHead(200, {
        'content-type': asset.type,
        'content-length': bytes.length,
        'cache-control': asset.immutable ? 'private, max-age=31536000, immutable' : 'private, no-cache',
        'x-content-type-options': 'nosniff',
      });
      res.end(req.method === 'HEAD' ? undefined : bytes);
      return;
    }

    if (path !== '/' && path !== '/index.html') {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }).end('Not found\n');
      return;
    }

    const { tiles, error } = await tilesFor(email, c, problems);
    const html = renderPortal({ email, tiles, error, dev: Boolean(dev) });
    res.writeHead(200, { ...PAGE_HEADERS, 'content-length': Buffer.byteLength(html) });
    res.end(req.method === 'HEAD' ? undefined : html);
  };
}

export function startPortal({ host, port, ...options }) {
  const handle = createPortal(options);
  const server = createServer((req, res) => {
    handle(req, res).catch((e) => {
      options.log?.(`Error on ${req.method} ${req.url}: ${e?.stack ?? e}`);
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Server error\n');
    });
  });
  return new Promise((ready) => server.listen(port, host, () => ready(server)));
}
