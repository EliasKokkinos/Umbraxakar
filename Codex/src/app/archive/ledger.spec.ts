import { describe, expect, it } from 'vitest';
import { characterResolver } from './ledger';
import { fixtureLedger } from './testing';

const ledger = fixtureLedger();
const player = (id: string) => ledger.players.find((p) => p.id === id)!;
const item = (id: string) => ledger.items.find((i) => i.id === id)!;
const ability = (id: string) => ledger.abilities.find((a) => a.id === id)!;
const kinds = (kind: string) => ledger.findings.filter((f) => f.kind === kind).map((f) => f.message);

describe('the Company', () => {
  it('has a record for every row of the roster, fallen included', () => {
    expect(ledger.players.map((p) => p.id)).toEqual(['tessaly', 'orrin-varos', 'sable', 'maud-7', 'hask']);
  });

  it('joins each character to their dossier, titles and notes', () => {
    const tessaly = player('tessaly');
    expect(tessaly.fullName).toBe('Tessaly Brightwater');
    expect(tessaly.file).toBe('Players/Tessaly/tessaly.md');
    expect(tessaly.titles.map((t) => `${t.title}:${t.state}`)).toEqual(['Mortal Sword:held', 'High Priest:pending']);
    expect(tessaly.god).toBe('The Lamplighter');
  });

  it('knows who the DM runs', () => {
    expect(player('sable').runBy).toBe('dm');
    expect(player('tessaly').runBy).toBe('player');
  });

  it('keeps a suspicion in the roster\'s own words', () => {
    expect(player('sable').rosterNotes).toEqual(['possibly the hand of the Drowned Saint; unconfirmed']);
  });

  it('links a character to their NPC entry, and to the people their record names', () => {
    expect(player('sable').npc).toEqual({ id: 'sable-the-grey', name: 'Sable the Grey' });
    expect(player('sable').portrait?.thumb).toBe('portraits/sable-the-grey.jpg');
    expect(player('hask').npc?.id).toBe('hask');
    expect(player('tessaly').people.map((p) => p.id)).toEqual(['captain-ilse-marrow']);
  });

  it('lists what each carries, as loot.md records it', () => {
    expect(player('tessaly').items.map((i) => i.id)).toEqual(['ember-lance', 'ring-of-the-tidewarden', 'plate-of-hours']);
    expect(player('orrin-varos').items.map((i) => i.id)).toEqual(['gloamcloak', 'sealed-letter']);
  });

  it('resolves holder headings through every name a character has', () => {
    const resolve = characterResolver(ledger.players);
    expect(resolve('Tessaly Brightwater')).toBe('tessaly');
    expect(resolve('Orrin (Varos)')).toBe('orrin-varos');
    expect(resolve('Orrin / Varos (brannoch)')).toBe('orrin-varos');
    expect(resolve("Tessaly's predecessor (quill)")).toBeUndefined();
  });
});

describe('items', () => {
  it('joins loot.md to Aurora by name, the archive keeping the story and Aurora the mechanics', () => {
    const lance = item('ember-lance');
    expect(lance.aurora?.id).toBe('ID_FIX_EMBER_LANCE');
    expect(lance.notes).toBe('Legendary; attunement; her spear');
    expect(lance).toMatchObject({ kind: 'Weapon', rarity: 'Legendary', attunement: true, place: 'carried' });
  });

  it('never gives a holder the file does not state', () => {
    expect(item('ring-of-the-tidewarden').holder).toEqual({ name: 'Tessaly Brightwater', id: 'tessaly' });
    expect(item('saltglass-knife').holder).toBeUndefined();
    expect(item('unfinished-bell').holder).toBeUndefined();
    for (const i of ledger.items) {
      if (i.holder) expect(['carried', 'prologue']).toContain(i.place);
    }
  });

  it('links a Prologue recipient who is a character', () => {
    expect(item('old-compass').holder).toEqual({ name: 'Hask', id: 'hask' });
  });

  it('keeps Aurora\'s items that loot.md does not record, as not found', () => {
    expect(item('crown-of-kelp')).toMatchObject({ place: 'aurora', found: false });
    expect(item('gloam-cloak')).toMatchObject({ place: 'aurora', found: false });
  });

  it('lists the abilities an item grants', () => {
    expect(item('plate-of-hours').grants).toEqual([{ id: 'steady-hand', name: 'Steady Hand' }]);
  });
});

describe('abilities', () => {
  it('joins a boon, and the parts of a party boon, to their Aurora gifts', () => {
    expect(ability('gift-of-the-wick').aurora?.id).toBe('ID_FIX_GIFT_WICK');
    expect(ability('gift-of-the-wick').kind).toBe('Supernatural gift');
    const lantern = ability('company-lantern');
    expect(lantern.parts.map((p) => p.aurora?.id ?? null)).toEqual(['ID_FIX_GIFT_LAMP_SIGHT', null]);
    expect(ledger.abilities.some((a) => a.name === 'Lamp Sight')).toBe(false);
  });

  it('grants a divine title to whoever the roster gives it', () => {
    const anvil = ability('shield-anvil-bear-the-weight');
    expect(anvil.kind).toBe('Divine title');
    expect(anvil.holders).toEqual([{ name: 'Orrin / Varos', id: 'orrin-varos' }]);
    expect(ability('mortal-sword')).toMatchObject({ granted: true, holders: [{ name: 'Tessaly', id: 'tessaly' }] });
  });

  it('marks a pending title as pending, and does not grant it on that alone', () => {
    expect(ability('high-priest')).toMatchObject({ granted: false, holders: [{ name: 'Tessaly', id: 'tessaly', pending: true }] });
  });

  it('grants what a dossier names to that character', () => {
    expect(ability('wickfire')).toMatchObject({ granted: true, holders: [{ name: 'Tessaly', id: 'tessaly' }], level: 3 });
    expect(ability('ascendant').holders.map((h) => h.id)).toEqual(['tessaly']);
  });

  it('follows Aurora grants from what is granted or found, holders and all', () => {
    expect(ability('shared-pain')).toMatchObject({ granted: true, level: 9 });
    expect(ability('shared-pain').holders.map((h) => h.id)).toEqual(['orrin-varos']);
    expect(ability('steady-hand').holders.map((h) => h.id)).toEqual(['tessaly']);
    expect(ability('steady-hand').grantedBy).toEqual([{ id: 'plate-of-hours', name: 'Plate of Hours', page: 'items' }]);
  });

  it('grants nothing from Aurora alone, nor from something not found', () => {
    expect(ability('destriant').granted).toBe(false);
    expect(ability('tideblade').granted).toBe(false);
    expect(ability('undertow')).toMatchObject({ granted: false, partOf: { id: 'tideblade', name: 'Tideblade' } });
    expect(ability('call-the-drowned').granted).toBe(false);
  });

  it('does not let a DM-only section grant anything', () => {
    expect(ledger.abilities.some((a) => a.holders.some((h) => /Wick$/.test(h.name)))).toBe(false);
  });
});

describe('the cross-check', () => {
  it('reports items in loot.md with no Aurora element, and the reverse', () => {
    expect(kinds('loot-without-aurora').some((m) => m.includes('Gloamcloak'))).toBe(true);
    expect(kinds('loot-without-aurora').some((m) => m.includes('Saltglass Knife'))).toBe(true);
    expect(kinds('aurora-without-archive').some((m) => m.includes('Gloam Cloak'))).toBe(true);
    expect(kinds('aurora-without-archive').some((m) => m.includes('Tideblade'))).toBe(true);
  });

  it('reports names joined only by reordering', () => {
    expect(kinds('name-differs')).toEqual([]);
  });

  it('reports a rarity the two sources disagree on', () => {
    expect(kinds('rarity-differs')).toEqual([
      '"Ring of the Tidewarden" is Very rare in loot.md and Rare in Aurora (core/items.xml).',
    ]);
  });

  it('reports a name listed twice in loot.md', () => {
    expect(kinds('duplicate-loot')).toEqual([
      'loot.md lists "Ember Lance (+2, Reach)" twice: under Assigned Items › Tessaly Brightwater and under Party Stash › Weapons.',
    ]);
  });

  it('reports the roster and a dossier disagreeing about the player', () => {
    expect(kinds('roster-dossier')).toEqual(['Orrin / Varos: _roster.md says the player is "brannoch (Bran)", the dossier "brann".']);
  });

  it('reports a player-run character with no dossier, and not a DM-run one', () => {
    expect(kinds('no-dossier')).toEqual(['Maud 7 is active in _roster.md but has no dossier under Players/.']);
  });

  it('reports equipment a dossier carries that loot.md does not', () => {
    expect(kinds('dossier-equipment')).toEqual([
      'Tessaly\'s dossier carries "Lantern of Hours" under Key Equipment; loot.md does not list it.',
    ]);
  });

  it('reports a boon with no Aurora element and a party passive boons.md lacks', () => {
    expect(kinds('boon-without-aurora').some((m) => m.includes('Lantern Oath'))).toBe(true);
    expect(kinds('passive-not-in-boons')).toEqual(['loot.md lists the party passive "Salt Ward", which boons.md does not.']);
  });

  it('only ever asks for review', () => {
    expect(ledger.findings.every((f) => f.severity === 'review')).toBe(true);
  });
});
