/**
 * Parsing `NPC/npc-detailed.md` into records.
 *
 * The dossier is the table of record for every person the Iron Company has met — about
 * ninety of them across six tiers. It is prose first and data second, and it stays that
 * way: the Codex is generated *from* the dossier, never kept alongside it, because a
 * second copy is stale the moment Johanna edits the first.
 *
 * Two shapes of entry live in the same file. Tiers I to V are headed sections with a
 * meta block and prose. Tier VI is one table of minor characters. Both become the same
 * `NpcRecord`.
 *
 * Nothing here imports Angular. It is pure functions over a string, which is why the
 * whole parser can be tested against the real archive file without a browser.
 */

import { type ArcNumber, firstArc, latestArc, romanToNumber } from './arcs';

/** A paragraph of an entry. A DM-only one came out of a `> [!DM]` callout. */
export interface Passage {
  text: string;
  dmOnly: boolean;
}

/** A Tier VI row that only points at a full entry elsewhere, e.g. "See Tier IV". */
export interface Pointer {
  name: string;
  targetTier: number;
}

export interface NpcRecord {
  /** Slug derived from the name. Stable enough to use in a URL. */
  id: string;
  name: string;
  /**
   * The other names this person goes by, for search and for resolving a Tier VI
   * pointer that uses one. Includes the name itself.
   */
  aliases: string[];
  epithet?: string;
  tier: number;
  /** The `**Label:** value` lines at the head of an entry, in order. */
  meta: { label: string; value: string }[];
  /** Tier VI only: the role cell. */
  role?: string;
  /** The `**Current status:**` line, or the Tier VI status cell. */
  status?: string;
  firstArc: ArcNumber | null;
  latestArc: ArcNumber | null;
  /** False when the party has only heard the name. */
  met: boolean;
  /** True when `met` was inferred from weak wording rather than stated outright. */
  metInferred: boolean;
  passages: Passage[];
  /** Published path of this record's roster thumbnail, filled in by the build. */
  portrait?: string;
  /** Published path of the full picture, for the dossier page. */
  portraitFull?: string;
  /** Every picture of this person, primary first. Filled in by the build. */
  gallery?: { thumb: string; full: string; dmOnly?: boolean }[];
  /** 1-based line in the source file where the entry starts. */
  line: number;
}

export interface TierInfo {
  number: number;
  label: string;
  /** The italic line under the tier heading, where there is one. */
  blurb?: string;
  /** A `> [!DM]` callout that belongs to the tier rather than to one record. */
  notes: Passage[];
}

export interface ParseWarning {
  kind:
    | 'unreadable-tier'
    | 'entry-outside-tier'
    | 'no-status'
    | 'met-inferred'
    | 'unattached-dm-note'
    | 'unreadable-row';
  message: string;
  /** The record this concerns, where there is one. */
  id?: string;
  line: number;
}

export interface Dossier {
  title: string;
  tiers: TierInfo[];
  records: NpcRecord[];
  pointers: Pointer[];
  warnings: ParseWarning[];
}

/**
 * Wording that states outright that the party has not met someone.
 *
 * The `(?!\s+since)` is load-bearing. Hull Beddict and Seren Pedac are "not directly
 * involved *since* Arc II" — a statement about recency by people the party met in Arc II.
 * Fear Sengar is "Not directly engaged", full stop, and never was. Two phrases a word
 * apart meaning opposite things, and getting it wrong hides a met NPC from the players.
 */
const UNMET_STATED = [
  /\bnot yet met\b/i,
  /\bnot yet found\b/i,
  /\bnever found\b/i,
  /\bnot directly (?:engaged|involved)\b(?!\s+since)/i,
];

/** Wording that merely suggests it. These produce a warning as well as a verdict. */
const UNMET_IMPLIED = [/\(named\)/i, /\bnamed only\b/i, /\bmentioned by\b/i];

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[‘’']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * The names a person answers to, read from the conventions the archive already uses:
 *
 *   `### Tyr / Thyr *(God of Justice)*`                 — slashes in the heading
 *   `### Anuna *(also Ekatairina / Evelyn / Cassandra)*` — "also" in the epithet
 *   `### Mael *(posing as Bug the Architect)*`           — a worn identity
 *
 * This matters beyond search. A layered identity is one person, and the Codex has to
 * know that or it renders them twice: Thetas and the Panion Seer were two records in
 * the roster until the aliases told the parser they are the same man.
 */
export function readAliases(name: string, epithet?: string): string[] {
  const names = new Set<string>();
  const add = (s: string) => {
    const trimmed = s.trim();
    if (trimmed) names.add(trimmed);
  };

  add(name);
  for (const part of name.split('/')) add(part);

  if (epithet) {
    const also = epithet.match(/^also\s+(.+)$/i);
    if (also) for (const part of also[1].split(/\s*[/,]\s*/)) add(part);

    const posing = epithet.match(/^posing as\s+(.+)$/i);
    if (posing) add(posing[1]);
  }

  return [...names];
}

/** `### Anomander Rake *(Son of Darkness)*` → name and epithet. */
function readHeading(line: string): { name: string; epithet?: string } | null {
  const m = line.match(/^###\s+(.+?)\s*$/);
  if (!m) return null;

  const withEpithet = m[1].match(/^(.*?)\s*\*\((.+)\)\*$/);
  if (withEpithet) return { name: withEpithet[1].trim(), epithet: withEpithet[2].trim() };
  return { name: m[1].trim() };
}

/** `**First appearance:** Arc I (…)` → label and value, for a line that is only that. */
function readMetaLine(line: string): { label: string; value: string } | null {
  const m = line.match(/^\*\*([^*:]+):\*\*\s*(.*)$/);
  return m ? { label: m[1].trim(), value: m[2].trim() } : null;
}

function decideMet(haystack: string): { met: boolean; inferred: boolean } {
  if (UNMET_STATED.some((re) => re.test(haystack))) return { met: false, inferred: false };
  if (UNMET_IMPLIED.some((re) => re.test(haystack))) return { met: false, inferred: true };
  return { met: true, inferred: false };
}

/** Strips `**bold**`, `*italic*` and `[text](link)` down to the words. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1');
}

/**
 * Reads a `> [!DM]` callout starting at `i`, returning the passage and the line after it.
 * Any blockquote that is not a DM callout is treated as ordinary prose.
 */
function readCallout(lines: string[], i: number): { passage: Passage; next: number } | null {
  if (!/^>\s*\[!DM\]\s*$/i.test(lines[i])) return null;

  const body: string[] = [];
  let j = i + 1;
  while (j < lines.length && lines[j].startsWith('>')) {
    body.push(lines[j].replace(/^>\s?/, ''));
    j++;
  }
  return { passage: { text: body.join('\n').trim(), dmOnly: true }, next: j };
}

export function parseDossier(markdown: string): Dossier {
  const lines = markdown.split(/\r?\n/);

  let title = '';
  const tiers: TierInfo[] = [];
  const records: NpcRecord[] = [];
  const pointers: Pointer[] = [];
  const warnings: ParseWarning[] = [];

  let tier: TierInfo | null = null;
  let record: NpcRecord | null = null;
  /** Meta lines only count in the unbroken run right under a heading. */
  let inMetaBlock = false;
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    const text = paragraph.join('\n').trim();
    paragraph = [];
    if (!text || !record) return;

    const meta = readMetaLine(text);
    if (meta && /^current status$/i.test(meta.label)) {
      record.status = meta.value;
      return;
    }
    record.passages.push({ text, dmOnly: false });
  };

  const closeRecord = () => {
    flushParagraph();
    if (!record) return;

    const searchable = [
      ...record.meta.map((m) => `${m.label}: ${m.value}`),
      record.status ?? '',
      record.role ?? '',
    ].join('\n');

    const verdict = decideMet(searchable);
    record.met = verdict.met;
    record.metInferred = verdict.inferred;

    // The meta block is authoritative about when someone first appeared — that is what
    // the "First appearance" line is for. Nothing is authoritative about the last time,
    // so the latest arc is the furthest one the whole entry mentions: an entry whose
    // body carries it to Arc XII should not read "Arc V" because the header stopped there.
    const arcText = searchable + '\n' + record.passages.map((p) => p.text).join('\n');
    record.firstArc = firstArc(searchable) ?? firstArc(arcText);
    record.latestArc = latestArc(arcText);

    if (!record.status) {
      warnings.push({
        kind: 'no-status',
        message: `${record.name} has no "Current status" line.`,
        id: record.id,
        line: record.line,
      });
    }
    if (verdict.inferred) {
      warnings.push({
        kind: 'met-inferred',
        message:
          `${record.name} is treated as not-yet-met because the entry only implies it. ` +
          `Say so outright ("not yet met") to settle it.`,
        id: record.id,
        line: record.line,
      });
    }

    records.push(record);
    record = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;

    if (!title && line.startsWith('# ')) {
      title = line.slice(2).trim();
      continue;
    }

    // ---- tier heading ----
    const tierHeading = line.match(/^##\s+Tier\s+([IVXLC]+)\s*(?:[—-]\s*(.*))?$/i);
    if (tierHeading) {
      closeRecord();
      const number = romanToNumber(tierHeading[1]);
      if (number === null) {
        warnings.push({
          kind: 'unreadable-tier',
          message: `Could not read a tier number from "${line.trim()}".`,
          line: lineNo,
        });
        tier = null;
        continue;
      }
      tier = { number, label: (tierHeading[2] ?? '').trim(), notes: [] };
      tiers.push(tier);
      continue;
    }

    // ---- entry heading ----
    const heading = readHeading(line);
    if (heading) {
      closeRecord();
      if (!tier) {
        warnings.push({
          kind: 'entry-outside-tier',
          message: `"${heading.name}" appears before any tier heading and was skipped.`,
          line: lineNo,
        });
        continue;
      }
      record = {
        id: slugify(heading.name),
        name: heading.name,
        aliases: readAliases(heading.name, heading.epithet),
        ...(heading.epithet ? { epithet: heading.epithet } : {}),
        tier: tier.number,
        meta: [],
        firstArc: null,
        latestArc: null,
        met: true,
        metInferred: false,
        passages: [],
        line: lineNo,
      };
      inMetaBlock = true;
      continue;
    }

    // ---- DM callout ----
    const callout = readCallout(lines, i);
    if (callout) {
      flushParagraph();
      if (record) {
        record.passages.push(callout.passage);
      } else if (tier) {
        attachTierNote(tier, callout.passage, records, warnings, lineNo);
      }
      i = callout.next - 1;
      continue;
    }

    // ---- Tier VI table ----
    if (tier && !record && /^\|\s*Name\s*\|/i.test(line)) {
      i = readTable(lines, i, tier, records, pointers, warnings) - 1;
      continue;
    }

    if (/^-{3,}\s*$/.test(line)) {
      flushParagraph();
      inMetaBlock = false;
      continue;
    }

    if (!line.trim()) {
      flushParagraph();
      inMetaBlock = false;
      continue;
    }

    // ---- inside an entry ----
    if (record) {
      const meta = inMetaBlock ? readMetaLine(line) : null;
      if (meta && !/^current status$/i.test(meta.label)) {
        record.meta.push(meta);
        continue;
      }
      inMetaBlock = false;
      paragraph.push(line);
      continue;
    }

    // ---- the italic blurb under a tier heading ----
    if (tier && !tier.blurb && /^\*[^*].*\*$/.test(line.trim())) {
      tier.blurb = line.trim().replace(/^\*|\*$/g, '');
    }
  }

  closeRecord();

  return { title, tiers, records, pointers, warnings };
}

/**
 * A tier-level DM callout that opens by naming a record — `> **Dhasim Ultor.** …` —
 * belongs to that record. Anything else stays on the tier and gets a warning, because
 * a note nobody can find is a note that will rot.
 */
function attachTierNote(
  tier: TierInfo,
  passage: Passage,
  records: NpcRecord[],
  warnings: ParseWarning[],
  line: number,
): void {
  const named = passage.text.match(/^\*\*(.+?)\.?\*\*/);
  if (named) {
    const id = slugify(named[1]);
    const target = records.find((r) => r.id === id && r.tier === tier.number);
    if (target) {
      target.passages.push(passage);
      return;
    }
  }

  tier.notes.push(passage);
  warnings.push({
    kind: 'unattached-dm-note',
    message:
      `A DM note in Tier ${tier.number} names no record and was kept on the tier. ` +
      `Open it with "**Name.**" to attach it.`,
    line,
  });
}

/** Reads the Tier VI table, returning the index of the first line after it. */
function readTable(
  lines: string[],
  start: number,
  tier: TierInfo,
  records: NpcRecord[],
  pointers: Pointer[],
  warnings: ParseWarning[],
): number {
  let i = start + 1;
  if (i < lines.length && /^\|[\s:|-]+\|$/.test(lines[i].trim())) i++;

  for (; i < lines.length && lines[i].trim().startsWith('|'); i++) {
    const cells = lines[i]
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((c) => c.trim());

    if (cells.length < 4) {
      warnings.push({
        kind: 'unreadable-row',
        message: `A Tier ${tier.number} row has ${cells.length} cells, expected 4.`,
        line: i + 1,
      });
      continue;
    }

    const [nameCell, appeared, role, status] = cells;
    const name = plainText(nameCell).trim();
    if (!name) continue;

    const pointerTo = [role, status]
      .map((c) => c.match(/^See\s+Tier\s+([IVXLC]+)/i)?.[1])
      .find((n): n is string => Boolean(n));
    if (pointerTo) {
      const targetTier = romanToNumber(pointerTo);
      if (targetTier !== null) {
        pointers.push({ name, targetTier });
        continue;
      }
    }

    const searchable = `${appeared}\n${role}\n${status}`;
    const verdict = decideMet(searchable);

    const record: NpcRecord = {
      id: slugify(name),
      name,
      aliases: readAliases(name),
      tier: tier.number,
      meta: [{ label: 'First appeared', value: appeared }],
      role,
      status,
      firstArc: firstArc(searchable),
      latestArc: latestArc(searchable),
      met: verdict.met,
      metInferred: verdict.inferred,
      passages: [],
      line: i + 1,
    };
    records.push(record);

    if (verdict.inferred) {
      warnings.push({
        kind: 'met-inferred',
        message:
          `${name} is treated as not-yet-met because the row only implies it. ` +
          `Say so outright ("not yet met") to settle it.`,
        id: record.id,
        line: i + 1,
      });
    }
  }

  return i;
}
