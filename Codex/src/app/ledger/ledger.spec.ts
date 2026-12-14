import { describe, expect, it } from 'vitest';
import { dmPayloads, toPlayer } from '../archive/publish';
import { fixtureLedger } from '../archive/testing';
import { ABILITIES, COMPANY, ITEMS, applyQuery, countWhere, emptyQuery, openId, pageOf } from './filtering';
import {
  abilityCard,
  abilityDetail,
  itemCard,
  itemDetail,
  longDate,
  playerCard,
  playerDetail,
  renderBlocks,
  sheetLevelNote,
  sheetLinks,
  whereText,
  type LinkContext,
} from './presentation';

const ledger = fixtureLedger();
const dm = dmPayloads(ledger, new Date('2026-12-14T00:00:00Z'));
const player = toPlayer(dm, (id) => id !== 'the-drowned-saint');
const ids = <T extends { records: { id: string }[] }[]>(sections: T) => sections.flatMap((s) => s.records.map((r) => r.id));

const everything: LinkContext = { has: () => true };
const playerLinks: LinkContext = {
  has: (page, id) =>
    page === 'npc'
      ? id !== 'the-drowned-saint'
      : (page === 'company' ? player.players : page === 'items' ? player.items : player.abilities).records.some((r) => r.id === id),
};

describe('the query', () => {
  it('searches every word, in any field the page reads', () => {
    const q = { ...emptyQuery('place'), text: 'her spear' };
    expect(ids(applyQuery(ITEMS, dm.items.records, q))).toEqual(['ember-lance']);
    const holder = { ...emptyQuery('place'), text: 'tidewarden tessaly' };
    expect(ids(applyQuery(ITEMS, dm.items.records, holder))).toEqual(['ring-of-the-tidewarden']);
  });

  it('treats pills as alternatives', () => {
    const q = { ...emptyQuery('name'), pills: new Set(['kind:Weapon', 'kind:Ring']) };
    expect(ids(applyQuery(ITEMS, player.items.records, q)).sort()).toEqual(['ember-lance', 'ember-lance-2-reach', 'ring-of-the-tidewarden', 'saltglass-knife']);
  });

  it('treats sidebar rows as alternatives within a group and as conditions across groups', () => {
    // The ring is Very rare in loot.md and Rare in Aurora: Aurora keeps the mechanics, rarity among them.
    const either = { ...emptyQuery('name'), rows: new Set(['rarity:Legendary', 'rarity:Very rare']) };
    expect(ids(applyQuery(ITEMS, player.items.records, either)).sort()).toEqual(['ember-lance', 'ember-lance-2-reach', 'gloamcloak', 'plate-of-hours']);
    const both = { ...either, rows: new Set([...either.rows, 'tune:yes']) };
    expect(ids(applyQuery(ITEMS, player.items.records, both)).sort()).toEqual(['ember-lance', 'ember-lance-2-reach', 'plate-of-hours']);
  });

  it('groups items by where the ledger puts them', () => {
    expect(applyQuery(ITEMS, dm.items.records, emptyQuery('place')).map((s) => s.label)).toEqual([
      'Carried',
      'Projects and missing pieces',
      'In the party stash',
      'Retired or broken down',
      'The Prologue party',
      'In Aurora only, not in the archive',
    ]);
  });

  it('groups the Company into the living and the fallen, and filters by title', () => {
    expect(applyQuery(COMPANY, player.players.records, emptyQuery('roster')).map((s) => [s.label, s.records.length])).toEqual([
      ['With the Company', 4],
      ['Fallen', 1],
    ]);
    const swords = { ...emptyQuery('roster'), rows: new Set(['title:Mortal Sword']) };
    expect(ids(applyQuery(COMPANY, player.players.records, swords))).toEqual(['tessaly']);
  });

  it('offers a holder row for each character, the party first', () => {
    const rows = ABILITIES.rows(player.abilities.records).map((r) => r.label);
    expect(rows[0]).toBe('The Iron Company');
    expect(rows).toEqual(['The Iron Company', 'Hask', 'Orrin / Varos', 'Tessaly']);
    const party = ABILITIES.rows(player.abilities.records).find((r) => r.key === 'holder:party')!;
    expect(countWhere(player.abilities.records, party)).toBe(1);
  });
});

describe('the URL', () => {
  it('reads the page and the open record', () => {
    expect(pageOf('/items/ember-lance')).toBe('items');
    expect(pageOf('/company')).toBe('company');
    expect(pageOf('/npc/hask')).toBe('roster');
    expect(pageOf('/forge')).toBe('forge');
    expect(openId('/abilities/high-priest?x=1', 'abilities')).toBe('high-priest');
    expect(openId('/abilities', 'abilities')).toBeNull();
    expect(openId('/items/x', 'abilities')).toBeNull();
  });
});

describe('cards and panels', () => {
  it('say who carries an item only where the ledger says so', () => {
    const records = player.items.records;
    const byId = (id: string) => records.find((r) => r.id === id)!;
    expect(whereText(byId('ring-of-the-tidewarden'))).toBe('Carried by Tessaly Brightwater');
    expect(itemCard(byId('ring-of-the-tidewarden'), 'Tessaly').foot[0].text).toBe('Carried by Tessaly');
    // The note says "for Orrin when he wants it"; the card does not turn that into a holder.
    expect(JSON.stringify(itemCard(byId('ring-of-the-tidewarden'), 'Tessaly').foot)).not.toContain('Orrin');
    expect(itemCard(byId('saltglass-knife')).foot[0].text).toBe('In the party stash');
    expect(itemDetail(byId('saltglass-knife'), playerLinks).facts.find((f) => f.label === 'Where')?.value).toBe('In the party stash');
  });

  it('link a holder to their record, and nothing the view cannot open', () => {
    const ring = player.items.records.find((r) => r.id === 'ring-of-the-tidewarden')!;
    const d = itemDetail(ring, playerLinks, 'Tessaly');
    expect(d.facts.find((f) => f.label === 'Carried by')?.links).toEqual([{ text: 'Tessaly', route: ['/company', 'tessaly'] }]);
    const tessaly = player.players.records.find((p) => p.id === 'tessaly')!;
    const links = playerDetail(tessaly, playerLinks).links.flatMap((g) => g.links.map((l) => l.route.join('/')));
    expect(links).toContain('/items/ember-lance');
    expect(links).toContain('/npc/captain-ilse-marrow');
  });

  it('flag a DM-only record on its card and in its panel', () => {
    const crown = dm.items.records.find((r) => r.id === 'crown-of-kelp')!;
    expect(itemCard(crown).dmOnly).toBeTruthy();
    expect(itemDetail(crown, everything).dmOnly).toBeTruthy();
    const destriant = dm.abilities.records.find((r) => r.id === 'destriant')!;
    expect(abilityCard(destriant).dmOnly).toBeTruthy();
  });

  it('mark a pending holder as pending', () => {
    const priest = dm.abilities.records.find((r) => r.id === 'high-priest')!;
    expect(abilityCard(priest).foot[0].text).toBe('Tessaly (pending)');
    expect(abilityDetail(priest, everything).facts.find((f) => f.label === 'Held by')?.links?.[0]).toMatchObject({ text: 'Tessaly', note: 'pending' });
  });

  it('show a character as the roster has them', () => {
    const sable = player.players.records.find((p) => p.id === 'sable')!;
    const card = playerCard(sable);
    expect(card.foot.map((f) => f.text)).toContain('Run by the Dungeon Master');
    const d = playerDetail(sable, playerLinks);
    expect(d.sections[0].blocks[0]).toMatchObject({ kind: 'p', html: 'possibly the hand of the Drowned Saint; unconfirmed' });
  });

  it('mark the dead, and only the dead, for a red card', () => {
    const hask = dm.players.records.find((p) => p.id === 'hask')!;
    expect(playerCard(hask).dead).toBe(true);
    for (const id of ['tessaly', 'sable', 'orrin-varos']) {
      expect(playerCard(dm.players.records.find((p) => p.id === id)!).dead).toBeUndefined();
    }
  });

  it('escape everything before it becomes markup', () => {
    const out = renderBlocks([
      { kind: 'p', text: '<img src=x onerror=alert(1)> **bold**' },
      { kind: 'table', head: ['<b>'], rows: [['<script>']] },
    ]);
    expect(JSON.stringify(out)).not.toMatch(/<(img|script|b)[ >]/);
    expect(out[0]).toMatchObject({ html: '&lt;img src=x onerror=alert(1)&gt; <strong>bold</strong>' });
  });
});

describe('portraits and character sheets', () => {
  const tessaly = dm.players.records.find((p) => p.id === 'tessaly')!;
  const sable = dm.players.records.find((p) => p.id === 'sable')!;

  it('put the thumbnail on the card and the whole picture, enlargeable, in the panel', () => {
    expect(playerCard(tessaly).art).toEqual({ src: 'company/portraits/tessaly.jpg', monogram: 'T' });
    expect(playerDetail(tessaly, everything).art).toEqual({ src: 'company/portraits/full/tessaly.jpg', full: 'company/portraits/full/tessaly.jpg', monogram: 'T' });
  });

  it('open the PDF and download the Aurora file, each with its own level and date', () => {
    const links = playerDetail(sable, everything).sheets!;
    expect(links.map((l) => [l.label, l.download ?? null])).toEqual([
      ['Character sheet (PDF)', null],
      ['Aurora Builder character file', 'Sable on the Wick.dnd5e'],
    ]);
    expect(links[0].meta).toBe('Level 11 · saved 30 September 2026 · 2.5 MB');
    expect(links.every((l) => l.dmOnly)).toBe(true);
  });

  it('show no sheet section where the view has none', () => {
    const sablePlayer = player.players.records.find((p) => p.id === 'sable')!;
    expect(playerDetail(sablePlayer, playerLinks).sheets).toEqual([]);
  });

  it('say so when the PDF and the Aurora file were saved at different levels, and never reconcile them', () => {
    const at = (kind: 'pdf' | 'aurora', level?: number) => ({ kind, href: `x.${kind}`, fileName: 'x', modified: '2026-12-12', size: 1, ...(level ? { level } : {}) });
    expect(sheetLevelNote([at('pdf', 16), at('aurora', 17)])).toBe(
      'The PDF is at level 16 and the Aurora file at level 17: they were saved at different times.',
    );
    expect(sheetLevelNote([at('pdf', 16), at('aurora', 16)])).toBeUndefined();
    expect(sheetLevelNote([at('pdf'), at('aurora', 15)])).toBeUndefined();
    expect(sheetLinks([at('pdf')])[0].meta).toBe('Level not stated · saved 12 December 2026 · 1 kB');
    expect(longDate('2026-01-05')).toBe('5 January 2026');
  });
});
