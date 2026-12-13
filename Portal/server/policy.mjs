// Which apps a user may open, decided from Cloudflare Access's own configuration: the Access
// applications, their policies and the Access groups those policies name. Pure: no I/O.
//
// Cloudflare is the one source of truth. This module only reproduces, for the rule types it
// understands, the answer Access itself would give, so that the Portal never offers a tile
// that Access would refuse.
//
// Everything fails closed. Rule evaluation is three-valued: true, false, or null for "cannot
// tell" (a rule type this module does not support, a group it cannot find, a group nested too
// deep). A policy that cannot be told:
//   - as an Allow policy, grants nothing;
//   - as a Block policy, blocks.
// Bypass and Service Auth policies are ignored: they never grant a tile.

/** The rule types understood. Anything else is "cannot tell". */
export const SUPPORTED_RULES = ['email', 'email_domain', 'everyone', 'group'];

const MAX_GROUP_DEPTH = 4;

const normaliseEmail = (email) => (typeof email === 'string' ? email.trim().toLowerCase() : '');

// Kleene logic: null is "unknown".
const or = (values) => (values.some((v) => v === true) ? true : values.some((v) => v === null) ? null : false);
const and = (values) => (values.some((v) => v === false) ? false : values.some((v) => v === null) ? null : true);
const not = (v) => (v === null ? null : !v);

/**
 * One rule, e.g. `{ email: { email: 'a@b.c' } }`. A rule object with more than one key, or
 * none, is not a shape Cloudflare produces and cannot be told.
 */
export function evaluateRule(rule, email, groups, depth = 0) {
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) return null;
  const keys = Object.keys(rule);
  if (keys.length !== 1) return null;
  const [type] = keys;
  const value = rule[type];
  switch (type) {
    case 'everyone':
      return true;
    case 'email': {
      const want = normaliseEmail(value?.email);
      return want ? want === email : null;
    }
    case 'email_domain': {
      const domain = typeof value?.domain === 'string' ? value.domain.trim().toLowerCase().replace(/^@/, '') : '';
      if (!domain) return null;
      return email.slice(email.lastIndexOf('@') + 1) === domain;
    }
    case 'group': {
      if (depth >= MAX_GROUP_DEPTH) return null;
      const group = groups.get(value?.id);
      if (!group) return null;
      return evaluateRuleSet(group, email, groups, depth + 1);
    }
    default:
      return null;
  }
}

/**
 * include (any) AND require (all) AND NOT exclude (any). An empty include matches nothing,
 * as in Access, where a policy or group needs at least one include rule.
 */
export function evaluateRuleSet(set, email, groups, depth = 0) {
  const list = (name) => (Array.isArray(set?.[name]) ? set[name] : null);
  const include = list('include');
  const require = set?.require === undefined ? [] : list('require');
  const exclude = set?.exclude === undefined ? [] : list('exclude');
  // A field present but not a list is a shape we do not know.
  if (include === null || require === null || exclude === null) return null;
  if (!include.length) return false;
  const each = (rules) => rules.map((r) => evaluateRule(r, email, groups, depth));
  return and([or(each(include)), and(each(require)), not(or(each(exclude)))]);
}

/**
 * Whether one Access application lets this email in: its Allow and Block policies in order of
 * precedence, and the first that applies decides. None applying means no.
 */
export function appAllows(app, email, groups) {
  const policies = (Array.isArray(app?.policies) ? app.policies : [])
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p?.decision === 'allow' || p?.decision === 'deny')
    .sort((a, b) => (precedence(a) - precedence(b)) || a.i - b.i)
    .map(({ p }) => p);
  for (const policy of policies) {
    const match = evaluateRuleSet(policy, email, groups);
    if (policy.decision === 'deny' && match !== false) return false;
    if (policy.decision === 'allow' && match === true) return true;
  }
  return false;
}

function precedence({ p, i }) {
  return Number.isFinite(p?.precedence) ? p.precedence : 1e6 + i;
}

/** The host names an Access application covers at their root: no path, or `/`, or `/*`. */
export function appRootHosts(app) {
  const entries = [
    app?.domain,
    ...(Array.isArray(app?.self_hosted_domains) ? app.self_hosted_domains : []),
    ...(Array.isArray(app?.destinations) ? app.destinations.filter((d) => d?.type === 'public' || d?.type === undefined).map((d) => d?.uri) : []),
  ];
  const hosts = new Set();
  for (const entry of entries) {
    if (typeof entry !== 'string' || !entry.trim()) continue;
    const text = entry.trim().toLowerCase().replace(/^https?:\/\//, '');
    const slash = text.indexOf('/');
    const host = slash < 0 ? text : text.slice(0, slash);
    const path = slash < 0 ? '' : text.slice(slash);
    if (['', '/', '/*'].includes(path)) hosts.add(host);
  }
  return hosts;
}

/**
 * Whether `email` may open `host`. Every self-hosted Access application covering the host's
 * root must allow it, and there must be at least one: a host with no Access application in
 * front is never offered.
 *
 * @param {{ apps: object[], groups: Map<string, object> }} snapshot
 */
export function mayOpen(host, email, snapshot) {
  const who = normaliseEmail(email);
  if (!who || !who.includes('@')) return false;
  const h = String(host).toLowerCase();
  const governing = snapshot.apps.filter((app) => (app?.type ?? 'self_hosted') === 'self_hosted' && appRootHosts(app).has(h));
  if (!governing.length) return false;
  return governing.every((app) => appAllows(app, who, snapshot.groups));
}

/** The catalog entries this email may open, in catalog order. */
export function visibleApps(catalog, email, snapshot) {
  return catalog.filter((entry) => mayOpen(entry.host, email, snapshot));
}
