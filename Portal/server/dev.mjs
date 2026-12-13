// Dev preview: a fake identity and a fake Cloudflare, for working on the page locally.
//
// On only when PORTAL_DEV=1 is set explicitly, and main.mjs refuses it on any address but
// loopback. Nothing here is used otherwise. The fake Access configuration below has the
// same shape the Cloudflare API returns, so it goes through the real policy evaluator.
//
//   PORTAL_DEV=1 node server/main.mjs                    the DM: every tile
//   http://127.0.0.1:7404/?as=player@example.com         a player: Chaos Maps and Codex
//   http://127.0.0.1:7404/?as=stranger@example.org       nobody: no tiles
export const DEV_EMAIL = 'dm@example.com';

export function devSnapshot(publicDomain = 'umbraxakar.com') {
  const host = (sub) => `${sub}.${publicDomain}`;
  const dm = { group: { id: 'dev-group-dm' } };
  const table = { group: { id: 'dev-group-table' } };
  const app = (sub, policies) => ({
    id: `dev-app-${sub}`,
    type: 'self_hosted',
    name: sub,
    domain: host(sub),
    destinations: [{ type: 'public', uri: host(sub) }],
    policies: policies.map((p, i) => ({ id: `dev-policy-${sub}-${i}`, precedence: i + 1, exclude: [], require: [], ...p })),
  });
  return {
    apps: [
      app('engine', [{ decision: 'allow', include: [dm] }]),
      app('maps', [{ decision: 'allow', include: [dm, table] }]),
      app('codex', [{ decision: 'allow', include: [dm, table] }]),
      app('olympus', [{ decision: 'allow', include: [dm] }]),
    ],
    groups: new Map([
      ['dev-group-dm', { id: 'dev-group-dm', name: 'DM', include: [{ email: { email: DEV_EMAIL } }] }],
      ['dev-group-table', { id: 'dev-group-table', name: 'The table', include: [{ email_domain: { domain: 'example.com' } }], exclude: [{ email: { email: 'banned@example.com' } }] }],
    ]),
    loadedAt: Date.now(),
  };
}
