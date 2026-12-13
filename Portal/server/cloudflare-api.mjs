// Reads the Access configuration from the Cloudflare API: applications, their policies, and
// the Access groups. Read-only, account-scoped. Cached for a minute.
//
// The token needs exactly two read permissions on the account:
//   Access: Apps and Policies    Read
//   Access: Organizations, Identity Providers, and Groups    Read
export const API_BASE = 'https://api.cloudflare.com/client/v4';
export const CACHE_MS = 60 * 1000;
/** After a failure, wait this long before asking again, so an outage is not hammered. */
export const RETRY_MS = 10 * 1000;
const MAX_PAGES = 20;

export class CloudflareApiError extends Error {}

/** GET a Cloudflare API path and return its `result`, following pages when the result is a list. */
async function getAll(fetchImpl, token, path) {
  const out = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const sep = path.includes('?') ? '&' : '?';
    const res = await fetchImpl(`${API_BASE}${path}${sep}page=${page}&per_page=100`, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    if (!res.ok || !body?.success) {
      const why = body?.errors?.map((e) => e?.message).filter(Boolean).join('; ');
      throw new CloudflareApiError(`Cloudflare API ${path} answered ${res.status}${why ? `: ${why}` : ''}`);
    }
    if (!Array.isArray(body.result)) return body.result;
    out.push(...body.result);
    const pages = body.result_info?.total_pages;
    if (!Number.isFinite(pages) || page >= pages || !body.result.length) break;
  }
  return out;
}

/** A policy whose rules came inline, as opposed to a bare reference to a reusable policy. */
const hasRules = (policy) => Array.isArray(policy?.include);

/**
 * One fresh snapshot: `{ apps, groups }`, where every app's `policies` carry their rules.
 * Only apps whose root covers one of `hosts` get their policies fetched separately if the
 * listing did not include them.
 */
export async function loadSnapshot({ accountId, token, hosts, fetchImpl = fetch, coversHost }) {
  if (!/^[a-f0-9]{32}$/i.test(accountId ?? '')) throw new CloudflareApiError('The account id is missing or malformed.');
  if (!token) throw new CloudflareApiError('The API token is missing.');
  const account = `/accounts/${accountId}/access`;
  const [apps, groups] = await Promise.all([getAll(fetchImpl, token, `${account}/apps`), getAll(fetchImpl, token, `${account}/groups`)]);
  if (!Array.isArray(apps) || !Array.isArray(groups)) throw new CloudflareApiError('The Cloudflare API answered with an unexpected shape.');

  const wanted = new Set(hosts.map((h) => h.toLowerCase()));
  const relevant = apps.filter((app) => [...wanted].some((h) => coversHost(app, h)));
  await Promise.all(
    relevant.map(async (app) => {
      const policies = Array.isArray(app.policies) ? app.policies : [];
      if (policies.length && policies.every(hasRules)) return;
      if (typeof app.id !== 'string' || !/^[a-zA-Z0-9-]+$/.test(app.id)) {
        app.policies = [];
        return;
      }
      // The listing named the policies without their rules: ask for this app's own list.
      app.policies = await getAll(fetchImpl, token, `${account}/apps/${app.id}/policies`);
    }),
  );
  return { apps: relevant, groups: new Map(groups.filter((g) => typeof g?.id === 'string').map((g) => [g.id, g])), loadedAt: Date.now() };
}

/**
 * A cached source of snapshots. `get()` resolves to `{ snapshot }` or `{ error }` and never
 * throws. A fresh answer is kept for CACHE_MS; a failure for RETRY_MS. There is no stale
 * fallback: if Cloudflare cannot be asked, the Portal shows no tiles rather than old ones.
 */
export function createSnapshotSource({ load, now = Date.now }) {
  let cached = null; // { value, until, key }
  let inflight = null;
  return {
    async get(key) {
      if (cached && cached.key === key && now() < cached.until) return cached.value;
      if (inflight && inflight.key === key) return inflight.promise;
      const promise = (async () => {
        try {
          const snapshot = await load();
          const value = { snapshot };
          cached = { value, until: now() + CACHE_MS, key };
          return value;
        } catch (error) {
          const value = { error: error instanceof Error ? error.message : String(error) };
          cached = { value, until: now() + RETRY_MS, key };
          return value;
        } finally {
          inflight = null;
        }
      })();
      inflight = { key, promise };
      return promise;
    },
    clear() {
      cached = null;
    },
  };
}
