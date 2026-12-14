/**
 * Turning a record into the things the roster shows: a tier badge, a status light,
 * a line about when someone was last seen.
 *
 * Pure, framework-free, tested. **Nothing here may import Angular.**
 */

import { describeArc } from '../dossier/arcs';
import type { PublishedRecord } from '../dossier/audience';
import { monogram } from './filtering';

export interface TierStyle {
  /** `IV` on its own — what the filter strip shows, where six glyphs scan faster than six words. */
  numeral: string;
  /** `Tier IV` — what the mark on a card says. */
  short: string;
  /** `Long-term ally` — what the sidebar's filter row and a section heading say. */
  name: string;
  /** `Tier IV · Long-term ally` — what the record panel and the filter's tooltip say. */
  full: string;
  /** The CSS custom property holding this tier's colour. */
  colour: string;
}

const TIER_NAMES: Record<number, string> = {
  1: 'Mission-critical',
  2: 'Antagonist',
  3: 'Divine power',
  4: 'Long-term ally',
  5: 'Supporting cast',
  6: 'Transient',
};

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];

export function tierStyle(tier: number): TierStyle {
  const numeral = ROMAN[tier] ?? String(tier);
  const name = TIER_NAMES[tier] ?? 'Unfiled';
  return {
    numeral,
    short: `Tier ${numeral}`,
    name,
    full: `Tier ${numeral} · ${name}`,
    colour: `var(--tier-${tier in TIER_NAMES ? tier : 6})`,
  };
}

/** What colour the dot beside a status should be. */
export type Tone = 'ok' | 'warn' | 'bad' | 'unknown';

/**
 * Death, judged as the subject's own state: the word opens a clause ("Dead.", "**Killed in
 * Arc X**", "Presumed destroyed, …"), so a death the status merely mentions does not count.
 * Anomander's status names "the sword's dead" and Gothos's says "His son is dead"; neither
 * man is dead. Clauses are split on full stops and semicolons, after the markdown is gone.
 */
const BAD = /^(?:(?:now|presumed|believed|probably|likely|reportedly)\s+)?(?:dead|killed|deceased|destroyed|slain|died)\b/i;
const WARN = /\b(chained|bound|prisoner|imprisoned|awaiting|precarious|deteriorating|lost|unclear|withheld|deposed)\b/i;
const UNKNOWN = /\b(unknown|not seen|never found|not yet|unrecorded)\b/i;

/**
 * Read off the status line, because that is the only place the dossier records it.
 * Order matters: "Dead; reconciled" is bad before it is anything else, and an entry
 * that is merely "Unknown" should not light up as though everything were fine.
 */
export function statusTone(status: string | undefined): Tone {
  if (!status) return 'unknown';
  const text = plainText(status);
  const clauses = text.split(/[.;]\s*/).map((c) => c.replace(/^[\s(]+/, ''));
  if (clauses.some((c) => BAD.test(c))) return 'bad';
  if (WARN.test(text)) return 'warn';
  if (UNKNOWN.test(text)) return 'unknown';
  return 'ok';
}

// ---- the dossier's inline markdown ----
// The dossier uses `**bold**`, `*italic*` and `[text](link)` inline, and nothing else. Prose,
// statuses and the card's summary all go through one of these two, so an asterisk is never
// shown raw anywhere.

/** `**bold**` and `*italic*` as `<strong>` and `<em>`, escaped first. Links keep their text. */
export function inlineHtml(markdown: string): string {
  return escapeHtml(markdown.replace(LINK, '$1'))
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

/** The same text with the markup taken out: for titles, labels and the card's one line. */
export function plainText(markdown: string): string {
  return markdown
    .replace(LINK, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

const LINK = /\[([^\]]+)\]\([^)]*\)/g;

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** `Prologue – Arc XII`, or a single arc, or nothing worth printing. */
export function arcRange(record: PublishedRecord): string {
  const { firstArc, latestArc } = record;
  if (firstArc === null) return '';
  if (latestArc === null || latestArc === firstArc) return describeArc(firstArc);
  return `${describeArc(firstArc)} – ${describeArc(latestArc)}`;
}

/** A one-line summary for a card: the first sentence of the body, or the role. */
export function summarise(record: PublishedRecord, visibleBody: readonly { text: string }[]): string {
  const first = visibleBody.find((p) => !p.text.startsWith('**'))?.text ?? visibleBody[0]?.text;
  const source = first ?? record.role ?? record.status ?? '';
  return plainText(source);
}

/**
 * The record a URL opens in the panel: `/npc/:id`, or null for the roster on its own.
 * The route is the state, so a deep link, a reload and back/forward all land on the same view.
 */
export function openRecordId(url: string): string | null {
  const match = url.match(/^\/npc\/([^/?#]+)/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

/** A record with everything its card needs worked out once, not re-derived per binding. */
export interface Card {
  record: PublishedRecord;
  monogram: string;
  tier: TierStyle;
  tone: Tone;
  summary: string;
  /** The status with its emphasis rendered, for `[innerHTML]`. */
  statusHtml: string;
  /** The status as plain text, for a title or a label. */
  statusText: string;
  arcs: string;
  withheld: number;
}

export function cardOf(
  record: PublishedRecord,
  visibleBody: readonly { text: string }[],
  withheld: number,
): Card {
  const status = record.status ?? '';
  return {
    record,
    monogram: monogram(record.name),
    tier: tierStyle(record.tier),
    tone: statusTone(record.status),
    summary: summarise(record, visibleBody),
    statusHtml: inlineHtml(status),
    statusText: plainText(status),
    arcs: arcRange(record),
    withheld,
  };
}
