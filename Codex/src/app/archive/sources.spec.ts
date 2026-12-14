import { describe, expect, it } from 'vitest';
import { parseBoons } from './boons';
import { BOONS, LOOT, ORRIN, ROSTER, TESSALY } from './fixture';
import { lootAttunement, lootRarity, parseLoot, readRarity } from './loot';
import { characterNames, folderMatches, isDossierFile, parsePlayerDossier, parseRoster } from './players';

describe('parseRoster', () => {
  const roster = parseRoster(ROSTER);

  it('reads both tables of characters, the active and the fallen', () => {
    expect(roster.rows.map((r) => [r.name, r.active, r.status])).toEqual([
      ['Tessaly', true, 'Active'],
      ['Orrin / Varos', true, 'Active'],
      ['Sable', true, 'Active'],
      ['Maud 7', true, 'Active'],
      ['Hask', false, 'Killed at the Salt Gate (Arc II)'],
    ]);
  });

  it('reads a dash as nothing recorded', () => {
    const dashed = parseRoster(ROSTER.replace('| Shade Scout |', '| — |'));
    expect(dashed.rows[2].raceClass).toBeUndefined();
  });

  it('keeps a name\'s own parenthetical as an alias', () => {
    expect(roster.rows[3].aliases).toEqual(['MD 7']);
  });

  it('reads the divine titles, held and pending', () => {
    expect(roster.titles[0]).toEqual({
      character: 'Tessaly',
      titles: [
        { title: 'Mortal Sword', state: 'held' },
        { title: 'High Priest', state: 'pending' },
      ],
      god: 'The Lamplighter',
    });
  });

  it('keeps the notes verbatim, a suspicion still a suspicion', () => {
    expect(roster.notes[0]).toEqual({ name: 'Sable', text: 'possibly the hand of the Drowned Saint; unconfirmed' });
  });

  it('reads the last-updated line', () => {
    expect(roster.updated).toBe('March 2026');
  });
});

describe('a character\'s dossier', () => {
  const dossier = parsePlayerDossier(TESSALY, 'Players/Tessaly/tessaly.md');

  it('reads the header as labelled facts', () => {
    expect(dossier.meta).toEqual([
      { label: 'Player', value: 'quill' },
      { label: 'Race/Class', value: 'Human Lantern Cleric' },
      { label: 'Divine Role', value: 'Mortal Sword of the Lamplighter' },
      { label: 'Born', value: 'Tessaly of the Wick' },
    ]);
  });

  it('picks the dossier out of a folder of play aids', () => {
    expect(isDossierFile('Brightwater-Tessaly', 'tessaly-brightwater.md')).toBe(true);
    expect(isDossierFile('Orrin', 'orrin.md')).toBe(true);
    expect(isDossierFile('Sable', 'sable-combat-guide.md')).toBe(false);
    expect(isDossierFile('Sable', 'healing-spells.md')).toBe(false);
    expect(isDossierFile('Orrin', 'orrin.pdf')).toBe(false);
  });

  it('matches a folder to a roster row by a word of the name', () => {
    const roster = parseRoster(ROSTER);
    expect(folderMatches('Orrin', roster.rows[1])).toBe(true);
    expect(folderMatches('Maud', roster.rows[3])).toBe(true);
    expect(folderMatches('Tessaly', roster.rows[1])).toBe(false);
  });

  it('answers to the dossier\'s heading, and to a parenthetical that names them, not one that names someone else', () => {
    const roster = parseRoster(ROSTER);
    expect(characterNames(roster.rows[0], dossier)).toEqual(['Tessaly', 'Tessaly Brightwater']);
    expect(characterNames(roster.rows[1], parsePlayerDossier(ORRIN, 'x'))).toEqual(['Orrin / Varos', 'Orrin', 'Varos']);
    const formerly = parsePlayerDossier('# Varos (formerly Hask)\n', 'x');
    expect(characterNames(roster.rows[1], formerly)).not.toContain('Hask');
  });
});

describe('parseLoot', () => {
  const loot = parseLoot(LOOT);
  const named = (name: string) => loot.entries.filter((e) => e.name === name);

  it('takes a holder only from a holder heading', () => {
    const ring = named('Ring of the Tidewarden')[0];
    expect(ring.holder).toBe('Tessaly Brightwater');
    // "for Orrin when he wants it" is a note, not a holder.
    expect(ring.place).toBe('carried');
  });

  it('gives a stash item no holder, whatever its note says', () => {
    const knife = named('Saltglass Knife')[0];
    expect(knife.place).toBe('stash');
    expect(knife.holder).toBeUndefined();
  });

  it('reads an italic row under a character as listed, not carried', () => {
    const bell = named('Unfinished Bell')[0];
    expect(bell.place).toBe('unrecorded');
    expect(bell.holder).toBeUndefined();
  });

  it('keeps the qualifier in the full name', () => {
    expect(named('Ember Lance')[0].fullName).toBe('Ember Lance (+2, Reach)');
  });

  it('marks a note carrying a DM note', () => {
    expect(named('Sealed Letter')[0].notesDmOnly).toBe(true);
  });

  it('reads the Prologue\'s recipients as holders, and skips the currency', () => {
    expect(named('Old Compass')[0]).toMatchObject({ place: 'prologue', holder: 'Hask' });
    expect(loot.entries.some((e) => /Salt Gate/.test(e.name))).toBe(false);
  });

  it('reads the quantity column', () => {
    expect(named('Potion of Brine')[0].qty).toBe('2');
  });

  it('keeps the pending list, all of it marked for the DM, out of the items', () => {
    expect(loot.pending.length).toBeGreaterThan(0);
    expect(loot.pending.every((b) => b.dmOnly)).toBe(true);
    expect(loot.entries.some((e) => /Drowned chest/.test(e.name))).toBe(false);
  });

  it('lists the party passives apart, for the check against boons.md', () => {
    expect(loot.passives).toEqual(['Company Lantern', 'Salt Ward']);
  });

  it('reads rarity and attunement from what a row says', () => {
    expect(lootRarity(named('Ember Lance')[0])).toBe('Legendary');
    expect(lootRarity(named('Gloamcloak')[0])).toBe('Very rare');
    expect(lootAttunement(named('Ring of the Tidewarden')[0])).toBe(true);
    expect(lootAttunement(named('Saltglass Knife')[0])).toBeNull();
    expect(readRarity('Very Rare')).toBe('Very rare');
  });
});

describe('parseBoons', () => {
  const boons = parseBoons(BOONS);
  const named = (name: string) => boons.find((b) => b.name === name)!;

  it('reads a party-wide boon with its parts', () => {
    const lantern = named('Company Lantern');
    expect(lantern).toMatchObject({ scope: 'party', when: 'Arc II, May 2022' });
    expect(lantern.parts.map((p) => p.name)).toEqual(['Lamp Sight', 'Warm Hands']);
  });

  it('reads individual boons under their holder, each from its bold first line', () => {
    expect(named('Lantern Oath')).toMatchObject({ scope: 'individual', holder: 'Tessaly Brightwater (quill)', when: 'June 2022' });
    expect(named('Lantern Oath').blocks).toEqual([{ kind: 'p', text: 'Tessaly may relight a dead lamp once a day.' }]);
    expect(named('Gift of the Wick').holder).toBe('Tessaly Brightwater (quill)');
  });

  it('makes no boon of a holder note', () => {
    expect(boons.some((b) => /standalone/.test(b.name))).toBe(false);
  });

  it('reads the divine title gifts and the legacy table', () => {
    expect(named('Shield Anvil — Bear the Weight')).toMatchObject({ scope: 'title', when: '1/Long Rest' });
    expect(named('Salt Blood')).toMatchObject({ scope: 'legacy', holder: 'Hask' });
  });
});
