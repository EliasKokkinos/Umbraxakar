// The Portal's configuration: what it needs to know about Cloudflare, and the tile catalog.
//
// On the Umbrel everything comes from files in DATA_DIR, never from compose (the store repo
// is public):
//
//   DATA_DIR/cf-api-token   the Cloudflare API token, on its own (a trailing newline is fine)
//   DATA_DIR/config.json    { "accountId", "teamDomain", "aud", "publicDomain"?, "apps"? }
//
// For local development each value falls back to an environment variable: CF_API_TOKEN,
// CF_ACCOUNT_ID, CF_ACCESS_TEAM_DOMAIN, CF_ACCESS_AUD, PUBLIC_DOMAIN. A file always wins.
//
// The files are read again at most every RELOAD_MS, so the DM can write them over ssh and
// the Portal picks them up without a restart.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const RELOAD_MS = 30 * 1000;
export const DEFAULT_PUBLIC_DOMAIN = 'umbraxakar.com';

/**
 * The built-in tile catalog, keyed by subdomain. Server-side only: a tile is rendered for an
 * app the user may open, and nothing about the others ever leaves this process.
 * `config.json` may replace it with its own `apps` list of full host names.
 */
export const DEFAULT_APPS = [
  { sub: 'engine', name: 'Chaos Engine', description: 'The defence of Edar, turn by turn.', icon: 'engine' },
  { sub: 'maps', name: 'Chaos Maps', description: 'Battlemaps, handouts and portraits for the table.', icon: 'map' },
  { sub: 'codex', name: 'Codex', description: 'The heroes, the Iron Company and the forge.', icon: 'codex' },
  { sub: 'olympus', name: 'Olympus', description: 'Lists to work through, and things to do.', icon: 'olympus' },
];

export const ICONS = ['engine', 'map', 'codex', 'olympus', 'app'];

const HOST = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** A catalog entry checked and normalised, or null. */
export function catalogEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const host = typeof raw.host === 'string' ? raw.host.trim().toLowerCase() : '';
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!HOST.test(host) || !name) return null;
  const description = typeof raw.description === 'string' ? raw.description.trim() : '';
  const icon = ICONS.includes(raw.icon) ? raw.icon : 'app';
  // The link's path: only a plain absolute path, so a catalog typo cannot become a script URL.
  const path = typeof raw.path === 'string' && /^\/[A-Za-z0-9._~\-/]*$/.test(raw.path) ? raw.path : '/';
  return { host, name, description, icon, path };
}

export function defaultCatalog(publicDomain) {
  return DEFAULT_APPS.map((a) => catalogEntry({ ...a, host: `${a.sub}.${publicDomain}` }));
}

async function readText(file) {
  try {
    return (await readFile(file, 'utf8')).trim();
  } catch {
    return '';
  }
}

/**
 * Reads the configuration once. Returns `{ config, problems }`; `config.ready` is true only
 * when everything needed to verify a user and ask Cloudflare is present.
 */
export async function readConfig({ dataDir, env = process.env }) {
  const problems = [];
  let file = {};
  if (dataDir) {
    const text = await readText(join(dataDir, 'config.json'));
    if (text) {
      try {
        file = JSON.parse(text);
        if (!file || typeof file !== 'object' || Array.isArray(file)) throw new Error();
      } catch {
        problems.push('config.json is not a JSON object.');
        file = {};
      }
    }
  }
  const pick = (key, envName) => {
    const v = typeof file[key] === 'string' && file[key].trim() ? file[key].trim() : env[envName]?.trim();
    return v || '';
  };
  const token = (dataDir ? await readText(join(dataDir, 'cf-api-token')) : '') || env.CF_API_TOKEN?.trim() || '';
  const publicDomain = (pick('publicDomain', 'PUBLIC_DOMAIN') || DEFAULT_PUBLIC_DOMAIN).toLowerCase();

  let apps;
  if (Array.isArray(file.apps)) {
    apps = file.apps.map(catalogEntry);
    if (apps.some((a) => !a)) problems.push('config.json has an app entry without a valid host and name; it is left out.');
    apps = apps.filter(Boolean);
  } else {
    apps = defaultCatalog(publicDomain);
  }

  const config = {
    accountId: pick('accountId', 'CF_ACCOUNT_ID'),
    teamDomain: pick('teamDomain', 'CF_ACCESS_TEAM_DOMAIN'),
    aud: pick('aud', 'CF_ACCESS_AUD'),
    token,
    publicDomain,
    apps,
  };
  for (const [key, label] of [
    ['teamDomain', 'team domain'],
    ['aud', 'AUD tag'],
    ['accountId', 'account id'],
    ['token', 'API token'],
  ]) {
    if (!config[key]) problems.push(`The ${label} is not set.`);
  }
  config.ready = Boolean(config.teamDomain && config.aud && config.accountId && config.token);
  return { config, problems };
}

/** readConfig, cached for RELOAD_MS. */
export function createConfigSource({ dataDir, env = process.env, now = Date.now }) {
  let cached = null;
  let until = 0;
  return async () => {
    if (cached && now() < until) return cached;
    cached = await readConfig({ dataDir, env });
    until = now() + RELOAD_MS;
    return cached;
  };
}
