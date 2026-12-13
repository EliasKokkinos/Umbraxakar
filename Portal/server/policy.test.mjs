import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appAllows, appRootHosts, evaluateRule, evaluateRuleSet, mayOpen, visibleApps } from './policy.mjs';

const email = (e) => ({ email: { email: e } });
const domain = (d) => ({ email_domain: { domain: d } });
const group = (id) => ({ group: { id } });
const everyone = { everyone: {} };
const geo = { geo: { country_code: 'GR' } }; // a rule type the Portal does not understand

const groups = new Map([
  ['g-dm', { id: 'g-dm', include: [email('dm@example.com')] }],
  ['g-table', { id: 'g-table', include: [domain('example.com')], exclude: [email('banned@example.com')] }],
  ['g-nested', { id: 'g-nested', include: [group('g-dm')] }],
  ['g-odd', { id: 'g-odd', include: [geo] }],
  ['g-loop', { id: 'g-loop', include: [group('g-loop')] }],
]);

const app = (host, policies, extra = {}) => ({
  id: `app-${host}`,
  type: 'self_hosted',
  domain: host,
  policies: policies.map((p, i) => ({ precedence: i + 1, ...p })),
  ...extra,
});

test('rules: email, email domain, everyone, case-insensitive', () => {
  assert.equal(evaluateRule(email('DM@Example.com'), 'dm@example.com', groups), true);
  assert.equal(evaluateRule(email('dm@example.com'), 'player@example.com', groups), false);
  assert.equal(evaluateRule(domain('Example.com'), 'player@example.com', groups), true);
  assert.equal(evaluateRule(domain('example.com'), 'player@notexample.com', groups), false);
  // A sub-domain is not the domain.
  assert.equal(evaluateRule(domain('example.com'), 'player@mail.example.com', groups), false);
  assert.equal(evaluateRule(everyone, 'anyone@anywhere.org', groups), true);
});

test('rules: groups resolve through their own include, require and exclude', () => {
  assert.equal(evaluateRule(group('g-table'), 'player@example.com', groups), true);
  assert.equal(evaluateRule(group('g-table'), 'banned@example.com', groups), false);
  assert.equal(evaluateRule(group('g-nested'), 'dm@example.com', groups), true);
  assert.equal(evaluateRule(group('g-nested'), 'player@example.com', groups), false);
});

test('rules: anything not understood is "cannot tell", never true', () => {
  assert.equal(evaluateRule(geo, 'dm@example.com', groups), null);
  assert.equal(evaluateRule({ email_list: { id: 'x' } }, 'dm@example.com', groups), null);
  assert.equal(evaluateRule(group('g-missing'), 'dm@example.com', groups), null);
  assert.equal(evaluateRule(group('g-odd'), 'dm@example.com', groups), null);
  assert.equal(evaluateRule(group('g-loop'), 'dm@example.com', groups), null);
  assert.equal(evaluateRule({ email: {} }, 'dm@example.com', groups), null);
  assert.equal(evaluateRule({ email: email('a').email, everyone: {} }, 'dm@example.com', groups), null);
  assert.equal(evaluateRule(null, 'dm@example.com', groups), null);
});

test('rule sets: include any, require all, exclude none', () => {
  const set = { include: [email('a@x.io'), email('b@x.io')], require: [domain('x.io')], exclude: [email('b@x.io')] };
  assert.equal(evaluateRuleSet(set, 'a@x.io', groups), true);
  assert.equal(evaluateRuleSet(set, 'b@x.io', groups), false);
  assert.equal(evaluateRuleSet(set, 'c@x.io', groups), false);
  assert.equal(evaluateRuleSet({ include: [] }, 'a@x.io', groups), false);
  assert.equal(evaluateRuleSet({}, 'a@x.io', groups), null);
  assert.equal(evaluateRuleSet({ include: [everyone], require: 'oops' }, 'a@x.io', groups), null);
});

test('fail closed: an unknown rule in include, require or exclude never lets anyone in', () => {
  const who = 'dm@example.com';
  // In include, next to nothing that matches: cannot tell, so no.
  assert.equal(appAllows(app('a', [{ decision: 'allow', include: [geo] }]), who, groups), false);
  // In require: cannot tell whether the requirement holds, so no.
  assert.equal(appAllows(app('a', [{ decision: 'allow', include: [everyone], require: [geo] }]), who, groups), false);
  // In exclude: cannot tell whether this user is excluded, so no.
  assert.equal(appAllows(app('a', [{ decision: 'allow', include: [everyone], exclude: [geo] }]), who, groups), false);
  // But an unknown rule beside a known match in include is harmless: any match is enough.
  assert.equal(appAllows(app('a', [{ decision: 'allow', include: [geo, email(who)] }]), who, groups), true);
});

test('fail closed: a Block policy that cannot be told blocks', () => {
  const policies = [
    { decision: 'deny', include: [geo] },
    { decision: 'allow', include: [everyone] },
  ];
  assert.equal(appAllows(app('a', policies), 'dm@example.com', groups), false);
});

test('precedence: the first policy that applies decides', () => {
  const blockFirst = [
    { decision: 'deny', include: [email('banned@example.com')], precedence: 1 },
    { decision: 'allow', include: [domain('example.com')], precedence: 2 },
  ];
  assert.equal(appAllows(app('a', blockFirst), 'banned@example.com', groups), false);
  assert.equal(appAllows(app('a', blockFirst), 'player@example.com', groups), true);
  // Listed out of order: precedence, not position, decides.
  const allowFirst = [
    { decision: 'deny', include: [everyone], precedence: 5 },
    { decision: 'allow', include: [email('dm@example.com')], precedence: 1 },
  ];
  assert.equal(appAllows(app('a', allowFirst), 'dm@example.com', groups), true);
  assert.equal(appAllows(app('a', allowFirst), 'player@example.com', groups), false);
});

test('bypass and service-auth policies never grant a tile; no policy means no', () => {
  assert.equal(appAllows(app('a', [{ decision: 'bypass', include: [everyone] }]), 'dm@example.com', groups), false);
  assert.equal(appAllows(app('a', [{ decision: 'non_identity', include: [everyone] }]), 'dm@example.com', groups), false);
  assert.equal(appAllows(app('a', []), 'dm@example.com', groups), false);
  assert.equal(appAllows({}, 'dm@example.com', groups), false);
});

test('hosts: an app covers a host only at its root', () => {
  assert.deepEqual([...appRootHosts({ domain: 'Maps.Umbraxakar.com' })], ['maps.umbraxakar.com']);
  assert.deepEqual([...appRootHosts({ domain: 'maps.umbraxakar.com/admin' })], []);
  assert.deepEqual(
    [...appRootHosts({ domain: 'a.umbraxakar.com', destinations: [{ type: 'public', uri: 'b.umbraxakar.com/*' }, { type: 'private', uri: 'c.internal' }] })].sort(),
    ['a.umbraxakar.com', 'b.umbraxakar.com'],
  );
});

test('mayOpen: a host needs an Access app in front, and every one in front must allow', () => {
  const snapshot = {
    groups,
    apps: [
      app('maps.umbraxakar.com', [{ decision: 'allow', include: [group('g-table')] }]),
      app('engine.umbraxakar.com', [{ decision: 'allow', include: [group('g-dm')] }]),
      app('engine.umbraxakar.com', [{ decision: 'allow', include: [everyone] }], { id: 'second' }),
      app('codex.umbraxakar.com', [{ decision: 'allow', include: [everyone] }], { type: 'saas' }),
    ],
  };
  assert.equal(mayOpen('maps.umbraxakar.com', 'player@example.com', snapshot), true);
  assert.equal(mayOpen('engine.umbraxakar.com', 'dm@example.com', snapshot), true);
  assert.equal(mayOpen('engine.umbraxakar.com', 'player@example.com', snapshot), false);
  // Only self-hosted apps protect a host; a SaaS app does not count.
  assert.equal(mayOpen('codex.umbraxakar.com', 'dm@example.com', snapshot), false);
  assert.equal(mayOpen('olympus.umbraxakar.com', 'dm@example.com', snapshot), false);
  assert.equal(mayOpen('maps.umbraxakar.com', '', snapshot), false);
  assert.equal(mayOpen('maps.umbraxakar.com', 'not-an-email', snapshot), false);
});

test('visibleApps keeps catalog order and drops the rest', () => {
  const snapshot = {
    groups,
    apps: [
      app('a.umbraxakar.com', [{ decision: 'allow', include: [everyone] }]),
      app('b.umbraxakar.com', [{ decision: 'allow', include: [group('g-dm')] }]),
      app('c.umbraxakar.com', [{ decision: 'allow', include: [everyone] }]),
    ],
  };
  const catalog = ['c', 'b', 'a'].map((s) => ({ host: `${s}.umbraxakar.com`, name: s }));
  assert.deepEqual(visibleApps(catalog, 'player@example.com', snapshot).map((a) => a.name), ['c', 'a']);
  assert.deepEqual(visibleApps(catalog, 'dm@example.com', snapshot).map((a) => a.name), ['c', 'b', 'a']);
});
