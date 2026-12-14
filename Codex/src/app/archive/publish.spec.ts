import { describe, expect, it } from 'vitest';
import { dmOnlyLedgerText, dmPayloads, leaks, toPlayer } from './publish';
import { fixtureLedger } from './testing';

const ledger = fixtureLedger();
const dm = dmPayloads(ledger, new Date('2026-12-14T00:00:00Z'));
const met = new Set(['sable-the-grey', 'captain-ilse-marrow', 'hask']);
const player = toPlayer(dm, (id) => met.has(id));

describe('the DM payloads', () => {
  it('carry everything, flagged', () => {
    expect(dm.items.records.some((i) => !i.found)).toBe(true);
    expect(dm.abilities.records.some((a) => !a.granted)).toBe(true);
    expect(dm.players.records.find((p) => p.id === 'tessaly')!.sections.some((s) => s.dmOnly)).toBe(true);
    expect(dm.players.audience).toBe('dm');
    expect(dm.items.builtAt).toBe('2026-12-14');
  });
});

describe('the player payloads', () => {
  it('are each marked for the players', () => {
    expect([player.players.audience, player.items.audience, player.abilities.audience]).toEqual(['player', 'player', 'player']);
  });

  it('drop every item loot.md does not record', () => {
    const ids = player.items.records.map((i) => i.id);
    expect(ids).not.toContain('crown-of-kelp');
    expect(ids).not.toContain('gloam-cloak');
    expect(player.items.counts.hiddenRecords).toBe(2);
  });

  it('drop every ability the archive does not grant', () => {
    const ids = player.abilities.records.map((a) => a.id);
    for (const id of ['destriant', 'tideblade', 'undertow', 'call-the-drowned']) expect(ids).not.toContain(id);
    expect(ids).toContain('steady-hand');
  });

  it('drop a DM section and a DM paragraph, and count them', () => {
    const tessaly = player.players.records.find((p) => p.id === 'tessaly')!;
    expect(tessaly.sections.map((s) => s.heading)).not.toContain('Lore: The Wick');
    expect(tessaly.withheld).toBe(4);
    const status = tessaly.sections.find((s) => s.heading === 'Current Status')!;
    expect(status.blocks).toHaveLength(1);
  });

  it('drop a note with a DM note in it, and count it', () => {
    const letter = player.items.records.find((i) => i.id === 'sealed-letter')!;
    expect(letter.notes).toBeUndefined();
    expect(letter.withheld).toBe(1);
  });

  it('drop links to anything the players cannot open', () => {
    const wickfire = player.abilities.records.find((a) => a.id === 'wickfire')!;
    expect(wickfire.grantedBy).toEqual([]);
    const sable = player.players.records.find((p) => p.id === 'sable')!;
    expect(sable.npc?.id).toBe('sable-the-grey');
    const hidden = toPlayer(dm, () => false).players.records.find((p) => p.id === 'sable')!;
    expect(hidden.npc).toBeUndefined();
    expect(hidden.portrait).toBeUndefined();
  });

  it('keep the careful sentence beside a withheld one', () => {
    const sable = player.players.records.find((p) => p.id === 'sable')!;
    expect(sable.rosterNotes).toEqual(['possibly the hand of the Drowned Saint; unconfirmed']);
  });

  it('are what the DM\'s player preview shows, because it is the same function', () => {
    const again = toPlayer(dm, (id) => met.has(id));
    expect(JSON.stringify(again)).toBe(JSON.stringify(player));
  });
});

describe('dmOnlyLedgerText', () => {
  const secrets = dmOnlyLedgerText(ledger);

  it('collects every kind of secret the new sources hold', () => {
    const has = (s: string) => secrets.some((x) => x.includes(s));
    expect(has('the Lamplighter weep')).toBe(true); // a private dossier section
    expect(has('older than the flood')).toBe(true); // a section under it
    expect(has('to be told to her in-game')).toBe(true); // a paragraph not yet told
    expect(has('it names the traitor')).toBe(true); // a loot note with a DM note
    expect(has('Crown of Kelp, which they have not found')).toBe(true); // the pending list
    expect(has('commands the drowned host')).toBe(true); // an item not found
    expect(has("kept for the god's own healer")).toBe(true); // an ability not granted
    expect(has('toward the deep water')).toBe(true); // a feature of an ungranted subclass
  });

  it('does not count as secret what the players can read elsewhere', () => {
    expect(secrets).not.toContain('A ribbon of lamp-flame.');
  });
});
