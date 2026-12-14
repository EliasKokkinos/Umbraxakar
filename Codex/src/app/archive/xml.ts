/**
 * Just enough XML to read Aurora Builder's content files: elements, attributes, text,
 * comments, CDATA and the five named entities plus numeric ones. No DTDs, no namespaces.
 *
 * Node has no DOMParser and the build must not grow a dependency for eleven files, so this
 * is a small tokenizer. It is strict where it matters: a closing tag that does not match
 * the open one throws with a line number, because Aurora would refuse the file too and the
 * Codex should not quietly publish half of it. Nothing here imports Angular.
 */

export interface XmlNode {
  name: string;
  attrs: Record<string, string>;
  children: (XmlNode | string)[];
  /** 1-based line of the opening tag. */
  line: number;
}

export class XmlError extends Error {
  constructor(
    message: string,
    readonly line: number,
  ) {
    super(`${message} (line ${line})`);
  }
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return NAMED[body.toLowerCase()] ?? whole;
  });
}

/** Parses a document and returns its root element. */
export function parseXml(source: string): XmlNode {
  const text = source.replace(/^﻿/, '');
  const root: XmlNode = { name: '#document', attrs: {}, children: [], line: 1 };
  const stack: XmlNode[] = [root];
  let pos = 0;
  let line = 1;

  const advance = (to: number) => {
    for (let k = pos; k < to; k++) if (text.charCodeAt(k) === 10) line++;
    pos = to;
  };

  while (pos < text.length) {
    const lt = text.indexOf('<', pos);
    if (lt === -1) {
      pushText(stack[stack.length - 1], text.slice(pos));
      advance(text.length);
      break;
    }
    if (lt > pos) {
      pushText(stack[stack.length - 1], text.slice(pos, lt));
      advance(lt);
    }

    if (text.startsWith('<!--', pos)) {
      const end = text.indexOf('-->', pos + 4);
      if (end === -1) throw new XmlError('Unclosed comment', line);
      advance(end + 3);
      continue;
    }
    if (text.startsWith('<![CDATA[', pos)) {
      const end = text.indexOf(']]>', pos + 9);
      if (end === -1) throw new XmlError('Unclosed CDATA section', line);
      stack[stack.length - 1].children.push(text.slice(pos + 9, end));
      advance(end + 3);
      continue;
    }
    if (text.startsWith('<?', pos) || text.startsWith('<!', pos)) {
      const end = text.indexOf('>', pos);
      if (end === -1) throw new XmlError('Unclosed declaration', line);
      advance(end + 1);
      continue;
    }

    const end = findTagEnd(text, pos);
    if (end === -1) throw new XmlError('Unclosed tag', line);
    const raw = text.slice(pos + 1, end);
    const tagLine = line;
    advance(end + 1);

    if (raw.startsWith('/')) {
      const name = raw.slice(1).trim();
      const open = stack.pop();
      if (!open || open === root || open.name !== name) {
        throw new XmlError(`Closing </${name}> does not match <${open?.name ?? 'nothing'}>`, tagLine);
      }
      continue;
    }

    const selfClosing = raw.endsWith('/');
    const body = selfClosing ? raw.slice(0, -1) : raw;
    const nameMatch = body.match(/^\s*([^\s/>]+)/);
    if (!nameMatch) throw new XmlError('A tag with no name', tagLine);
    const node: XmlNode = { name: nameMatch[1], attrs: readAttrs(body.slice(nameMatch[0].length)), children: [], line: tagLine };
    stack[stack.length - 1].children.push(node);
    if (!selfClosing) stack.push(node);
  }

  if (stack.length > 1) throw new XmlError(`<${stack[stack.length - 1].name}> is never closed`, stack[stack.length - 1].line);
  const first = root.children.find((c): c is XmlNode => typeof c !== 'string');
  if (!first) throw new XmlError('No root element', 1);
  return first;
}

/** The `>` that ends a tag, skipping any inside quoted attribute values. */
function findTagEnd(text: string, from: number): number {
  let quote: string | null = null;
  for (let k = from + 1; k < text.length; k++) {
    const c = text[k];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '>') return k;
  }
  return -1;
}

function readAttrs(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source))) attrs[m[1]] = decodeEntities(m[3] ?? m[4] ?? '');
  return attrs;
}

function pushText(parent: XmlNode, raw: string): void {
  if (!raw) return;
  parent.children.push(decodeEntities(raw));
}

// ---- reading helpers ----

export function childElements(node: XmlNode, name?: string): XmlNode[] {
  return node.children.filter((c): c is XmlNode => typeof c !== 'string' && (!name || c.name === name));
}

export function firstChild(node: XmlNode, name: string): XmlNode | undefined {
  return childElements(node, name)[0];
}

/** All the text inside a node, whitespace collapsed. */
export function textOf(node: XmlNode): string {
  return node.children
    .map((c) => (typeof c === 'string' ? c : textOf(c)))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}
