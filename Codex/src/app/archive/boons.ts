/**
 * `Loot/boons.md`: the gifts granted outside levelling, from gods, factions and events.
 *
 * Four shapes live in the file, one per `##` section:
 *
 *   - *Party-Wide Boons*: one `###` per boon; its bold-led bullets are its parts
 *     (`**Lamp Sight:** …`), and Aurora often has an element per part.
 *   - *Individual Boons*: one `###` per character, then each boon as a paragraph whose
 *     first line is only its bold name and a date: `**Lantern Oath** *(June 2022)*`.
 *   - *Divine Title Gifts*: one `###` per gift, held by whoever holds the title in
 *     `_roster.md`.
 *   - *Legacy Boons*: a table of the old party's boons.
 *
 * **`boons.md` is the record that a boon was granted, to whom and when**; Aurora's
 * supernatural-gifts file is the record of the mechanics. Nothing here imports Angular.
 */

import { type Block, boldLead, plain, readMarkdown, splitParen } from './markdown';
import { normal } from './names';

export type BoonScope = 'party' | 'individual' | 'title' | 'legacy';

export interface BoonEntry {
  name: string;
  /** The parenthetical after the name: usually when it was granted. */
  when?: string;
  scope: BoonScope;
  /** The holder heading or Character cell as written: `Tessaly Brightwater (quill)`. */
  holder?: string;
  blocks: Block[];
  /** Bold-led bullets of a party-wide boon: its named parts. */
  parts: { name: string; text: string }[];
  line: number;
}

export function parseBoons(markdown: string): BoonEntry[] {
  const doc = readMarkdown(markdown);
  const boons: BoonEntry[] = [];
  let scope: BoonScope | null = null;

  for (const section of doc.sections) {
    if (section.level === 2) {
      const h = section.heading.toLowerCase();
      scope = /party-wide/.test(h) ? 'party' : /individual/.test(h) ? 'individual' : /divine title/.test(h) ? 'title' : /legacy/.test(h) ? 'legacy' : null;
      if (scope === 'legacy') boons.push(...legacyRows(section.blocks, section.line));
      continue;
    }
    if (section.level !== 3 || !scope || scope === 'legacy') continue;

    if (scope === 'individual') {
      boons.push(...individualBoons(section.heading, section.blocks, section.line));
      continue;
    }

    const { name, paren } = splitParen(section.heading);
    const parts: BoonEntry['parts'] = [];
    for (const block of section.blocks) {
      if (block.kind !== 'list' || block.dmOnly) continue;
      for (const item of block.items) {
        const lead = boldLead(item.text);
        if (lead) parts.push({ name: splitParen(lead.name).name, text: item.text });
      }
    }
    boons.push({
      name,
      ...(paren ? { when: paren } : {}),
      scope,
      blocks: section.blocks,
      parts,
      line: section.line,
    });
  }
  return boons;
}

/** A paragraph whose first line is only `**Name**` and, optionally, `*(when)*`. */
const BOON_HEAD = /^\*\*([^*]+)\*\*\s*(?:\*\(([^)]*)\)\*)?\s*$/;

function individualBoons(holderHeading: string, blocks: Block[], line: number): BoonEntry[] {
  const holder = plain(holderHeading);
  const out: BoonEntry[] = [];
  let open: BoonEntry | null = null;
  for (const block of blocks) {
    if (block.kind === 'p') {
      const [first, ...rest] = block.text.split('\n');
      const head = first.match(BOON_HEAD);
      if (head) {
        open = {
          name: head[1].trim(),
          ...(head[2] ? { when: head[2].trim() } : {}),
          scope: 'individual',
          holder,
          blocks: rest.length ? [{ ...block, text: rest.join('\n') }] : [],
          parts: [],
          line,
        };
        out.push(open);
        continue;
      }
    }
    // A note before the first boon ("no standalone boon text posted") belongs to no boon.
    if (open) open.blocks.push(block);
  }
  return out;
}

function legacyRows(blocks: Block[], line: number): BoonEntry[] {
  const out: BoonEntry[] = [];
  for (const block of blocks) {
    if (block.kind !== 'table') continue;
    const keys = block.head.map((h) => normal(plain(h)));
    const at = (k: string) => keys.indexOf(k);
    const [who, what, effect] = [at('character'), at('boon'), at('effect')];
    if (what < 0) continue;
    for (const row of block.rows) {
      const name = plain(row[what] ?? '');
      if (!name) continue;
      out.push({
        name,
        scope: 'legacy',
        ...(who >= 0 && row[who] ? { holder: plain(row[who]) } : {}),
        blocks: effect >= 0 && row[effect] ? [{ kind: 'p', text: row[effect], ...(block.dmOnly ? { dmOnly: true } : {}) }] : [],
        parts: [],
        line,
      });
    }
  }
  return out;
}
