/**
 * Matching a name in the archive to a name in Aurora, or to a character.
 *
 * The two sources were written years apart by different hands, so the same thing is
 * spelled several ways: `Gloam Cape` and `Gloam (Cape)`, `Company Sigil` and
 * `Sigil of the Company`, `Ember Lance (+2, Reach)` and `Ember
 * Lance`, `Shield Anvil — Bear the Weight` and `Shield Anvil`. The rules below accept
 * those and nothing looser; a name that only *resembles* another is left unjoined and the
 * cross-check reports it, because a wrong join publishes the wrong mechanics under an item.
 *
 * Nothing here imports Angular.
 */

const STOP = new Set(['of', 'the', 'a', 'an', 'and']);

/** Lower-case words, apostrophes dropped, punctuation as spaces. */
export function words(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[‘’'`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

export function normal(name: string): string {
  return words(name).join(' ');
}

function contentKey(name: string): string {
  return words(name)
    .filter((w) => !STOP.has(w))
    .sort()
    .join(' ');
}

/** The part before a parenthetical: `Tidewarden (Fullmetal Cloak)` → `Tidewarden`. */
export function baseOf(name: string): string {
  return name.replace(/\s*[(*].*$/, '').trim();
}

/** `Custom Spell — Wickfire` → [`Custom Spell`, `Wickfire`]. */
function segments(name: string): string[] {
  return name.split(/\s+[—–-]\s+|:\s+/).map((s) => s.trim()).filter(Boolean);
}

/**
 * How well an archive name names an Aurora element, 0 for not at all.
 *
 *   4  the same words
 *   3  the same words in another order, ignoring "of" and "the"
 *   2  the archive name starts with the element's whole name, or a dash-separated part of
 *      it is the element's name (`Custom Spell — Wickfire`)
 *   1  the same name before a parenthetical on both sides
 */
export function matchScore(archiveName: string, auroraName: string): number {
  const a = words(archiveName);
  const b = words(auroraName);
  if (!a.length || !b.length) return 0;
  if (a.join(' ') === b.join(' ')) return 4;
  if (contentKey(archiveName) && contentKey(archiveName) === contentKey(auroraName)) return 3;
  if (b.some((w) => !STOP.has(w)) && b.length <= a.length && b.every((w, i) => a[i] === w)) return 2;
  for (const seg of segments(archiveName)) {
    if (seg === archiveName) continue;
    const s = words(seg);
    if (s.join(' ') === b.join(' ')) return 2;
    if (b.length <= s.length && b.every((w, i) => s[i] === w)) return 2;
  }
  const baseA = normal(baseOf(archiveName));
  if (baseA && baseA === normal(baseOf(auroraName))) return 1;
  return 0;
}

export type Match<T> = { kind: 'one'; value: T; score: number } | { kind: 'none' } | { kind: 'ambiguous'; values: T[] };

/**
 * The best candidate for a name. A tie on score goes to the longer name (the more specific
 * one: `Tide Ring (Flood)` over `Tide Ring`); a tie after that is
 * ambiguous, and nothing is joined.
 */
export function bestMatch<T>(name: string, candidates: readonly T[], nameOf: (c: T) => string): Match<T> {
  let best: T[] = [];
  let bestScore = 0;
  let bestLength = 0;
  for (const c of candidates) {
    const score = matchScore(name, nameOf(c));
    if (!score) continue;
    const length = words(nameOf(c)).length;
    if (score > bestScore || (score === bestScore && length > bestLength)) {
      best = [c];
      bestScore = score;
      bestLength = length;
    } else if (score === bestScore && length === bestLength) best.push(c);
  }
  if (!best.length) return { kind: 'none' };
  if (best.length > 1) return { kind: 'ambiguous', values: best };
  return { kind: 'one', value: best[0], score: bestScore };
}

export function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[‘’']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Hands out ids, so two entries that share a name never share a page. */
export class IdPool {
  private readonly taken = new Set<string>();

  /** The first free id among the candidates, or the last with a counter. */
  claim(...candidates: string[]): string {
    const usable = candidates.map(slug).filter(Boolean);
    for (const id of usable) {
      if (!this.taken.has(id)) {
        this.taken.add(id);
        return id;
      }
    }
    const base = usable[usable.length - 1] || 'entry';
    let n = 2;
    while (this.taken.has(`${base}-${n}`)) n++;
    this.taken.add(`${base}-${n}`);
    return `${base}-${n}`;
  }
}
