/** The fixture sources joined into a ledger, for the specs. Not part of any build. */

import { parseAuroraFile } from './aurora';
import { parseBoons } from './boons';
import { BOONS, GIFTS_XML, ITEMS_XML, LOOT, NPCS, ORRIN, ROSTER, TESSALY } from './fixture';
import { type LedgerSources, buildLedger } from './ledger';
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

export function fixtureLedger() {
  return buildLedger(fixtureSources());
}
