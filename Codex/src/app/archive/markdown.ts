/**
 * A small reader for the archive's markdown: the shapes the player dossiers, `_roster.md`,
 * `loot.md` and `boons.md` actually use, and nothing more.
 *
 * Headings, paragraphs, lists (nested by indentation), pipe tables and blockquotes. The
 * inline markup (`**bold**`, `*italic*`, links) is left in the text; the app renders it
 * through `inlineHtml`, which escapes first, so nothing here is ever HTML.
 *
 * **The DM-only marks are read here**, once, for every new source. Two kinds:
 *
 *   1. A `> [!DM]` callout, exactly as the NPC dossier writes one.
 *   2. Wording that says a passage is for the DM's eyes: "DM note", "known only to",
 *      "to be told to him in-game", "not to be stated". On a heading it marks the whole
 *      section and everything under it (a character's *Private Intelligence (from DM, known
 *      only to …)*); on a paragraph, list item or table row it marks that one.
 *
 * A marked block is kept, flagged, for the DM build and dropped from the player build by
 * `toPlayer` in `publish.ts`. Nothing here imports Angular.
 */

export interface ListItem {
  text: string;
  /** 0 for a top-level item, 1 for one indented under it, and so on. */
  depth: number;
}

export type Block =
  | { kind: 'p'; text: string; dmOnly?: boolean }
  | { kind: 'list'; ordered: boolean; items: ListItem[]; dmOnly?: boolean }
  | { kind: 'table'; head: string[]; rows: string[][]; dmOnly?: boolean }
  | { kind: 'quote'; text: string; dmOnly?: boolean };

export interface MdSection {
  heading: string;
  level: number;
  /** 1-based line of the heading. */
  line: number;
  /** True when the heading, or a heading above it, marks it for the DM. */
  dmOnly: boolean;
  blocks: Block[];
}

export interface MdDoc {
  /** The first `# ` heading, if any. */
  title: string | null;
  /** Blocks between the title and the first section heading. */
  preamble: Block[];
  /** Every `##`…`######` section, in order, flat. `level` says how they nest. */
  sections: MdSection[];
}

/** Wording that marks a heading or a block as the DM's. Kept narrow on purpose. */
export const DM_MARKERS: readonly RegExp[] = [
  /\bDM note\b/i,
  /\bDM[- ]only\b/i,
  /\bknown only to\b/i,
  /\bto be told to (?:him|her|them|the party)\b/i,
  /\bnot to be stated\b/i,
];

/** On a heading, "(from DM, …)" is a mark too. In prose it is only a citation. */
const HEADING_MARKERS: readonly RegExp[] = [...DM_MARKERS, /\bfrom (?:the )?DM\b/i];

export function isMarked(text: string): boolean {
  return DM_MARKERS.some((re) => re.test(text));
}

export function readMarkdown(source: string): MdDoc {
  const lines = source.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  const doc: MdDoc = { title: null, preamble: [], sections: [] };

  let current: Block[] = doc.preamble;
  /** Open headings, so a child of a marked section inherits the mark. */
  const stack: { level: number; dmOnly: boolean }[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    const heading = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2];
      if (level === 1 && doc.title === null && !doc.sections.length) {
        doc.title = text;
        i++;
        continue;
      }
      while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
      const inherited = stack.some((s) => s.dmOnly);
      const dmOnly = inherited || HEADING_MARKERS.some((re) => re.test(text));
      stack.push({ level, dmOnly });
      const section: MdSection = { heading: text, level, line: i + 1, dmOnly, blocks: [] };
      doc.sections.push(section);
      current = section.blocks;
      i++;
      continue;
    }

    if (!line.trim() || /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      i++;
      continue;
    }

    if (/^\s*\|/.test(line)) {
      const rows: string[] = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
      current.push(...markTable(readTable(rows)));
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quoted: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quoted.push(lines[i++].replace(/^\s*>\s?/, ''));
      current.push(...readQuote(quoted));
      continue;
    }

    const bullet = line.match(LIST_ITEM);
    if (bullet) {
      const ordered = /\d/.test(bullet[2]);
      const items: ListItem[] = [];
      while (i < lines.length) {
        const m = lines[i].match(LIST_ITEM);
        if (m) {
          items.push({ text: m[3].trim(), depth: Math.floor(m[1].replace(/\t/g, '  ').length / 2) });
          i++;
        } else if (lines[i].trim() && /^\s+\S/.test(lines[i]) && items.length) {
          // A wrapped line belongs to the item above it.
          items[items.length - 1].text += ' ' + lines[i].trim();
          i++;
        } else break;
      }
      current.push(...markList({ kind: 'list', ordered, items }));
      continue;
    }

    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,6})\s/.test(lines[i]) &&
      !/^\s*\|/.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) &&
      !LIST_ITEM.test(lines[i]) &&
      !/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(lines[i])
    ) {
      para.push(lines[i++].trim());
    }
    const text = para.join('\n');
    current.push(isMarked(text) ? { kind: 'p', text, dmOnly: true } : { kind: 'p', text });
  }

  return doc;
}

const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

/** The cells of one `| a | b |` row, outer pipes dropped. */
export function cells(row: string): string[] {
  const trimmed = row.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((c) => c.trim());
}

function readTable(rows: string[]): { kind: 'table'; head: string[]; rows: string[][] } {
  const [head = '', maybeRule, ...rest] = rows;
  const isRule = maybeRule !== undefined && /^\s*\|?\s*:?-{2,}/.test(maybeRule);
  const body = isRule ? rest : maybeRule === undefined ? rest : [maybeRule, ...rest];
  return { kind: 'table', head: cells(head), rows: body.map(cells) };
}

/** A `> [!DM]` callout becomes DM-only paragraphs; any other quote stays a quote. */
function readQuote(lines: string[]): Block[] {
  const dm = /^\[!DM\]/i.test(lines[0]?.trim() ?? '');
  const body = dm ? [lines[0].replace(/^\s*\[!DM\][^\S\n]*/i, ''), ...lines.slice(1)] : lines;
  const paragraphs: string[] = [];
  let open: string[] = [];
  for (const l of body) {
    if (l.trim()) open.push(l.trim());
    else if (open.length) {
      paragraphs.push(open.join('\n'));
      open = [];
    }
  }
  if (open.length) paragraphs.push(open.join('\n'));
  if (dm) return paragraphs.map((text) => ({ kind: 'p', text, dmOnly: true }));
  return paragraphs.map((text) =>
    isMarked(text) ? { kind: 'quote', text, dmOnly: true } : { kind: 'quote', text },
  );
}

/** A list with a marked item is split so that only the marked items are withheld. */
function markList(list: { kind: 'list'; ordered: boolean; items: ListItem[] }): Block[] {
  return runs(list.items, (item) => isMarked(item.text)).map(([dmOnly, items]) =>
    dmOnly ? { ...list, items, dmOnly: true } : { ...list, items },
  );
}

function markTable(table: { kind: 'table'; head: string[]; rows: string[][] }): Block[] {
  if (!table.rows.length) return [table];
  return runs(table.rows, (row) => isMarked(row.join(' '))).map(([dmOnly, rows]) =>
    dmOnly ? { ...table, rows, dmOnly: true } : { ...table, rows },
  );
}

/** Consecutive runs of items that share a verdict, in order. */
function runs<T>(items: readonly T[], test: (item: T) => boolean): [boolean, T[]][] {
  const out: [boolean, T[]][] = [];
  for (const item of items) {
    const verdict = test(item);
    const last = out[out.length - 1];
    if (last && last[0] === verdict) last[1].push(item);
    else out.push([verdict, [item]]);
  }
  return out;
}

// ---- small readers the source parsers share ----

/** `**Name:** rest`, `**Name**: rest`, `**Name** *(when)*: rest` → the name and the rest. */
export function boldLead(text: string): { name: string; rest: string } | null {
  const m = text.match(/^\*\*([^*]+?)\*\*\s*(.*)$/s);
  if (!m) return null;
  return { name: m[1].trim().replace(/:$/, '').trim(), rest: m[2].replace(/^:\s*/, '').trim() };
}

/** The text with its inline markup gone, on one line. */
export function plain(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * A heading or a name cell split into the name and its trailing parenthetical:
 * `Company Lantern *(Arc II, May 2022)*` → `Company Lantern`, `Arc II, May 2022`.
 */
export function splitParen(text: string): { name: string; paren?: string } {
  const flat = plain(text);
  const m = flat.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  if (!m || !m[1]) return { name: flat };
  return { name: m[1].trim(), paren: m[2].trim() };
}

/** Every block's text, for search and for the leak test. */
export function blockTexts(block: Block): string[] {
  switch (block.kind) {
    case 'p':
    case 'quote':
      return [block.text];
    case 'list':
      return block.items.map((item) => item.text);
    case 'table':
      return block.rows.flat().filter(Boolean);
  }
}
