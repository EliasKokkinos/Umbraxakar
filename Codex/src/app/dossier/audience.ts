/**
 * The audience boundary.
 *
 * The Codex ships twice: once for the players and once for the DM. The player build
 * must not merely *hide* what the players should not see — it must not contain it.
 * A page that hides a secret with CSS is a page the party reads through View Source,
 * and this archive's whole trust architecture rests on suspected never becoming
 * confirmed by accident.
 *
 * So the split happens here, before anything is serialised, and `audience.spec.ts`
 * holds a leak test that reads the published player payload back as a string and
 * asserts that no DM-only text survives anywhere in it. Anything new that reaches
 * the player build gets a line in that test.
 *
 * Two rules, and only two:
 *   1. A `> [!DM]` passage is dropped.
 *   2. A record the party has not met is dropped entirely.
 */

import type { Dossier, NpcRecord, TierInfo } from './dossier';

export type Audience = 'player' | 'dm';

/**
 * A passage as it reaches the application.
 *
 * `dmOnly` is always false in a player build, because a DM passage is not in one. It is
 * kept so the DM build can preview the player view without a second payload.
 */
export interface PublishedPassage {
  text: string;
  dmOnly: boolean;
}

/** A record as it reaches the application. */
export interface PublishedRecord {
  id: string;
  name: string;
  /** Other names this person goes by, so search finds them under any of them. */
  aliases: string[];
  epithet?: string;
  tier: number;
  meta: { label: string; value: string }[];
  role?: string;
  status?: string;
  firstArc: number | null;
  latestArc: number | null;
  met: boolean;
  /** Published path of this record's roster thumbnail, when the archive has one. */
  portrait?: string;
  /** Published path of the full picture, for the dossier page. */
  portraitFull?: string;
  /**
   * Every picture of this person, primary first. Present only where there is more than
   * one, so the page can ask `gallery?.length` rather than compare against the primary.
   */
  gallery?: { thumb: string; full: string; dmOnly?: boolean }[];
  body: PublishedPassage[];
  /** How many passages this audience is not being shown. 0 for the DM. */
  withheld: number;
}

export interface PublishedTier {
  number: number;
  label: string;
  blurb?: string;
  notes: string[];
}

export interface PublishedDossier {
  audience: Audience;
  title: string;
  /** ISO date the data was built, so a stale deployment is visible on the page. */
  builtAt: string;
  tiers: PublishedTier[];
  records: PublishedRecord[];
  counts: {
    total: number;
    /** Records withheld from this audience because the party has not met them. */
    hiddenRecords: number;
    /** Passages withheld from this audience across every record. */
    hiddenPassages: number;
  };
}

function publishRecord(record: NpcRecord, audience: Audience): PublishedRecord {
  const visible =
    audience === 'dm' ? record.passages : record.passages.filter((p) => !p.dmOnly);

  return {
    id: record.id,
    name: record.name,
    aliases: record.aliases,
    ...(record.epithet ? { epithet: record.epithet } : {}),
    tier: record.tier,
    meta: record.meta,
    ...(record.role ? { role: record.role } : {}),
    ...(record.status ? { status: record.status } : {}),
    firstArc: record.firstArc,
    latestArc: record.latestArc,
    met: record.met,
    ...(record.portrait ? { portrait: record.portrait } : {}),
    ...(record.portraitFull ? { portraitFull: record.portraitFull } : {}),
    ...(() => {
      // A DM-only picture is dropped from the player payload. The file is withheld too,
      // by the build — see PORTRAIT_DM_ONLY.
      const gallery =
        audience === 'dm' ? record.gallery : record.gallery?.filter((g) => !g.dmOnly);
      return gallery && gallery.length > 1 ? { gallery } : {};
    })(),
    body: visible.map((p) => ({ text: p.text, dmOnly: p.dmOnly })),
    withheld: record.passages.length - visible.length,
  };
}

function publishTier(tier: TierInfo, audience: Audience): PublishedTier {
  const notes = audience === 'dm' ? tier.notes : tier.notes.filter((n) => !n.dmOnly);
  return {
    number: tier.number,
    label: tier.label,
    ...(tier.blurb ? { blurb: tier.blurb } : {}),
    notes: notes.map((n) => n.text),
  };
}

export function projectFor(
  dossier: Dossier,
  audience: Audience,
  builtAt: Date = new Date(),
): PublishedDossier {
  const kept = audience === 'dm' ? dossier.records : dossier.records.filter((r) => r.met);
  const records = kept.map((r) => publishRecord(r, audience));

  return {
    audience,
    title: dossier.title,
    builtAt: builtAt.toISOString().slice(0, 10),
    tiers: dossier.tiers.map((t) => publishTier(t, audience)),
    records,
    counts: {
      total: records.length,
      hiddenRecords: dossier.records.length - kept.length,
      hiddenPassages: records.reduce((sum, r) => sum + r.withheld, 0),
    },
  };
}

/**
 * Every DM-only string in the dossier, for the leak test to search the player payload for.
 * Exported rather than rebuilt in the spec, so a new source of secrets cannot be added
 * without the test seeing it.
 */
export function dmOnlyText(dossier: Dossier): string[] {
  const out: string[] = [];
  for (const record of dossier.records) {
    for (const passage of record.passages) if (passage.dmOnly) out.push(passage.text);
  }
  for (const tier of dossier.tiers) {
    for (const note of tier.notes) if (note.dmOnly) out.push(note.text);
  }
  return out;
}
