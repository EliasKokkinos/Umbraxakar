import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLOCK_SKEW_S,
  MIN_REFETCH_MS,
  accessGateFromEnv,
  createAccessGate,
  createAccessVerifier,
  hostOnly,
  isLanHost,
  isPublicHost,
  teamIssuer,
} from './cf-access.mjs';
import { ISSUER, PORTAL_AUD, TEAM, makeKey, signToken, stubJwks } from './testing.mjs';

const key = makeKey('key-1');
const other = makeKey('key-2');

function setup({ now = Date.now, published = [key] } = {}) {
  const fetchJwks = stubJwks(published);
  const verifier = createAccessVerifier({ teamDomain: TEAM, aud: PORTAL_AUD, fetchJwks, now });
  return { verifier, fetchJwks };
}

test('the team domain is accepted in its usual spellings, and nothing else', () => {
  assert.equal(teamIssuer('umbraxakar-test'), ISSUER);
  assert.equal(teamIssuer(TEAM), ISSUER);
  assert.equal(teamIssuer(`https://${TEAM}/`), ISSUER);
  assert.equal(teamIssuer('evil.example.com'), null);
  assert.equal(teamIssuer('team.cloudflareaccess.com.evil.net'), null);
  assert.equal(teamIssuer(''), null);
  assert.throws(() => createAccessVerifier({ teamDomain: 'nope.example', aud: PORTAL_AUD }));
  assert.throws(() => createAccessVerifier({ teamDomain: TEAM, aud: ' ' }));
});

test('a good token verifies and hands back its claims', async () => {
  const { verifier, fetchJwks } = setup();
  const result = await verifier.verify(signToken(key));
  assert.equal(result.ok, true);
  assert.equal(result.claims.email, 'dm@example.com');
  assert.deepEqual(fetchJwks.calls, [`${ISSUER}/cdn-cgi/access/certs`]);
  // The keys are cached: a second token costs no fetch.
  await verifier.verify(signToken(key));
  assert.equal(fetchJwks.calls.length, 1);
});

test('aud may be a string as well as a list', async () => {
  const { verifier } = setup();
  assert.equal((await verifier.verify(signToken(key, { aud: PORTAL_AUD }))).ok, true);
});

test('a bad signature is refused', async () => {
  const { verifier } = setup();
  const token = signToken(key);
  const [h, p] = token.split('.');
  // Signed by a key the team never published, but claiming the published kid.
  const forged = signToken({ ...other, kid: 'key-1' });
  assert.deepEqual(await verifier.verify(`${h}.${p}.${forged.split('.')[2]}`), { ok: false, reason: 'bad signature' });
  // The payload changed after signing.
  const tampered = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url')), email: 'evil@example.com' })).toString('base64url');
  assert.deepEqual(await verifier.verify(`${h}.${tampered}.${token.split('.')[2]}`), { ok: false, reason: 'bad signature' });
});

test('the wrong audience or issuer is refused', async () => {
  const { verifier } = setup();
  assert.deepEqual(await verifier.verify(signToken(key, { aud: ['b'.repeat(64)] })), { ok: false, reason: 'wrong audience' });
  assert.deepEqual(await verifier.verify(signToken(key, { aud: [] })), { ok: false, reason: 'wrong audience' });
  assert.deepEqual(await verifier.verify(signToken(key, { iss: 'https://other.cloudflareaccess.com' })), { ok: false, reason: 'wrong issuer' });
  assert.deepEqual(await verifier.verify(signToken(key, { iss: undefined })), { ok: false, reason: 'wrong issuer' });
});

test('exp and nbf hold, with a small allowance for clock drift', async () => {
  const { verifier } = setup();
  const now = Math.floor(Date.now() / 1000);
  assert.deepEqual(await verifier.verify(signToken(key, { exp: now - CLOCK_SKEW_S - 5 })), { ok: false, reason: 'expired' });
  assert.equal((await verifier.verify(signToken(key, { exp: now - CLOCK_SKEW_S + 5 }))).ok, true);
  assert.deepEqual(await verifier.verify(signToken(key, { exp: undefined })), { ok: false, reason: 'expired' });
  assert.deepEqual(await verifier.verify(signToken(key, { nbf: now + CLOCK_SKEW_S + 5 })), { ok: false, reason: 'not yet valid' });
  assert.equal((await verifier.verify(signToken(key, { nbf: now + CLOCK_SKEW_S - 5 }))).ok, true);
  assert.deepEqual(await verifier.verify(signToken(key, { nbf: 'soon' })), { ok: false, reason: 'not yet valid' });
});

test('only RS256: none and HMAC tokens are refused before any key is used', async () => {
  const { verifier } = setup();
  const none = signToken(key, {}, { alg: 'none' });
  assert.deepEqual(await verifier.verify(none), { ok: false, reason: 'wrong algorithm' });
  assert.deepEqual(await verifier.verify(signToken(key, {}, { alg: 'HS256' })), { ok: false, reason: 'wrong algorithm' });
  const [h, p] = none.split('.');
  assert.deepEqual(await verifier.verify(`${h}.${p}.`), { ok: false, reason: 'malformed token' });
});

test('garbage is refused without throwing', async () => {
  const { verifier } = setup();
  for (const junk of [undefined, '', 'abc', 'a.b', 'a.b.c.d', '!!.!!.!!', 'x'.repeat(20000), 42]) {
    const result = await verifier.verify(junk);
    assert.equal(result.ok, false, String(junk).slice(0, 20));
  }
});

test('an unknown kid refetches the keys once, so a rotation is picked up', async () => {
  let clock = 1_000_000_000_000;
  const published = [key];
  const fetchJwks = stubJwks(published);
  const verifier = createAccessVerifier({ teamDomain: TEAM, aud: PORTAL_AUD, fetchJwks, now: () => clock });
  const iat = Math.floor(clock / 1000);
  const claims = { exp: iat + 600, nbf: iat, iat };
  assert.equal((await verifier.verify(signToken(key, claims))).ok, true);
  assert.equal(fetchJwks.calls.length, 1);

  // Cloudflare rotates: key-2 is published, and a token signed with it arrives.
  published.push(other);
  clock += MIN_REFETCH_MS + 1;
  assert.equal((await verifier.verify(signToken(other, claims))).ok, true);
  assert.equal(fetchJwks.calls.length, 2);
});

test('a kid nobody published is refused, and cannot make it hammer the endpoint', async () => {
  const { verifier, fetchJwks } = setup();
  const stranger = makeKey('key-unknown');
  assert.equal((await verifier.verify(signToken(key))).ok, true);
  for (let i = 0; i < 5; i++) assert.deepEqual(await verifier.verify(signToken(stranger)), { ok: false, reason: 'unknown key' });
  assert.equal(fetchJwks.calls.length, 1);
});

test('when the key endpoint is down, nothing verifies, and nothing throws', async () => {
  const fetchJwks = stubJwks([key]);
  fetchJwks.fail = true;
  const verifier = createAccessVerifier({ teamDomain: TEAM, aud: PORTAL_AUD, fetchJwks });
  assert.deepEqual(await verifier.verify(signToken(key)), { ok: false, reason: 'unknown key' });
});

// ------------------------------------------------------------------------------- hosts and gate

test('hosts: ports and brackets are dropped; public and LAN are told apart', () => {
  assert.equal(hostOnly('Maps.Umbraxakar.com:443'), 'maps.umbraxakar.com');
  assert.equal(hostOnly('[::1]:7401'), '::1');
  assert.equal(isPublicHost('umbraxakar.com', 'umbraxakar.com'), true);
  assert.equal(isPublicHost('maps.umbraxakar.com', 'umbraxakar.com'), true);
  assert.equal(isPublicHost('notumbraxakar.com', 'umbraxakar.com'), false);
  for (const lan of ['umbrel.local', 'umbrel', 'localhost', '127.0.0.1', '192.168.1.20', '10.0.0.5', '172.20.1.1', '100.78.163.65', 'umbrel.tail1234.ts.net', '::1', 'umbraxakar-chaos-maps_server_1']) {
    assert.equal(isLanHost(lan), true, lan);
  }
  for (const wan of ['maps.umbraxakar.com', 'example.org', '8.8.8.8', '172.32.0.1', '100.128.0.1', '2001:db8::1', '']) {
    assert.equal(isLanHost(wan), false, wan);
  }
});

function gateFor(options = {}) {
  const fetchJwks = stubJwks([key]);
  const verifier = createAccessVerifier({ teamDomain: TEAM, aud: PORTAL_AUD, fetchJwks });
  return createAccessGate({ verifier, ...options });
}
const req = (host, token, extra = {}) => ({ headers: { host, ...(token ? { 'cf-access-jwt-assertion': token } : {}), ...extra } });

test('the gate: a valid token passes anywhere, an invalid one nowhere', async () => {
  const gate = gateFor();
  assert.equal((await gate.check(req('maps.umbraxakar.com', signToken(key)))).allow, true);
  assert.equal((await gate.check(req('umbrel.local:7401', signToken(key)))).allow, true);
  // A header that is present is always checked, even on the LAN.
  assert.equal((await gate.check(req('umbrel.local:7401', 'junk'))).allow, false);
  assert.equal((await gate.check(req('maps.umbraxakar.com', signToken(key, { aud: ['x'] })))).allow, false);
});

test('the gate: the public domain without a token is refused, the LAN passes', async () => {
  const gate = gateFor();
  assert.equal((await gate.check(req('maps.umbraxakar.com'))).allow, false);
  assert.equal((await gate.check(req('umbraxakar.com'))).allow, false);
  // A proxy that rewrote Host still forwards the original: that is checked as well.
  assert.equal((await gate.check(req('umbrel.local', undefined, { 'x-forwarded-host': 'maps.umbraxakar.com' }))).allow, false);
  assert.equal((await gate.check(req('umbrel.local:7401'))).allow, true);
  assert.equal((await gate.check(req('100.78.163.65:7401'))).allow, true);
  // An address that is neither is not assumed to be home.
  assert.equal((await gate.check(req('example.org'))).allow, false);
  assert.equal((await gate.check({ headers: {} })).allow, false);
});

test('the gate: ALLOW_LAN=false makes every request need a token', async () => {
  const gate = gateFor({ allowLan: false });
  assert.equal((await gate.check(req('umbrel.local:7401'))).allow, false);
  assert.equal((await gate.check(req('umbrel.local:7401', signToken(key)))).allow, true);
});

test('from the environment: off unless both team domain and AUD are set', () => {
  assert.equal(accessGateFromEnv({}), null);
  assert.equal(accessGateFromEnv({ CF_ACCESS_TEAM_DOMAIN: TEAM }), null);
  assert.equal(accessGateFromEnv({ CF_ACCESS_AUD: PORTAL_AUD }), null);
  const on = accessGateFromEnv({ CF_ACCESS_TEAM_DOMAIN: TEAM, CF_ACCESS_AUD: PORTAL_AUD });
  assert.equal(on.publicDomain, 'umbraxakar.com');
  assert.equal(on.allowLan, true);
  const strict = accessGateFromEnv({ CF_ACCESS_TEAM_DOMAIN: TEAM, CF_ACCESS_AUD: PORTAL_AUD, ALLOW_LAN: 'FALSE', PUBLIC_DOMAIN: 'example.net' });
  assert.equal(strict.allowLan, false);
  assert.equal(strict.publicDomain, 'example.net');
  // A team domain that is not one fails at start-up rather than running half on.
  assert.throws(() => accessGateFromEnv({ CF_ACCESS_TEAM_DOMAIN: 'team.example.com', CF_ACCESS_AUD: PORTAL_AUD }));
});
