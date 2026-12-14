import { describe, expect, it } from 'vitest';
import { FIXTURE } from './fixture';
import { parseDossier } from './dossier';
import { dmOnlyText, projectFor } from './audience';
import { dmOnlyLedgerText, dmPayloads, leaks, toPlayer } from '../archive/publish';
import { fixtureLedger } from '../archive/testing';
import { blockTexts } from '../archive/markdown';

const dossier = parseDossier(FIXTURE);
const player = projectFor(dossier, 'player', new Date('2026-11-08T00:00:00Z'));
const dm = projectFor(dossier, 'dm', new Date('2026-11-08T00:00:00Z'));

describe('the player build', () => {
  it('drops everyone the party has not met', () => {
    const ids = player.records.map((r) => r.id);
    expect(ids).not.toContain('lestibournes-spook');
    expect(ids).not.toContain('tharisdoom');
    expect(player.counts.hiddenRecords).toBe(2);
  });

  it('keeps everyone the party has met', () => {
    const ids = player.records.map((r) => r.id);
    expect(ids).toContain('silchas-ruin');
    expect(ids).toContain('johanna-the-red-shrike');
    expect(ids).toContain('the-panion-seer-thetas');
  });

  it('drops DM passages but counts them, so the page can say what is withheld', () => {
    const johanna = player.records.find((r) => r.id === 'johanna-the-red-shrike');
    expect(johanna?.withheld).toBe(1);
    expect(johanna?.body.some((p) => p.text.includes('reincarnation'))).toBe(false);

    // Two across the build: Johanna's, and the tier-level note that got attached to
    // Dhasim Ultor. Dhasim is a met record, so he survives into the player build
    // carrying a passage the players will not see.
    const dhasim = player.records.find((r) => r.id === 'dhasim-ultor');
    expect(dhasim?.withheld).toBe(1);
    expect(dhasim?.body).toHaveLength(0);
    expect(player.counts.hiddenPassages).toBe(2);
  });

  it('keeps the careful sentences that sit beside a withheld one', () => {
    const johanna = player.records.find((r) => r.id === 'johanna-the-red-shrike');
    expect(johanna?.body.map((p) => p.text).join('\n')).toContain('It has never been confirmed.');
  });
});

describe('the DM build', () => {
  it('withholds nothing', () => {
    expect(dm.counts.hiddenRecords).toBe(0);
    expect(dm.counts.hiddenPassages).toBe(0);
    expect(dm.records).toHaveLength(dossier.records.length);
  });

  it('carries the secrets the player build drops', () => {
    const johanna = dm.records.find((r) => r.id === 'johanna-the-red-shrike');
    expect(johanna?.body.map((p) => p.text).join('\n')).toContain('reincarnation of the goddess');
  });
});

describe('the leak test', () => {
  // This is the whole point of the module. The player build must not CONTAIN a secret,
  // not merely decline to render one — a page that hides a secret in its source is a
  // page the party reads with View Source. Anything new that reaches the player build
  // gets a line here.
  it('serialises the player build with no DM-only text anywhere in it', () => {
    const secrets = dmOnlyText(dossier);
    expect(secrets.length).toBeGreaterThan(0);

    const serialised = JSON.stringify(player);
    for (const secret of secrets) {
      expect(serialised).not.toContain(secret);
    }
  });

  it('catches a leak if the filter is ever bypassed', () => {
    // Guards the guard: if `projectFor` stopped filtering, the test above must fail.
    const unfiltered = JSON.stringify({ ...player, records: dossier.records });
    expect(dmOnlyText(dossier).some((s) => unfiltered.includes(s))).toBe(true);
  });

  it('never carries a record the party has not met, by any field', () => {
    const serialised = JSON.stringify(player);
    expect(serialised).not.toContain('Lestibournes');
    expect(serialised).not.toContain('Tharisdoom');
  });
});

describe('build metadata', () => {
  it('stamps the build date so a stale deployment is visible on the page', () => {
    expect(player.builtAt).toBe('2026-11-08');
  });
});

// ---- the Company, Items and Abilities ----
// The same law for the three new payloads: each is stringified and searched for every
// DM-only string the new sources hold. `archive/publish.spec.ts` tests the split itself.

describe('the leak test for the Company, Items and Abilities', () => {
  const ledger = fixtureLedger();
  const dmLedger = dmPayloads(ledger, new Date('2026-11-08T00:00:00Z'));
  const met = new Set(player.records.map((r) => r.id));
  const playerLedger = toPlayer(dmLedger, (id) => met.has(id));
  const secrets = dmOnlyLedgerText(ledger);

  it('has secrets to look for', () => {
    expect(secrets.length).toBeGreaterThan(5);
  });

  for (const key of ['players', 'items', 'abilities'] as const) {
    it(`serialises the player ${key} payload with no DM-only text anywhere in it`, () => {
      expect(playerLedger[key].audience).toBe('player');
      expect(leaks(JSON.stringify(playerLedger[key]), secrets)).toEqual([]);
    });
  }

  it('carries no DM-only character sheet in the player Company payload, not even its path', () => {
    const dmOnly = dmLedger.players.records.flatMap((p) => p.sheets.filter((s) => s.dmOnly));
    expect(dmOnly.length).toBeGreaterThan(0);
    const text = JSON.stringify(playerLedger.players);
    for (const sheet of dmOnly) {
      expect(text).not.toContain(sheet.href);
      expect(text).not.toContain(sheet.fileName);
    }
  });

  it('catches a leak if the split is ever bypassed', () => {
    // Guards the guard: every secret except the pending list (which no payload carries)
    // is in the DM payloads, so the search above would see it if it ever got through.
    const pending = new Set(ledger.pendingLoot.flatMap(blockTexts));
    const inPayloads = secrets.filter((s) => !pending.has(s));
    expect(leaks(JSON.stringify(dmLedger), inPayloads)).toEqual(inPayloads);
  });

  it('never carries the pending loot list, in either build', () => {
    const pending = ledger.pendingLoot.map((b) => (b.kind === 'list' ? b.items.map((i) => i.text).join(' ') : ''));
    expect(pending.join('').length).toBeGreaterThan(0);
    expect(JSON.stringify(dmLedger)).not.toContain('Drowned chest');
  });
});
