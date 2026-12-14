import { describe, expect, it } from 'vitest';
import type { PublishedRecord } from '../dossier/audience';
import { cardOf, inlineHtml, openRecordId, plainText, statusTone } from './presentation';

// Statuses as the player build publishes them (npc-detailed.md, November 2026).
const ANOMANDER =
  "Soul in Kurald Galain, freed from Dragnipur with all the sword's dead *(DM ruling; no session record)*; body in ice at Frostfort. Gothos awaiting his consent.";
const GOTHOS =
  "Emerged. Holding Anomander's body in ice. Awaiting Anomander's consent. His son is dead, and Liara has claimed the warren he never would.";
const MATRIARCH = 'Dead. Uruk now serves the Iron Company by her dying command.';
const INQUISITORS =
  "Active. They detect metal and sense one another as though sharing a mind. Drawing an Inquisitor's **main spike** kills it, and the Lord Ruler can do so at a distance — he killed three of his own that way in the vault.";
const NOVA = "**Killed in Arc X** by the K'Chain Matriarch; buried in Napan with full military honours; promoted to General in death";

function record(over: Partial<PublishedRecord> & { id: string; name: string }): PublishedRecord {
  return {
    aliases: [over.name],
    tier: 5,
    meta: [],
    firstArc: 1,
    latestArc: 1,
    met: true,
    body: [],
    withheld: 0,
    ...over,
  };
}

describe('statusTone', () => {
  it('judges the subject, not a death mentioned in passing', () => {
    // "the sword's dead" are other people; Anomander is waiting on Gothos.
    expect(statusTone(ANOMANDER)).toBe('warn');
    // Gothos's son is dead; Gothos is not.
    expect(statusTone(GOTHOS)).toBe('warn');
    // What kills an Inquisitor is not the Inquisitors' state.
    expect(statusTone(INQUISITORS)).toBe('ok');
  });

  it('still marks the dead as dead', () => {
    expect(statusTone(MATRIARCH)).toBe('bad');
    expect(statusTone(NOVA)).toBe('bad');
    expect(statusTone('Dead; reconciled with Orack')).toBe('bad');
    expect(statusTone('Deceased')).toBe('bad');
    expect(statusTone('Killed Arc II; soul within Dragnipur')).toBe('bad');
    expect(statusTone('**Killed in combat** within the Matriarch\'s fortress')).toBe('bad');
    expect(statusTone('Presumed destroyed, consumed by Chaos before it ever woke.')).toBe('bad');
  });

  it('reads a later clause about the subject as well as the first', () => {
    expect(statusTone('Emerged from the vault. Slain at the gate in Arc XII.')).toBe('bad');
  });

  it('keeps the warning and unknown readings', () => {
    expect(statusTone('In the Nine Hells with the Avowed. Status precarious.')).toBe('warn');
    expect(statusTone('Unknown; has not interacted with the party since Arc VIII.')).toBe('unknown');
    expect(statusTone('')).toBe('unknown');
    expect(statusTone(undefined)).toBe('unknown');
    expect(statusTone('With the Iron Company.')).toBe('ok');
  });
});

describe('status markdown', () => {
  it('renders emphasis instead of showing the asterisks', () => {
    const html = inlineHtml(ANOMANDER);
    expect(html).toContain('<em>(DM ruling; no session record)</em>');
    expect(html).not.toContain('*');
    expect(inlineHtml(NOVA)).toContain("<strong>Killed in Arc X</strong> by the K'Chain Matriarch");
  });

  it('escapes before it marks up', () => {
    expect(inlineHtml('<b>*x*</b> & "y"')).toBe('&lt;b&gt;<em>x</em>&lt;/b&gt; &amp; &quot;y&quot;');
  });

  it('strips the markup where only text will do', () => {
    expect(plainText(ANOMANDER)).not.toContain('*');
    expect(plainText(ANOMANDER)).toContain('dead (DM ruling; no session record); body');
    expect(plainText('[Kettle](#kettle) **was** *here*')).toBe('Kettle was here');
  });

  it('gives a card its status as markup, never as raw asterisks', () => {
    const card = cardOf(record({ id: 'anomander-rake', name: 'Anomander Rake', tier: 3, status: ANOMANDER }), [], 0);
    expect(card.statusHtml).toContain('<em>(DM ruling; no session record)</em>');
    expect(card.statusHtml).not.toContain('*');
    expect(card.statusText).not.toContain('*');
    expect(card.tone).toBe('warn');
  });
});

describe('openRecordId', () => {
  it('reads the record out of a panel route', () => {
    expect(openRecordId('/npc/anomander-rake')).toBe('anomander-rake');
    expect(openRecordId('/npc/k-chain-che-malle-matriarch?x=1#y')).toBe('k-chain-che-malle-matriarch');
    expect(openRecordId('/npc/d%20vampire')).toBe('d vampire');
  });

  it('is null for the roster and the Forge', () => {
    expect(openRecordId('/')).toBeNull();
    expect(openRecordId('/forge')).toBeNull();
    expect(openRecordId('/npc/')).toBeNull();
  });
});
