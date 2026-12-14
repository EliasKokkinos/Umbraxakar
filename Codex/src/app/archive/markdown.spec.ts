import { describe, expect, it } from 'vitest';
import { blockTexts, boldLead, isMarked, plain, readMarkdown, splitParen } from './markdown';
import { TESSALY } from './fixture';

describe('readMarkdown', () => {
  const doc = readMarkdown(TESSALY);

  it('takes the first # heading as the title and the lines under it as the preamble', () => {
    expect(doc.title).toBe('Tessaly Brightwater');
    expect(doc.preamble).toHaveLength(1);
    expect(doc.preamble[0]).toMatchObject({ kind: 'p' });
  });

  it('keeps sections flat, in order, with their levels', () => {
    expect(doc.sections.map((s) => `${s.level} ${s.heading}`).slice(0, 4)).toEqual([
      '2 Backstory',
      '2 Class & Abilities',
      '3 Ascendant Status',
      '3 Custom Spell — Wickfire',
    ]);
  });

  it('marks a private section and everything under it as the DM\'s', () => {
    const marked = doc.sections.filter((s) => s.dmOnly).map((s) => s.heading);
    expect(marked).toEqual(['Private Intelligence (from DM, known only to Tessaly)', 'Lore: The Wick']);
    const after = doc.sections.find((s) => s.heading === 'Current Status');
    expect(after?.dmOnly).toBe(false);
  });

  it('marks one paragraph the DM has not told yet, and not the one beside it', () => {
    const status = doc.sections.find((s) => s.heading === 'Current Status')!;
    expect(status.blocks.map((b) => !!b.dmOnly)).toEqual([false, true]);
  });

  it('reads a [!DM] callout as DM-only paragraphs and any other quote as a quote', () => {
    const md = '## A\n\n> [!DM]\n> The vault is empty.\n>\n> The key is fake.\n\n> *Last updated: May.*\n';
    const blocks = readMarkdown(md).sections[0].blocks;
    expect(blocks).toEqual([
      { kind: 'p', text: 'The vault is empty.', dmOnly: true },
      { kind: 'p', text: 'The key is fake.', dmOnly: true },
      { kind: 'quote', text: '*Last updated: May.*' },
    ]);
  });

  it('splits a list so only a marked item is withheld', () => {
    const md = '## A\n\n- one\n- two *(DM note: secret)*\n- three\n';
    const blocks = readMarkdown(md).sections[0].blocks;
    expect(blocks.map((b) => [b.dmOnly ?? false, blockTexts(b)])).toEqual([
      [false, ['one']],
      [true, ['two *(DM note: secret)*']],
      [false, ['three']],
    ]);
  });

  it('splits a table the same way, keeping the head on each part', () => {
    const md = '## A\n\n| Item | Notes |\n|---|---|\n| **A** | fine |\n| **B** | *(DM note: no)* |\n';
    const blocks = readMarkdown(md).sections[0].blocks;
    expect(blocks).toHaveLength(2);
    expect(blocks[1]).toMatchObject({ kind: 'table', head: ['Item', 'Notes'], rows: [['**B**', '*(DM note: no)*']], dmOnly: true });
  });

  it('nests list items by indentation and joins wrapped lines', () => {
    const md = '## A\n\n- top\n  - under\n  carried on\n';
    const list = readMarkdown(md).sections[0].blocks[0];
    expect(list).toMatchObject({ kind: 'list', items: [{ text: 'top', depth: 0 }, { text: 'under carried on', depth: 1 }] });
  });
});

describe('the marks', () => {
  it('reads the wording the archive uses', () => {
    expect(isMarked('Unresolved. *(DM note: a draft awaits.)*')).toBe(true);
    expect(isMarked('*(DM ruling, 2 March 2026; to be told to him in-game)*')).toBe(true);
    expect(isMarked('Not to be stated unprompted in-game.')).toBe(true);
  });

  it('does not take a citation of the DM for a secret', () => {
    expect(isMarked('DM noted the bridge is out')).toBe(false);
    expect(isMarked('A feat owed by DM')).toBe(false);
    expect(isMarked('Unusable *(DM ruling, 2 March 2026)*')).toBe(false);
  });
});

describe('the small readers', () => {
  it('boldLead takes the colon inside or outside the bold', () => {
    expect(boldLead('**Lamp Sight:** see in darkness')).toEqual({ name: 'Lamp Sight', rest: 'see in darkness' });
    expect(boldLead('**Steady Hand** *(1/long rest):* reroll')).toEqual({ name: 'Steady Hand', rest: '*(1/long rest):* reroll' });
    expect(boldLead('plain')).toBeNull();
  });

  it('splitParen separates a name from its trailing parenthetical', () => {
    expect(splitParen('Company Lantern *(Arc II, May 2022)*')).toEqual({ name: 'Company Lantern', paren: 'Arc II, May 2022' });
    expect(splitParen('Orrin / Varos')).toEqual({ name: 'Orrin / Varos' });
  });

  it('plain drops the markup', () => {
    expect(plain('**A** and *b* and [c](d)')).toBe('A and b and c');
  });
});
