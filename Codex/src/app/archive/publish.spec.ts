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

describe('the Company\'s portraits and sheets', () => {
  const sable = (payloads: typeof dm) => payloads.players.records.find((p) => p.id === 'sable')!;
  const tessaly = (payloads: typeof dm) => payloads.players.records.find((p) => p.id === 'tessaly')!;

  it('give a character with an NPC record that record\'s picture, not the folder\'s', () => {
    expect(sable(dm).portrait).toEqual({ thumb: 'portraits/sable-the-grey.jpg', full: 'portraits/sable-the-grey.jpg', from: 'npc' });
    expect(tessaly(dm).portrait).toEqual({ thumb: 'company/portraits/tessaly.jpg', full: 'company/portraits/full/tessaly.jpg', from: 'players' });
  });

  it('keep an NPC picture only where the players can open the NPC, and a player\'s own always', () => {
    expect(sable(player).portrait?.from).toBe('npc');
    const unmet = toPlayer(dm, () => false);
    expect(sable(unmet).portrait).toBeUndefined();
    expect(tessaly(unmet).portrait?.from).toBe('players');
  });

  it('carry the DM-run character\'s sheets in the DM payload, flagged', () => {
    expect(sable(dm).sheets.map((s) => s.kind)).toEqual(['pdf', 'aurora']);
    expect(sable(dm).sheets.every((s) => s.dmOnly)).toBe(true);
  });

  it('drop a DM-only sheet whole from the player payload: no name, no path', () => {
    expect(sable(player).sheets).toEqual([]);
    const text = JSON.stringify(player.players);
    expect(text).not.toContain('company/sheets/sable');
    expect(text).not.toContain('Sable on the Wick');
    expect(tessaly(player).sheets.map((s) => s.href)).toEqual(['company/sheets/tessaly/tessaly-lantern-9.pdf']);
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

  it('counts a DM-only sheet\'s file name and path as secret, and a player\'s own as not', () => {
    const secrets = dmOnlyLedgerText(ledger);
    expect(secrets).toContain('Sable on the Wick.dnd5e');
    expect(secrets).toContain('company/sheets/sable/sable-shade-scout-11.pdf');
    expect(secrets).not.toContain('tessaly lantern 9.pdf');
  });

  it('does not count as secret what the players can read elsewhere', () => {
    expect(secrets).not.toContain('A ribbon of lamp-flame.');
  });
});
