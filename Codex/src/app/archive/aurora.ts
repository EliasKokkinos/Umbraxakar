/**
 * Reading Aurora Builder's content XML (`core/*.xml` in this repo) for the mechanics of an
 * item, spell, feat, gift or subclass feature.
 *
 * **Aurora is the source of record for the mechanics, and only for them.** Who has a thing,
 * and the story of how it came to them, is the archive's (`loot.md`, `boons.md`, the player
 * dossiers). `ledger.ts` joins the two by name and keeps no copy of either.
 *
 * Aurora's descriptions are HTML. They are **converted, never injected**: the tags this
 * repo uses (`p`, `div`, `br`, `ul`/`li`, `table`, `strong`/`b`, `em`/`i`, `h5`/`h6`) become
 * the same `Block`s the markdown reader makes, with emphasis as `**`/`*`, and everything
 * else is reduced to its text. The app renders those through `inlineHtml`, which escapes
 * first. A `<script>` in an XML file would arrive as the words inside it. Nothing here
 * imports Angular.
 */

import type { Block, ListItem } from './markdown';
import { type XmlNode, childElements, firstChild, parseXml, textOf } from './xml';

export interface AuroraSetter {
  name: string;
  value: string;
  attrs: Record<string, string>;
}

export interface AuroraElement {
  id: string;
  name: string;
  /** Aurora's element type: `Magic Item`, `Spell`, `Feat`, `Archetype`, … */
  type: string;
  /** The file it came from, relative to the repo root: `core/weapons.xml`. */
  file: string;
  line: number;
  setters: AuroraSetter[];
  blocks: Block[];
  /** The short version Aurora prints on the character sheet. */
  sheet?: string;
  grants: { type: string; id: string; level?: number }[];
}

export interface AuroraFile {
  file: string;
  title?: string;
  version?: string;
  elements: AuroraElement[];
}

/** What a published entry carries of its Aurora element. */
export interface AuroraView {
  id: string;
  file: string;
  name: string;
  type: string;
  facts: { label: string; value: string }[];
  blocks: Block[];
  sheet?: string;
  /** A companion's traits and actions, folded in from their own elements. */
  parts?: { name: string; kind: string; blocks: Block[] }[];
}

export function parseAuroraFile(xml: string, file: string): AuroraFile {
  const root = parseXml(xml);
  const info = firstChild(root, 'info');
  const update = info && firstChild(info, 'update');
  const title = info && firstChild(info, 'name');
  return {
    file,
    ...(title ? { title: textOf(title) } : {}),
    ...(update?.attrs['version'] ? { version: update.attrs['version'] } : {}),
    elements: childElements(root, 'element').map((el) => readElement(el, file)),
  };
}

function readElement(el: XmlNode, file: string): AuroraElement {
  const setters = (firstChild(el, 'setters') ? childElements(firstChild(el, 'setters')!, 'set') : []).map((s) => {
    const { name = '', ...attrs } = s.attrs;
    return { name, value: textOf(s), attrs };
  });
  const description = firstChild(el, 'description');
  const sheet = firstChild(el, 'sheet');
  const sheetText = sheet && (firstChild(sheet, 'description') ? textOf(firstChild(sheet, 'description')!) : '');
  const rules = firstChild(el, 'rules');
  const grants = (rules ? childElements(rules, 'grant') : []).map((g) => ({
    type: g.attrs['type'] ?? '',
    id: g.attrs['id'] ?? '',
    ...(g.attrs['level'] && Number.isFinite(Number(g.attrs['level'])) ? { level: Number(g.attrs['level']) } : {}),
  }));
  return {
    id: el.attrs['id'] ?? '',
    name: el.attrs['name'] ?? '',
    type: el.attrs['type'] ?? '',
    file,
    line: el.line,
    setters,
    blocks: description ? toBlocks(description) : [],
    ...(sheetText ? { sheet: safeText(sheetText) } : {}),
    grants,
  };
}

export function setter(el: AuroraElement, name: string): AuroraSetter | undefined {
  return el.setters.find((s) => s.name === name);
}

export function setterValue(el: AuroraElement, name: string): string | undefined {
  const value = setter(el, name)?.value.trim();
  return value ? value : undefined;
}

/** Which of the Codex's pages an element belongs on. */
export type AuroraClass = 'item' | 'ability' | 'part';

export function classOf(el: AuroraElement): AuroraClass {
  if (/^Companion (?:Trait|Action)$/.test(el.type)) return 'part';
  if (el.type === 'Magic Item') return setterValue(el, 'category') === 'Supernatural Gifts' ? 'ability' : 'item';
  if (el.type === 'Companion') return 'item';
  return 'ability';
}

// ---- HTML to blocks ----

const BLOCK_TAGS = new Set(['p', 'div', 'ul', 'ol', 'table', 'thead', 'tbody', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'br', 'section', 'blockquote']);

/** Literal asterisks would read as emphasis once rendered, so they become the operator. */
function safeText(text: string): string {
  return text.replace(/\*/g, '∗');
}

export function toBlocks(node: XmlNode): Block[] {
  const out: Block[] = [];
  let buffer = '';
  const flush = () => {
    const text = tidy(buffer);
    if (text) out.push({ kind: 'p', text });
    buffer = '';
  };

  for (const child of node.children) {
    if (typeof child === 'string') {
      buffer += safeText(child);
      continue;
    }
    switch (child.name) {
      case 'br':
        flush();
        break;
      case 'ul':
      case 'ol': {
        flush();
        const items = listItems(child, 0);
        if (items.length) out.push({ kind: 'list', ordered: child.name === 'ol', items });
        break;
      }
      case 'table': {
        flush();
        const rows = tableRows(child);
        if (rows.length) out.push({ kind: 'table', head: rows[0], rows: rows.slice(1) });
        break;
      }
      case 'h1':
      case 'h2':
      case 'h3':
      case 'h4':
      case 'h5':
      case 'h6': {
        flush();
        const text = tidy(inline(child, true));
        if (text) out.push({ kind: 'p', text: `**${text}**` });
        break;
      }
      default:
        if (BLOCK_TAGS.has(child.name)) {
          flush();
          out.push(...toBlocks(child));
        } else {
          buffer += inlineOf(child, false);
        }
    }
  }
  flush();
  return out;
}

function inlineOf(node: XmlNode, inEmphasis: boolean): string {
  const strong = node.name === 'strong' || node.name === 'b';
  const em = node.name === 'em' || node.name === 'i';
  if ((strong || em) && !inEmphasis) {
    const inner = inline(node, true);
    const lead = inner.match(/^\s*/)![0];
    const trail = inner.match(/\s*$/)![0];
    const core = tidy(inner);
    if (!core) return inner;
    const mark = strong ? '**' : '*';
    return `${lead ? ' ' : ''}${mark}${core}${mark}${trail ? ' ' : ''}`;
  }
  return inline(node, inEmphasis);
}

/** A node's text with emphasis marked once; emphasis inside emphasis is only text. */
function inline(node: XmlNode, inEmphasis: boolean): string {
  return node.children
    .map((c) => {
      if (typeof c === 'string') return safeText(c);
      if (c.name === 'br') return ' ';
      if (BLOCK_TAGS.has(c.name)) return ' ' + inline(c, inEmphasis) + ' ';
      return inlineOf(c, inEmphasis);
    })
    .join('');
}

function listItems(list: XmlNode, depth: number): ListItem[] {
  const items: ListItem[] = [];
  for (const li of childElements(list)) {
    if (li.name !== 'li') continue;
    const nested = childElements(li).filter((c) => c.name === 'ul' || c.name === 'ol');
    const own: XmlNode = { ...li, children: li.children.filter((c) => typeof c === 'string' || (c.name !== 'ul' && c.name !== 'ol')) };
    const text = tidy(inline(own, false));
    if (text) items.push({ text, depth });
    for (const sub of nested) items.push(...listItems(sub, depth + 1));
  }
  return items;
}

function tableRows(table: XmlNode): string[][] {
  const rows: string[][] = [];
  const visit = (node: XmlNode) => {
    for (const child of childElements(node)) {
      if (child.name === 'tr') {
        rows.push(childElements(child).filter((c) => c.name === 'td' || c.name === 'th').map((c) => tidy(inline(c, false))));
      } else visit(child);
    }
  };
  visit(table);
  return rows;
}

function tidy(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/\*\*\s*\*\*/g, '')
    .trim();
}

// ---- the facts a page shows ----

const ORDINAL = ['Cantrip', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

/** The labelled mechanics an element states in its setters, in the order a reader wants them. */
export function auroraFacts(el: AuroraElement): { label: string; value: string }[] {
  const facts: { label: string; value: string }[] = [];
  const add = (label: string, value: string | undefined) => {
    if (value) facts.push({ label, value });
  };
  const s = (name: string) => setterValue(el, name);

  if (el.type === 'Spell') {
    const level = s('level');
    add('Level', level === undefined ? undefined : level === '0' ? 'Cantrip' : `${ORDINAL[Number(level)] ?? level} level`);
    add('School', s('school'));
    add('Casting time', s('time'));
    add('Range', s('range'));
    add('Duration', s('duration'));
    const parts = [
      s('hasVerbalComponent') === 'true' ? 'V' : '',
      s('hasSomaticComponent') === 'true' ? 'S' : '',
      s('hasMaterialComponent') === 'true' ? `M${s('materialComponent') ? ` (${s('materialComponent')})` : ''}` : '',
    ].filter(Boolean);
    add('Components', parts.join(', '));
    if (s('isConcentration') === 'true') add('Concentration', 'Yes');
    if (s('isRitual') === 'true') add('Ritual', 'Yes');
    return facts;
  }

  if (el.type === 'Companion') {
    add('Creature', [s('size'), s('type')?.toLowerCase(), s('alignment') ? `, ${s('alignment')?.toLowerCase()}` : ''].filter(Boolean).join(' ').replace(' ,', ','));
    add('Armour class', s('ac'));
    add('Hit points', s('hp'));
    add('Speed', s('speed'));
    const abilities = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma']
      .map((a) => (s(a) ? `${a.slice(0, 3).replace(/^./, (c) => c.toUpperCase())} ${s(a)}` : ''))
      .filter(Boolean);
    add('Abilities', abilities.join(' · '));
    add('Skills', s('skills'));
    add('Senses', s('senses'));
    add('Languages', s('languages'));
    return facts;
  }

  const type = setter(el, 'type');
  if (type?.value && type.value !== 'Epic Boon') {
    add('Type', type.attrs['addition'] ? `${type.value} (${type.attrs['addition']})` : type.value);
  }
  add('Rarity', s('rarity'));
  const attunement = setter(el, 'attunement');
  if (attunement?.value === 'true') add('Attunement', attunement.attrs['addition'] ? `Required, ${attunement.attrs['addition']}` : 'Required');
  const enhancement = s('enhancement');
  if (enhancement && enhancement !== '0') add('Enhancement', `+${enhancement}`);
  const damage = setter(el, 'damage');
  if (damage?.value) add('Damage', damage.attrs['type'] ? `${damage.value} ${damage.attrs['type']}` : damage.value);
  add('Armour', s('armor'));
  add('Charges', s('charges'));
  return facts;
}

/** The view a published entry carries: what Aurora says, never who has it. */
export function auroraView(el: AuroraElement, byId: ReadonlyMap<string, AuroraElement>): AuroraView {
  const parts: NonNullable<AuroraView['parts']> = [];
  if (el.type === 'Companion') {
    for (const key of ['traits', 'actions']) {
      for (const id of (setterValue(el, key) ?? '').split(',').map((x) => x.trim()).filter(Boolean)) {
        const part = byId.get(id);
        if (part) parts.push({ name: part.name, kind: key === 'traits' ? 'Trait' : 'Action', blocks: part.blocks });
      }
    }
  }
  return {
    id: el.id,
    file: el.file,
    name: el.name,
    type: el.type,
    facts: auroraFacts(el),
    blocks: el.blocks,
    ...(el.sheet ? { sheet: el.sheet } : {}),
    ...(parts.length ? { parts } : {}),
  };
}
