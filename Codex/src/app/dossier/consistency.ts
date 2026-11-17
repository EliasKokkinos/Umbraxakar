/**
 * Cross-checking the dossier against itself.
 *
 * Reading entries one at a time finds the errors inside an entry. It does not find the
 * ones that live *between* two entries, and those are the ones that survive longest.
 *
 * The case this was written for: the Panion Seer's entry said he was pursuing the throne
 * of the Warren of Light and that Tom was delaying him. When Thetas claimed that throne in
 * Arc XII, the Seer's entry was corrected — and Tom's, one entry away, went on saying he
 * was still delaying a man who had already won. It had been wrong for a month. Nobody
 * reading either entry alone could have seen it.
 *
 * `crossCheck` reports *suspects*, not verdicts. It cannot know whether two sentences
 * agree; it can only notice that one entry makes a claim about someone else's current
 * situation and put that claim next to what the other entry says, so a person can look.
 * Treat a clean run as "nothing obvious", never as "correct".
 */

import { type Dossier, type NpcRecord, plainText } from './dossier';

export type Severity = 'error' | 'review';

export interface Finding {
  kind:
    | 'duplicate-id'
    | 'dangling-pointer'
    | 'arc-order'
    | 'possible-stale-claim'
    | 'unmet-but-detailed'
    | 'duplicate-identity'
    | 'undeclared-alias';
  severity: Severity;
  message: string;
  /** Record ids this finding concerns. */
  ids: string[];
  line: number;
}

/**
 * Wording that makes a sentence a claim about where something currently stands, rather
 * than about what once happened. These are what go stale.
 */
const ONGOING = new RegExp(
  [
    'pending',
    'awaiting',
    'is (?:now )?pursuing',
    'wants to',
    'intends to',
    'plans to',
    'has yet to',
    'not yet',
    'delay(?:ing|s)?',
    'in progress',
    'underway',
    'will deliver',
    'remains?',
    'still',
  ].join('|'),
  'i',
);

/**
 * An entry declaring in prose that it is someone else. The archive bolds the reveal, and
 * it bolds it two ways: `**He is Thetas**` wraps the whole clause, `He is **Thetas**`
 * wraps only the name. The first is what `npc-detailed.md` actually uses.
 */
const IS_REALLY =
  /\*\*(?:He|She|They|It) (?:is|was) ([^*]+?)\*\*|\b(?:He|She|They|It) (?:is|was) \*\*([^*]+?)\*\*/g;

/** A name too short or too common to match on without drowning in false positives. */
const MIN_MATCHABLE_NAME = 5;

function sentences(text: string): string[] {
  return plainText(text)
    .split(/(?<=[.!?])\s+(?=[A-Z"'‘“])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * The forms of a record's name worth searching other entries for.
 *
 * Every alias, not just the heading. Tom's entry says "delay the Panion Seer" while the
 * heading reads "The Panion Seer / Thetas" — searching for the heading alone finds
 * nothing, which is how this check went quiet the moment the two were merged.
 */
function searchNames(record: NpcRecord): string[] {
  const names = new Set<string>();
  for (const alias of record.aliases) {
    for (const form of [alias, alias.replace(/^The\s+/i, '')]) {
      const trimmed = form.trim();
      if (trimmed.length >= MIN_MATCHABLE_NAME) names.add(trimmed);
    }
  }
  return [...names];
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function answersTo(record: NpcRecord, name: string): boolean {
  return record.aliases.some((alias) => alias.toLowerCase() === name.toLowerCase());
}

export function crossCheck(dossier: Dossier): Finding[] {
  const findings: Finding[] = [];
  const { records, pointers } = dossier;

  // ---- ids must be unique, or the site routes two people to one page ----
  const seen = new Map<string, NpcRecord>();
  for (const record of records) {
    const clash = seen.get(record.id);
    if (clash) {
      findings.push({
        kind: 'duplicate-id',
        severity: 'error',
        message: `"${record.name}" and "${clash.name}" both slug to "${record.id}".`,
        ids: [record.id],
        line: record.line,
      });
    } else {
      seen.set(record.id, record);
    }
  }

  // ---- "See Tier IV" must point at something ----
  for (const pointer of pointers) {
    const target = records.find((r) => r.tier === pointer.targetTier && answersTo(r, pointer.name));
    if (!target) {
      findings.push({
        kind: 'dangling-pointer',
        severity: 'error',
        message: `A Tier VI row points "${pointer.name}" at Tier ${pointer.targetTier}, where there is no such entry.`,
        ids: [],
        line: 0,
      });
    }
  }

  for (const record of records) {
    // ---- an entry cannot last appear before it first appeared ----
    if (
      record.firstArc !== null &&
      record.latestArc !== null &&
      record.firstArc > record.latestArc
    ) {
      findings.push({
        kind: 'arc-order',
        severity: 'error',
        message: `${record.name} first appears in arc ${record.firstArc} but last in arc ${record.latestArc}.`,
        ids: [record.id],
        line: record.line,
      });
    }

    // ---- someone the party has not met should not have a biography ----
    if (!record.met && record.passages.length > 2) {
      findings.push({
        kind: 'unmet-but-detailed',
        severity: 'review',
        message:
          `${record.name} is marked not-yet-met but carries ${record.passages.length} passages, ` +
          `all of which the player build will drop. Check the met-ness is right.`,
        ids: [record.id],
        line: record.line,
      });
    }
  }

  findings.push(...duplicateIdentities(records));
  findings.push(...undeclaredAliases(records));
  findings.push(...staleClaims(records));
  return findings;
}

/**
 * One person recorded twice, under two of the names they answer to.
 *
 * Thetas had a Tier VI row of his own while also being the Panion Seer in Tier III,
 * whose entry opens "He is Thetas". The roster would have rendered him as two people.
 * A record whose name is an alias of another record is almost always this.
 */
function duplicateIdentities(records: NpcRecord[]): Finding[] {
  const findings: Finding[] = [];

  for (const record of records) {
    for (const other of records) {
      if (other.id === record.id) continue;
      // Report it once, from the lesser entry towards the fuller one.
      if (record.passages.length > other.passages.length) continue;
      if (record.passages.length === other.passages.length && record.id > other.id) continue;
      if (!answersTo(other, record.name)) continue;

      findings.push({
        kind: 'duplicate-identity',
        severity: 'error',
        message:
          `"${record.name}" has a record of its own in Tier ${record.tier}, but is also a name ` +
          `"${other.name}" answers to in Tier ${other.tier}. One person, two entries. ` +
          `Make the lesser one a "See Tier ${other.tier}" pointer.`,
        ids: [record.id, other.id],
        line: record.line,
      });
    }
  }

  return findings;
}

/**
 * An entry that says in prose it is someone else, without declaring it in the heading.
 *
 * `duplicateIdentities` can only see a layered identity the archive has already written
 * down. The Panion Seer's entry opened "**He is Thetas**" for arcs before the heading
 * said so, and until it did, nothing connected the two records. This reads the sentence
 * instead: an entry whose body says it *is* another record, where its own heading does
 * not carry that name, is an identity waiting to be merged.
 */
function undeclaredAliases(records: NpcRecord[]): Finding[] {
  const findings: Finding[] = [];

  for (const record of records) {
    const body = record.passages.map((p) => p.text).join('\n\n');

    for (const match of body.matchAll(IS_REALLY)) {
      const claimed = (match[1] ?? match[2] ?? '').trim();
      if (!claimed || answersTo(record, claimed)) continue;

      const other = records.find((r) => r.id !== record.id && answersTo(r, claimed));
      if (!other) continue;

      findings.push({
        kind: 'undeclared-alias',
        severity: 'review',
        message:
          `${record.name}'s entry says "${match[0]}", and "${claimed}" is a separate record in ` +
          `Tier ${other.tier}. If they are one person, put the name in the heading ` +
          `("${record.name} / ${claimed}") and make the other row a pointer.`,
        ids: [record.id, other.id],
        line: record.line,
      });
    }
  }

  return findings;
}

/**
 * Sentences in one entry that make an ongoing claim about another named record.
 * Each is reported with the other record's current status so the two can be read together.
 */
function staleClaims(records: NpcRecord[]): Finding[] {
  const findings: Finding[] = [];

  const targets = records
    .map((record) => ({ record, names: searchNames(record) }))
    .filter((t) => t.names.length > 0);

  for (const source of records) {
    const body = [...source.passages.map((p) => p.text), source.role ?? ''].join('\n\n');
    if (!body.trim()) continue;

    for (const sentence of sentences(body)) {
      if (!ONGOING.test(sentence)) continue;

      for (const { record: other, names } of targets) {
        if (other.id === source.id) continue;
        const hit = names.find((n) => new RegExp(`\\b${escapeRegExp(n)}\\b`).test(sentence));
        if (!hit) continue;

        findings.push({
          kind: 'possible-stale-claim',
          severity: 'review',
          message:
            `${source.name} says: "${sentence}" — but ${other.name}'s own entry says: ` +
            `"${other.status ?? 'no current status recorded'}".`,
          ids: [source.id, other.id],
          line: source.line,
        });
      }
    }
  }

  return findings;
}

/** A short report for the build log. */
export function describeFindings(findings: Finding[]): string {
  if (!findings.length) return 'Cross-check: nothing obvious.';

  const errors = findings.filter((f) => f.severity === 'error');
  const review = findings.filter((f) => f.severity === 'review');

  const lines = [`Cross-check: ${errors.length} error(s), ${review.length} to review.`];
  for (const f of [...errors, ...review]) {
    lines.push(`  [${f.severity}] ${f.kind}${f.line ? ` (line ${f.line})` : ''}: ${f.message}`);
  }
  return lines.join('\n');
}
