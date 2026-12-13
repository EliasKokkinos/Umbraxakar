// Test helpers: a fake Cloudflare Access team that signs real RS256 tokens with generated keys.
import { generateKeyPairSync, sign } from 'node:crypto';

export const TEAM = 'umbraxakar-test.cloudflareaccess.com';
export const ISSUER = `https://${TEAM}`;
export const PORTAL_AUD = 'a'.repeat(64);

const b64 = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

/** A signing key with its public JWK. */
export function makeKey(kid) {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return { kid, privateKey, jwk: { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' } };
}

/** A signed token. `claims` override the defaults; `header` overrides the JOSE header. */
export function signToken(key, claims = {}, header = {}) {
  const now = Math.floor(Date.now() / 1000);
  const body = {
    aud: [PORTAL_AUD],
    email: 'dm@example.com',
    exp: now + 600,
    iat: now,
    nbf: now,
    iss: ISSUER,
    type: 'app',
    sub: 'user-1',
    ...claims,
  };
  const head = b64({ alg: 'RS256', kid: key.kid, typ: 'JWT', ...header });
  const payload = b64(body);
  const signature = sign('RSA-SHA256', Buffer.from(`${head}.${payload}`), key.privateKey).toString('base64url');
  return `${head}.${payload}.${signature}`;
}

/** A stub JWKS endpoint that serves whichever keys `published` holds, and counts its calls. */
export function stubJwks(published) {
  const stub = async (url) => {
    stub.calls.push(url);
    if (stub.fail) throw new Error('network down');
    return { keys: published.map((k) => k.jwk) };
  };
  stub.calls = [];
  stub.fail = false;
  return stub;
}
