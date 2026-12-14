import { describe, expect, it } from 'vitest';
import { COMPANY_PORTRAITS, neverPublished } from './company-portraits';
import { type SheetFile, chooseSheets, levelFromName, readAuroraCharacter, servedName, sheetDmOnly } from './sheets';

// Invented folders in the real ones' shape: a character folder with old sheets in
// `Sheets/`, the ruined future's in `Future/`, backups in `bck/`, and a document or two.

const pdf = (path: string, modified: string, size = 3_000_000, isSheet = true): SheetFile => ({ path, kind: 'pdf', modified, size, isSheet });
const aurora = (path: string, modified: string, level?: number, notes: string[] = []): SheetFile => ({
  path,
  kind: 'aurora',
  modified,
  size: 600_000,
  isSheet: true,
  aurora: { ...(level !== undefined ? { level } : {}), notes, elementIds: [] },
});

describe('levelFromName', () => {
  it('reads the level however the file name writes it', () => {
    expect(levelFromName('Tessaly Lvl14.pdf')).toBe(14);
    expect(levelFromName('tessaly_lvl7.pdf')).toBe(7);
    expect(levelFromName('Tessaly_Lightward_Lvl_10.pdf')).toBe(10);
    expect(levelFromName('New_Timeline_-_Orrin_-_Elf_Duskblade_-_7_lvl.pdf')).toBe(7);
    expect(levelFromName('tessaly 16 A.pdf')).toBe(16);
    expect(levelFromName('tessaly11.pdf')).toBe(11);
    expect(levelFromName('sable (shade scout) - 12.pdf')).toBe(12);
  });

  it('does not take a date, a copy counter or the name for a level', () => {
    expect(levelFromName('tessaly-2022-01-16.pdf')).toBeUndefined();
    expect(levelFromName('tessaly_lightward (12).pdf')).toBeUndefined();
    expect(levelFromName('Maud 7.pdf', ['maud', '7'])).toBeUndefined();
    expect(levelFromName('Maud 7 lvl 9.pdf', ['maud', '7'])).toBe(9);
    expect(levelFromName('tessaly.pdf')).toBeUndefined();
  });
});

describe('chooseSheets', () => {
  it('takes the highest level, and says why each other file was passed over', () => {
    const { chosen, passedOver } = chooseSheets([
      pdf('Tessaly/Sheets/tessaly_lvl7.pdf', '2022-02-06'),
      pdf('Tessaly/Sheets/tessaly_11.pdf', '2022-06-01'),
      pdf('Tessaly/tessaly 16.pdf', '2026-11-20'),
      pdf('Tessaly/backstory.pdf', '2026-12-01', 400_000, false),
    ]);
    expect(chosen.map((c) => [c.file.path, c.level])).toEqual([['Tessaly/tessaly 16.pdf', 16]]);
    expect(passedOver).toContainEqual({ path: 'Tessaly/Sheets/tessaly_11.pdf', reason: 'a lower level (11)' });
    expect(passedOver).toContainEqual({ path: 'Tessaly/backstory.pdf', reason: 'not a character sheet (a PDF without form fields)' });
  });

  it('never takes the ruined future: Future/, the old timeline, or a copy of a Future/ file', () => {
    const { chosen, passedOver } = chooseSheets([
      pdf('Orrin/Future/orrin_lvl12.pdf', '2022-01-16', 2_100_000),
      pdf('Orrin/orrin_lvl12.pdf', '2022-01-16', 2_100_000),
      pdf('Orrin/Old_Timeline_-_Orrin_-_11_lvl.pdf', '2022-01-16'),
      pdf('Orrin/New_Timeline_-_Orrin_-_7_lvl.pdf', '2022-01-16'),
    ]);
    expect(chosen.map((c) => c.file.path)).toEqual(['Orrin/New_Timeline_-_Orrin_-_7_lvl.pdf']);
    const reasons = Object.fromEntries(passedOver.map((p) => [p.path, p.reason]));
    expect(reasons['Orrin/Future/orrin_lvl12.pdf']).toBe('from the Future/ timeline');
    expect(reasons['Orrin/orrin_lvl12.pdf']).toBe('a copy of Orrin/Future/orrin_lvl12.pdf');
    expect(reasons['Orrin/Old_Timeline_-_Orrin_-_11_lvl.pdf']).toBe('named for the old timeline');
  });

  it('breaks a tie of level by the newer file, and lets a newer unlevelled file win', () => {
    expect(chooseSheets([pdf('T/t_lvl9.pdf', '2024-01-01'), pdf('T/t lvl9.pdf', '2025-01-01')]).chosen[0].file.path).toBe('T/t lvl9.pdf');
    const { chosen } = chooseSheets([pdf('T/t lvl11.pdf', '2022-01-16'), pdf('T/t (12).pdf', '2023-02-04')]);
    expect(chosen[0].file.path).toBe('T/t (12).pdf');
    expect(chosen[0].level).toBeUndefined();
  });

  it('chooses the PDF and the Aurora file separately, and takes the Aurora file\'s own level', () => {
    const { chosen } = chooseSheets([pdf('M/Knight Lvl16.pdf', '2026-11-09'), aurora('M/Knight Lvl17.dnd5e', '2026-12-12', 17)]);
    expect(chosen.map((c) => [c.file.kind, c.level, c.levelFrom])).toEqual([
      ['pdf', 16, 'name'],
      ['aurora', 17, 'file'],
    ]);
  });

  it('uses bck/ only when it holds the only file of that kind, and says so', () => {
    const { chosen, passedOver } = chooseSheets([
      pdf('S/sable 12.pdf', '2026-10-10'),
      pdf('S/bck/sable 12 old.pdf', '2026-09-10'),
      aurora('S/bck/Sable.dnd5e', '2026-11-09', 12),
    ]);
    expect(chosen.map((c) => [c.file.path, c.fromBackup])).toEqual([
      ['S/sable 12.pdf', false],
      ['S/bck/Sable.dnd5e', true],
    ]);
    expect(passedOver).toContainEqual({ path: 'S/bck/sable 12 old.pdf', reason: 'a backup in bck/' });
  });

  it('chooses nothing from a folder of pictures', () => {
    expect(chooseSheets([]).chosen).toEqual([]);
  });
});

describe('readAuroraCharacter', () => {
  const xml = `﻿<?xml version="1.0" encoding="utf-8"?>
<character version="1.20.1126">
  <display-properties><name>Orrin Varos</name><race>Elf</race><class>Duskblade</class><level>9</level></display-properties>
  <build>
    <information><notes><note column="left"><![CDATA[Owes the harbourmaster &amp; the guild.]]></note><note column="right" /></notes></information>
    <appearance />
    <backstory><![CDATA[_]]></backstory>
    <elements><element type="Feat" id="ID_FIXTURE_FEAT_STEADY_HAND" /><element type="Spell" id="ID_FIXTURE_SPELL_UNDERTOW" /></elements>
  </build>
</character>`;

  it('reads the name, the level, the written fields and the elements', () => {
    const c = readAuroraCharacter(xml);
    expect(c.name).toBe('Orrin Varos');
    expect(c.level).toBe(9);
    expect(c.notes).toEqual(['Owes the harbourmaster & the guild.']);
    expect(c.elementIds).toEqual(['ID_FIXTURE_FEAT_STEADY_HAND', 'ID_FIXTURE_SPELL_UNDERTOW']);
  });
});

describe('who sees a sheet', () => {
  it('keeps a DM-run character\'s sheet for the DM', () => {
    expect(sheetDmOnly('dm', pdf('S/sable 12.pdf', '2026-10-10'))).toBe('the Dungeon Master runs this character');
  });

  it('publishes a player\'s own sheet, fallen or not', () => {
    expect(sheetDmOnly('player', pdf('_Dead/Hask/hask_lvl5.pdf', '2022-01-01'))).toBeUndefined();
    expect(sheetDmOnly('player', aurora('T/Tessaly.dnd5e', '2026-01-01', 9, ['Owes the guild.']))).toBeUndefined();
  });

  it('keeps a sheet back where its name or its Aurora notes carry the archive\'s DM-only wording', () => {
    expect(sheetDmOnly('player', pdf('T/tessaly DM-only.pdf', '2026-01-01'))).toBe('its file name is marked for the Dungeon Master');
    expect(sheetDmOnly('player', aurora('T/Tessaly.dnd5e', '2026-01-01', 9, ['The mark is known only to Orrin.']))).toBe(
      'its Aurora notes carry a passage marked for the Dungeon Master',
    );
  });
});

describe('the served name and the never-published list', () => {
  it('keeps the file recognisable and safe for a URL', () => {
    expect(servedName("Sable (Shade) - 12.PDF")).toBe('sable-shade-12.pdf');
    expect(servedName('Knight Lvl17.dnd5e')).toBe('knight-lvl17.dnd5e');
  });

  it('refuses the DM\'s play aids and the private tattoo, wherever they sit', () => {
    expect(neverPublished('Sable/Fight Flow/round one.png')).toBe(true);
    expect(neverPublished('Sable/Per Class Sheets/rogue.pdf')).toBe(true);
    expect(neverPublished('Tessaly/Friends/cat.jpg')).toBe(true);
    // The one private picture the players' folder is known to hold, named in the map's own list.
    expect(neverPublished('Sable/Johanna Tattoo.jpg')).toBe(true);
    expect(neverPublished('Tessaly/tessaly.jpg')).toBe(false);
  });

  it('has no portrait in the committed map that is on that list', () => {
    expect(Object.values(COMPANY_PORTRAITS).filter(neverPublished)).toEqual([]);
  });
});
