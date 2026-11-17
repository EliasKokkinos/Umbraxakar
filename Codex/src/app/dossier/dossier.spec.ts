import { describe, expect, it } from 'vitest';
import { FIXTURE } from './fixture';
import { parseDossier, plainText, readAliases, slugify } from './dossier';

const dossier = parseDossier(FIXTURE);
const byId = (id: string) => dossier.records.find((r) => r.id === id);

describe('parseDossier', () => {
  it('reads the file title and every tier', () => {
    expect(dossier.title).toBe('Iron Company — NPCs: Detailed Reference');
    expect(dossier.tiers.map((t) => t.number)).toEqual([1, 3, 6]);
    expect(dossier.tiers[0].label).toBe('Mission-Critical');
    expect(dossier.tiers[0].blurb).toContain('core objectives');
  });

  it('splits a heading into name and epithet', () => {
    expect(byId('silchas-ruin')?.name).toBe('Silchas Ruin');
    expect(byId('silchas-ruin')?.epithet).toBe('The White Crow');
  });

  it('leaves a heading with no epithet alone', () => {
    expect(byId('johanna-the-red-shrike')?.name).toBe('Johanna the Red Shrike');
    expect(byId('johanna-the-red-shrike')?.epithet).toBeUndefined();
  });

  it('reads the meta block under a heading', () => {
    const meta = byId('silchas-ruin')?.meta ?? [];
    expect(meta.map((m) => m.label)).toEqual(['First appearance', 'Species/Class']);
    expect(meta[0].value).toContain('Arc I');
  });

  it('does not mistake a mid-entry bold label for meta', () => {
    // `**Possibly Apsalaris:** …` is prose. Reading it as meta would strip it from the
    // body and file a goddess under a field name.
    const johanna = byId('johanna-the-red-shrike');
    expect(johanna?.meta.map((m) => m.label)).not.toContain('Possibly Apsalaris');
    expect(johanna?.passages.some((p) => p.text.startsWith('**Possibly Apsalaris:**'))).toBe(true);
  });

  it('lifts Current status out of the body', () => {
    const johanna = byId('johanna-the-red-shrike');
    expect(johanna?.status).toBe('Malazan Spymaster. Attends remotely. True nature unconfirmed.');
    expect(johanna?.passages.some((p) => p.text.includes('Current status'))).toBe(false);
  });

  it('marks a [!DM] callout and keeps it in place', () => {
    const passages = byId('johanna-the-red-shrike')?.passages ?? [];
    const secret = passages.find((p) => p.dmOnly);
    expect(secret?.text).toBe('She is either possessed by or is the reincarnation of the goddess.');
    expect(passages.filter((p) => p.dmOnly)).toHaveLength(1);
  });

  it('brackets an entry with the arcs it names', () => {
    const johanna = byId('johanna-the-red-shrike');
    expect(johanna?.firstArc).toBe(3);
    expect(johanna?.latestArc).toBe(11);
  });

  it('takes the latest arc from the body, not only the header', () => {
    // The Panion Seer's header stops at Arc V; his entry runs to Arc XII. Reading only
    // the header makes a dossier say someone was last seen seven arcs before they were.
    const seer = byId('the-panion-seer-thetas');
    expect(seer?.firstArc).toBe(5);
    expect(seer?.latestArc).toBe(12);
  });

  it('reads the Tier VI table into ordinary records', () => {
    const spook = byId('lestibournes-spook');
    expect(spook?.tier).toBe(6);
    expect(spook?.role).toContain("Kelsier's old crew");
    expect(spook?.firstArc).toBe(12);
  });

  it('treats a "See Tier III" row as a pointer, not a second record', () => {
    expect(dossier.pointers).toEqual([
      { name: 'Tom', targetTier: 3 },
      { name: 'Thetas', targetTier: 3 },
    ]);
    expect(dossier.records.filter((r) => r.id === 'tom')).toHaveLength(1);
    expect(byId('tom')?.tier).toBe(3);
  });

  it('attaches a tier-level DM note to the record it names', () => {
    const dhasim = byId('dhasim-ultor');
    expect(dhasim?.passages.filter((p) => p.dmOnly)).toHaveLength(1);
    expect(dhasim?.passages[0].text).toContain('Further context exists');
    expect(dossier.tiers.find((t) => t.number === 6)?.notes).toHaveLength(0);
  });
});

describe('met-ness', () => {
  it('believes an entry that says outright the party has not met someone', () => {
    const spook = byId('lestibournes-spook');
    expect(spook?.met).toBe(false);
    expect(spook?.metInferred).toBe(false);
  });

  it('infers it from weaker wording, and says so', () => {
    const tharisdoom = byId('tharisdoom');
    expect(tharisdoom?.met).toBe(false);
    expect(tharisdoom?.metInferred).toBe(true);
    expect(dossier.warnings.some((w) => w.kind === 'met-inferred' && w.id === 'tharisdoom')).toBe(
      true,
    );
  });

  it('treats everyone else as met, since that is what the dossier is', () => {
    expect(byId('silchas-ruin')?.met).toBe(true);
    expect(byId('dhasim-ultor')?.met).toBe(true);
  });

  it('does not read "not directly involved since Arc II" as never met', () => {
    // Caught by running against the real archive. Hull Beddict and Seren Pedac briefed
    // the party in Arc II and have been quiet since; Fear Sengar was only ever named as
    // a contact. One word apart, opposite meanings, and getting it wrong hides a real
    // NPC from the players.
    const d = parseDossier(`# T

## Tier V — Significant Supporting Cast

---

### Hull Beddict & Seren Pedac
**First appearance:** Arc II (found at the fisherman's village)

**Current status:** Part of the Empire's apparatus; not directly involved since Arc II.

---

## Tier VI — Minor / Transient Characters

| Name | First Appeared | Role | Status |
|------|---------------|------|--------|
| **Fear Sengar** | Referenced Arc II | Edur noble; recommended as a contact | Not directly engaged |

---
`);
    const hull = d.records.find((r) => r.id === 'hull-beddict-seren-pedac');
    const fear = d.records.find((r) => r.id === 'fear-sengar');
    expect(hull?.met).toBe(true);
    expect(fear?.met).toBe(false);
    expect(fear?.metInferred).toBe(false);
  });
});

describe('readAliases', () => {
  it('reads a slashed heading, the way Tyr / Thyr is written', () => {
    expect(readAliases('Tyr / Thyr', 'God of Justice')).toEqual(['Tyr / Thyr', 'Tyr', 'Thyr']);
  });

  it('reads an "also" epithet, the way Anuna is written', () => {
    expect(readAliases('Anuna', 'also Ekatairina / Evelyn / Cassandra')).toEqual([
      'Anuna',
      'Ekatairina',
      'Evelyn',
      'Cassandra',
    ]);
  });

  it('reads a worn identity, the way Mael is written', () => {
    expect(readAliases('Mael', 'posing as Bug the Architect')).toEqual([
      'Mael',
      'Bug the Architect',
    ]);
  });

  it('leaves an ordinary heading with just its own name', () => {
    expect(readAliases('Silchas Ruin', 'The White Crow')).toEqual(['Silchas Ruin']);
  });
});

describe('layered identities', () => {
  it('resolves a Tier VI pointer that uses an alias rather than the heading name', () => {
    // The Tier VI row says "Thetas"; the Tier III heading says "The Panion Seer / Thetas".
    // Without aliases the pointer dangles and the roster shows him twice.
    expect(dossier.pointers).toContainEqual({ name: 'Thetas', targetTier: 3 });
    expect(dossier.records.filter((r) => r.name.includes('Thetas'))).toHaveLength(1);

    const seer = byId('the-panion-seer-thetas');
    expect(seer?.aliases).toContain('Thetas');
    expect(seer?.aliases).toContain('The Panion Seer');
  });
});

describe('slugify', () => {
  it('survives the punctuation the roster actually contains', () => {
    expect(slugify('Lestibournes ("Spook")')).toBe('lestibournes-spook');
    expect(slugify("Kazz D'avore")).toBe('kazz-davore');
    expect(slugify('The K’Chain Che’Malle Matriarch')).toBe(
      'the-kchain-chemalle-matriarch',
    );
  });
});

describe('plainText', () => {
  it('strips the markdown a table cell may carry', () => {
    expect(plainText('**Lestibournes ("Spook")**')).toBe('Lestibournes ("Spook")');
    expect(plainText('*Unverified* player [intelligence](x)')).toBe(
      'Unverified player intelligence',
    );
  });
});
