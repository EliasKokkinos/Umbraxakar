import { describe, expect, it } from 'vitest';
import { auroraFacts, auroraView, classOf, parseAuroraFile } from './aurora';
import { GIFTS_XML, ITEMS_XML } from './fixture';
import { XmlError, decodeEntities, parseXml, textOf } from './xml';

describe('the XML reader', () => {
  it('decodes the named and numeric entities', () => {
    expect(decodeEntities('&quot;a&quot; &amp; &#8220;b&#8221; &#x2212;1')).toBe('"a" & “b” −1');
  });

  it('skips comments, so a commented-out element is not loaded — as Aurora would not load it', () => {
    const file = parseAuroraFile(ITEMS_XML, 'core/items.xml');
    expect(file.elements.map((e) => e.name)).not.toContain('Saltglass Knife');
  });

  it('refuses a closing tag that does not match, with the line', () => {
    expect(() => parseXml('<a>\n<b></a>')).toThrow(XmlError);
    expect(() => parseXml('<a>\n<b></a>')).toThrow(/line 2/);
  });

  it('keeps CDATA as text', () => {
    expect(textOf(parseXml('<a><![CDATA[<b>not a tag</b>]]></a>'))).toBe('<b>not a tag</b>');
  });
});

describe('parseAuroraFile', () => {
  const items = parseAuroraFile(ITEMS_XML, 'core/items.xml');
  const lance = items.elements.find((e) => e.name === 'Ember Lance')!;

  it('reads the info block', () => {
    expect(items.title).toBe('Fixture Items');
    expect(items.version).toBe('1.0.3');
  });

  it('reads setters, the sheet line and the grants', () => {
    expect(lance.sheet).toBe('+2 spear; +1d6 fire.');
    const plate = items.elements.find((e) => e.name === 'Plate of Hours')!;
    expect(plate.grants).toEqual([{ type: 'Feat', id: 'ID_FIX_FEAT_STEADY_HAND' }]);
  });

  it('converts the description to blocks with emphasis as markdown, never nested', () => {
    expect(lance.blocks[0]).toEqual({ kind: 'p', text: 'A lance of **banked ember** & ash.' });
  });

  it('reads a list inside a paragraph and a table', () => {
    expect(lance.blocks[1]).toEqual({
      kind: 'list',
      ordered: false,
      items: [
        { text: '*Kindle.* +1d6 fire on a hit.', depth: 0 },
        { text: 'Lights a lamp at ten paces.', depth: 0 },
      ],
    });
    expect(lance.blocks[2]).toEqual({ kind: 'table', head: ['Roll', 'Effect'], rows: [['1', 'Sputter']] });
  });

  it('reduces any other tag to its words, so no markup from the XML survives', () => {
    expect(lance.blocks[3]).toEqual({ kind: 'p', text: 'alert(1)' });
    expect(JSON.stringify(lance.blocks)).not.toMatch(/<[a-z]/i);
  });
});

describe('classOf and the facts', () => {
  const items = parseAuroraFile(ITEMS_XML, 'core/items.xml').elements;
  const gifts = parseAuroraFile(GIFTS_XML, 'core/gifts.xml').elements;
  const byName = (name: string) => [...items, ...gifts].find((e) => e.name === name)!;

  it('puts supernatural gifts with the abilities even though Aurora calls them magic items', () => {
    expect(classOf(byName('Ember Lance'))).toBe('item');
    expect(classOf(byName('Lamp Sight'))).toBe('ability');
    expect(classOf(byName('Wickfire'))).toBe('ability');
  });

  it('states a weapon\'s mechanics', () => {
    expect(auroraFacts(byName('Ember Lance'))).toEqual([
      { label: 'Type', value: 'Weapon (spear)' },
      { label: 'Rarity', value: 'Legendary' },
      { label: 'Attunement', value: 'Required' },
      { label: 'Enhancement', value: '+2' },
      { label: 'Damage', value: '1d8 piercing' },
    ]);
  });

  it('states a spell\'s', () => {
    expect(auroraFacts(byName('Wickfire'))).toEqual([
      { label: 'Level', value: '3rd level' },
      { label: 'School', value: 'Evocation' },
      { label: 'Casting time', value: '1 action' },
      { label: 'Range', value: '60 feet' },
      { label: 'Duration', value: 'Instantaneous' },
      { label: 'Components', value: 'V, S' },
    ]);
  });

  it('views carry the mechanics and nothing about who has them', () => {
    const view = auroraView(byName('Ember Lance'), new Map());
    expect(Object.keys(view).sort()).toEqual(['blocks', 'facts', 'file', 'id', 'name', 'sheet', 'type']);
  });
});
