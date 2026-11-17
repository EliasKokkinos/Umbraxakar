/**
 * Turning a record into the things the roster shows: a tier badge, a status light,
 * a line about when someone was last seen.
 *
 * Pure, framework-free, tested. **Nothing here may import Angular.**
 */

import { describeArc } from '../dossier/arcs';
import type { PublishedRecord } from '../dossier/audience';

export interface TierStyle {
  /** `IV` on its own — what the filter strip shows, where six glyphs scan faster than six words. */
  numeral: string;
  /** `Tier IV` — what the mark on a card says. */
  short: string;
  /** `Tier IV · Long-term ally` — what the dossier page and the filter's tooltip say. */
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
    full: `Tier ${numeral} · ${name}`,
    colour: `var(--t${tier in TIER_NAMES ? tier : 6})`,
  };
}

/** What colour the dot beside a status should be. */
export type Tone = 'ok' | 'warn' | 'bad' | 'unknown';

const BAD = /\b(dead|killed|deceased|destroyed|slain)\b/i;
const WARN = /\b(chained|bound|prisoner|imprisoned|awaiting|precarious|deteriorating|lost|unclear|withheld|deposed)\b/i;
const UNKNOWN = /\b(unknown|not seen|never found|not yet|unrecorded)\b/i;

/**
 * Read off the status line, because that is the only place the dossier records it.
 * Order matters: "Dead; reconciled" is bad before it is anything else, and an entry
 * that is merely "Unknown" should not light up as though everything were fine.
 */
export function statusTone(status: string | undefined): Tone {
  if (!status) return 'unknown';
  if (BAD.test(status)) return 'bad';
  if (WARN.test(status)) return 'warn';
  if (UNKNOWN.test(status)) return 'unknown';
  return 'ok';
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
  return source
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
