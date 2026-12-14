/** The fixture sources joined into a ledger, for the specs. Not part of any build. */

import { parseAuroraFile } from './aurora';
import { parseBoons } from './boons';
import { BOONS, GIFTS_XML, ITEMS_XML, LOOT, NPCS, ORRIN, ROSTER, TESSALY } from './fixture';
import { type LedgerSources, attachCompanyFiles, buildLedger } from './ledger';
import type { SheetRef } from './sheets';
import { parseLoot } from './loot';
import { parsePlayerDossier, parseRoster } from './players';

export function fixtureSources(): LedgerSources {
  return {
    roster: parseRoster(ROSTER),
    dossiers: [
      { folder: 'Orrin', dossier: parsePlayerDossier(ORRIN, 'Players/Orrin/orrin.md') },
      { folder: 'Tessaly', dossier: parsePlayerDossier(TESSALY, 'Players/Tessaly/tessaly.md') },
    ],
    loot: parseLoot(LOOT),
    boons: parseBoons(BOONS),
    aurora: [parseAuroraFile(ITEMS_XML, 'core/items.xml'), parseAuroraFile(GIFTS_XML, 'core/gifts.xml')],
    npcs: NPCS,
  };
}

/**
 * What the tool would find in the players' own folder: a portrait for a player with no NPC
 * record, a player's sheet, and the DM-run character's sheets, flagged as the tool flags them.
 */
export function fixtureCompanyFiles(): { portraits: Record<string, { thumb: string; full: string }>; sheets: Record<string, SheetRef[]> } {
  return {
    portraits: {
      tessaly: { thumb: 'company/portraits/tessaly.jpg', full: 'company/portraits/full/tessaly.jpg' },
      // Sable has an NPC portrait, which wins: this one is never used.
      sable: { thumb: 'company/portraits/sable.jpg', full: 'company/portraits/full/sable.jpg' },
    },
    sheets: {
      tessaly: [{ kind: 'pdf', href: 'company/sheets/tessaly/tessaly-lantern-9.pdf', fileName: 'tessaly lantern 9.pdf', level: 9, modified: '2026-10-02', size: 2_900_000 }],
      sable: [
        { kind: 'pdf', href: 'company/sheets/sable/sable-shade-scout-11.pdf', fileName: 'sable (shade scout) 11.pdf', level: 11, modified: '2026-09-30', size: 2_600_000, dmOnly: 'the Dungeon Master runs this character' },
        { kind: 'aurora', href: 'company/sheets/sable/sable-on-the-wick.dnd5e', fileName: 'Sable on the Wick.dnd5e', level: 11, modified: '2026-10-01', size: 52_000, dmOnly: 'the Dungeon Master runs this character' },
      ],
    },
  };
}

export function fixtureLedger() {
  const ledger = buildLedger(fixtureSources());
  attachCompanyFiles(ledger, fixtureCompanyFiles());
  return ledger;
}
