// Cloudflare Access: verifies the `Cf-Access-Jwt-Assertion` header, and decides whether a
// request may reach the app. No dependencies: plain Node 24 and node:crypto.
//
// COPIED PER APP. The same file lives in Portal/server, Chaos Maps/tools, Chaos Engine/tools,
// Codex/tools and Olympus/server, because no app may import across its folder boundary.
// Change one, copy it to the others in the same change, and keep them byte-identical.
//
// What Access sends: every request that passed an Access policy carries a JWT signed with
// RS256 by the team's keys, published at https://<team>.cloudflareaccess.com/cdn-cgi/access/certs.
// The token names the application in `aud` (its AUD tag) and the team in `iss`.
//
// The gate (`createAccessGate`) is the LAN policy every app shares:
//   - A request that carries the header must carry a valid token for this app's AUD.
//   - A request whose Host (or X-Forwarded-Host) is the public domain or under it must carry
//     one too. Without it: 403.
//   - A request without the header on a LAN host (localhost, *.local, a bare host name, a
//     private, loopback or Tailscale address, *.ts.net) passes while `allowLan` is true. That
//     keeps the home network and the tailnet working exactly as before.
//   - Any other host without the header is refused. An address we do not recognise is not
//     assumed to be the LAN.
import { createPublicKey, verify as verifySignature } from 'node:crypto';
import { isIP } from 'node:net';

export const ACCESS_HEADER = 'cf-access-jwt-assertion';
export const DEFAULT_PUBLIC_DOMAIN = 'umbraxakar.com';

/** Seconds of clock difference tolerated on `exp` and `nbf`. */
export const CLOCK_SKEW_S = 60;
/** How long fetched keys are trusted before they are fetched again anyway. */
export const KEYS_TTL_MS = 60 * 60 * 1000;
/** An unknown `kid` refetches the keys, but at most this often, so junk tokens cannot hammer Cloudflare. */
export const MIN_REFETCH_MS = 10 * 1000;
/** No real Access token comes near this; anything longer is refused before it is parsed. */
const MAX_TOKEN_LENGTH = 16 * 1024;

/**
 * The team domain as an issuer URL: accepts `team`, `team.cloudflareaccess.com` or the URL.
 * Returns null for anything else, so a typo turns the gate off loudly rather than half on.
 */
export function teamIssuer(teamDomain) {
  if (typeof teamDomain !== 'string') return null;
  let name = teamDomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (/^[a-z0-9-]+$/.test(name)) name = `${name}.cloudflareaccess.com`;
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.cloudflareaccess\.com$/.test(name)) return null;
  return `https://${name}`;
}

function base64urlJson(part) {
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

/** The JWKS from Cloudflare. Throws on anything but a 200 with a key list. */
export async function fetchJwksOverHttps(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(5000), headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`Access keys answered ${res.status}`);
  const body = await res.json();
  if (!Array.isArray(body?.keys)) throw new Error('Access keys came back without a key list');
  return body;
}

/**
 * A verifier for one application. `verify(token)` resolves to `{ ok: true, claims }` or
 * `{ ok: false, reason }`; it never throws.
 *
 * @param {{ teamDomain: string, aud: string, fetchJwks?: (url: string) => Promise<{keys: object[]}>,
 *           now?: () => number, skewSeconds?: number }} options
 */
export function createAccessVerifier({ teamDomain, aud, fetchJwks = fetchJwksOverHttps, now = Date.now, skewSeconds = CLOCK_SKEW_S }) {
  const issuer = teamIssuer(teamDomain);
  if (!issuer) throw new Error(`Not a Cloudflare Access team domain: "${teamDomain}"`);
  if (typeof aud !== 'string' || !aud.trim()) throw new Error('The Access AUD tag is empty');
  const expectedAud = aud.trim();
  const certsUrl = `${issuer}/cdn-cgi/access/certs`;

  let keys = new Map(); // kid -> KeyObject
  let fetchedAt = -Infinity;
  let inflight = null;

  const refresh = () => {
    inflight ??= (async () => {
      try {
        const body = await fetchJwks(certsUrl);
        const next = new Map();
        for (const jwk of body?.keys ?? []) {
          if (jwk?.kty !== 'RSA' || typeof jwk.kid !== 'string') continue;
          if (jwk.alg && jwk.alg !== 'RS256') continue;
          try {
            next.set(jwk.kid, createPublicKey({ key: { kty: 'RSA', n: jwk.n, e: jwk.e }, format: 'jwk' }));
          } catch {
            // A malformed key is skipped; the others still count.
          }
        }
        keys = next;
      } finally {
        // Set even on failure, so a dead endpoint is not retried on every request.
        fetchedAt = now();
        inflight = null;
      }
    })();
    return inflight;
  };

  const keyFor = async (kid) => {
    const age = now() - fetchedAt;
    if (age > KEYS_TTL_MS || (!keys.has(kid) && age > MIN_REFETCH_MS)) {
      try {
        await refresh();
      } catch {
        // Keep the keys we had; an unreachable endpoint must not lock out a known key.
      }
    }
    return keys.get(kid) ?? null;
  };

  async function verify(token) {
    if (typeof token !== 'string' || !token || token.length > MAX_TOKEN_LENGTH) return { ok: false, reason: 'no token' };
    const parts = token.split('.');
    if (parts.length !== 3 || parts.some((p) => !/^[A-Za-z0-9_-]+$/.test(p))) return { ok: false, reason: 'malformed token' };
    const header = base64urlJson(parts[0]);
    const claims = base64urlJson(parts[1]);
    if (!header || !claims || typeof claims !== 'object') return { ok: false, reason: 'malformed token' };
    // RS256 only: never `none`, never an HMAC that could be keyed with the public key.
    if (header.alg !== 'RS256') return { ok: false, reason: 'wrong algorithm' };
    if (typeof header.kid !== 'string') return { ok: false, reason: 'no key id' };

    const key = await keyFor(header.kid);
    if (!key) return { ok: false, reason: 'unknown key' };
    const signed = Buffer.from(`${parts[0]}.${parts[1]}`);
    const signature = Buffer.from(parts[2], 'base64url');
    let good = false;
    try {
      good = verifySignature('RSA-SHA256', signed, key, signature);
    } catch {
      good = false;
    }
    if (!good) return { ok: false, reason: 'bad signature' };

    if (claims.iss !== issuer) return { ok: false, reason: 'wrong issuer' };
    const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!auds.includes(expectedAud)) return { ok: false, reason: 'wrong audience' };
    const nowS = now() / 1000;
    if (typeof claims.exp !== 'number' || nowS > claims.exp + skewSeconds) return { ok: false, reason: 'expired' };
    if (claims.nbf !== undefined && (typeof claims.nbf !== 'number' || nowS < claims.nbf - skewSeconds)) {
      return { ok: false, reason: 'not yet valid' };
    }
    return { ok: true, claims };
  }

  return { verify, issuer, aud: expectedAud };
}

// ---------------------------------------------------------------------------------- hosts

/** The host names a request names, lower-cased and without ports: Host and X-Forwarded-Host. */
export function requestHosts(headers) {
  const raw = [headers?.host, headers?.['x-forwarded-host']].flatMap((v) => (Array.isArray(v) ? v : [v]));
  return raw
    .filter((v) => typeof v === 'string')
    .flatMap((v) => v.split(','))
    .map((v) => hostOnly(v))
    .filter(Boolean);
}

/** `Host` without its port, lower-cased; IPv6 brackets removed. */
export function hostOnly(value) {
  const v = String(value).trim().toLowerCase();
  if (!v) return '';
  if (v.startsWith('[')) return v.slice(1, v.indexOf(']') > 0 ? v.indexOf(']') : undefined);
  const colons = v.split(':').length - 1;
  if (colons === 1) return v.slice(0, v.indexOf(':'));
  return v.replace(/\.$/, '');
}

export function isPublicHost(host, publicDomain) {
  const domain = String(publicDomain ?? '').trim().toLowerCase().replace(/^\.+|\.+$/g, '');
  if (!domain) return false;
  const h = host.replace(/\.$/, '');
  return h === domain || h.endsWith(`.${domain}`);
}

/**
 * A host the home network or the tailnet uses for the Umbrel: localhost, a bare name
 * (`umbrel`), `*.local`, `*.ts.net`, or a loopback, private, link-local or Tailscale address.
 */
export function isLanHost(host) {
  const h = host.replace(/\.$/, '');
  if (!h) return false;
  const kind = isIP(h);
  if (kind === 4) {
    const [a, b] = h.split('.').map(Number);
    return (
      a === 127 ||
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127) // CGNAT: Tailscale hands out 100.64.0.0/10.
    );
  }
  if (kind === 6) {
    return h === '::1' || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h) || h.startsWith('fd7a:115c:a1e0:');
  }
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (h.endsWith('.local') || h.endsWith('.ts.net')) return true;
  return /^[a-z0-9_-]+$/.test(h); // A single label: `umbrel`, or a container name.
}

// ---------------------------------------------------------------------------------- the gate

/**
 * The request gate. `check(req)` resolves to `{ allow, reason, claims? }`.
 *
 * @param {{ verifier: ReturnType<typeof createAccessVerifier>, publicDomain?: string, allowLan?: boolean }} options
 */
export function createAccessGate({ verifier, publicDomain = DEFAULT_PUBLIC_DOMAIN, allowLan = true }) {
  async function check(req) {
    const raw = req.headers?.[ACCESS_HEADER];
    const token = Array.isArray(raw) ? raw[0] : raw;
    if (token) {
      const result = await verifier.verify(token);
      return result.ok ? { allow: true, reason: 'access', claims: result.claims } : { allow: false, reason: result.reason };
    }
    const hosts = requestHosts(req.headers);
    if (hosts.some((h) => isPublicHost(h, publicDomain))) return { allow: false, reason: 'public host without a token' };
    if (!allowLan) return { allow: false, reason: 'no token, and the LAN is not allowed' };
    if (hosts.length && hosts.every(isLanHost)) return { allow: true, reason: 'lan' };
    return { allow: false, reason: 'no token, and not a LAN host' };
  }
  return { check, publicDomain, allowLan };
}

/**
 * The gate as configured by the environment, or null when it is off. It is on only when both
 * CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD are set. PUBLIC_DOMAIN defaults to umbraxakar.com;
 * ALLOW_LAN=false makes every request need a token.
 */
export function accessGateFromEnv(env, { fetchJwks, now } = {}) {
  const teamDomain = env.CF_ACCESS_TEAM_DOMAIN?.trim();
  const aud = env.CF_ACCESS_AUD?.trim();
  if (!teamDomain || !aud) return null;
  const verifier = createAccessVerifier({ teamDomain, aud, fetchJwks, now });
  return createAccessGate({
    verifier,
    publicDomain: env.PUBLIC_DOMAIN?.trim() || DEFAULT_PUBLIC_DOMAIN,
    allowLan: env.ALLOW_LAN?.trim().toLowerCase() !== 'false',
  });
}

/** One line for the server log: what the gate is doing. */
export function describeGate(gate) {
  if (!gate) return 'Cloudflare Access check: off (CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD are not both set).';
  return (
    `Cloudflare Access check: on. Requests for ${gate.publicDomain} need a valid token; ` +
    (gate.allowLan ? 'LAN and tailnet requests without one still pass.' : 'every other request needs one too (ALLOW_LAN=false).')
  );
}

/** The refusal every app sends. Plain text, nothing about why. */
export function refuse(res) {
  res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
  res.end('Forbidden\n');
}
