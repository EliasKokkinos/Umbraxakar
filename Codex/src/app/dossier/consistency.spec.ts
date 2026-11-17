import { describe, expect, it } from 'vitest';
import { FIXTURE } from './fixture';
import { parseDossier } from './dossier';
import { crossCheck, describeFindings } from './consistency';

const findings = crossCheck(parseDossier(FIXTURE));
const of = (kind: string) => findings.filter((f) => f.kind === kind);

describe('crossCheck', () => {
  it('catches the Tom and the Panion Seer case', () => {
    // The bug this module exists for. Tom's entry said he was delaying the Seer; the
    // Seer's own entry said he had already claimed the throne. Both were readable on
    // their own and wrong together, and it survived a month that way.
    const stale = of('possible-stale-claim');
    const pair = stale.find((f) => f.ids.includes('tom') && f.ids.includes('the-panion-seer-thetas'));

    expect(pair).toBeDefined();
    expect(pair?.message).toContain('delay the Panion Seer');
    expect(pair?.message).toContain('Holds the Warren of Light');
  });

  it('reports a stale claim for review, never as an error', () => {
    // It cannot know whether two sentences agree. It can only put them side by side.
    for (const f of of('possible-stale-claim')) expect(f.severity).toBe('review');
  });

  it('ignores a sentence that makes no ongoing claim', () => {
    const d = parseDossier(`# T

## Tier I — Mission-Critical

---

### Alpha Person
**First appearance:** Arc I

Alpha Person fought beside Beta Person at Goss.

**Current status:** Active.

---

### Beta Person
**First appearance:** Arc I

**Current status:** Dead.

---
`);
    expect(crossCheck(d).filter((f) => f.kind === 'possible-stale-claim')).toHaveLength(0);
  });

  it('flags two records that slug to one id', () => {
    const d = parseDossier(`# T

## Tier I — Mission-Critical

---

### The Shield
**First appearance:** Arc X

**Current status:** Active.

---

### The Shield!
**First appearance:** Arc X

**Current status:** Active.

---
`);
    const dupes = crossCheck(d).filter((f) => f.kind === 'duplicate-id');
    expect(dupes).toHaveLength(1);
    expect(dupes[0].severity).toBe('error');
  });

  it('flags a Tier VI pointer that leads nowhere', () => {
    const d = parseDossier(`# T

## Tier VI — Minor / Transient Characters

| Name | First Appeared | Role | Status |
|------|---------------|------|--------|
| **Nobody** | Arc I | See Tier IV | See Tier IV |

---
`);
    const dangling = crossCheck(d).filter((f) => f.kind === 'dangling-pointer');
    expect(dangling).toHaveLength(1);
    expect(dangling[0].message).toContain('Nobody');
  });

  it('catches one person recorded twice under two of their names', () => {
    // How the Thetas duplicate was found: he had a Tier VI row of his own while also
    // being the Panion Seer in Tier III, whose entry opens "He is Thetas". The roster
    // would have rendered him as two people.
    const d = parseDossier(`# T

## Tier III — Gods, Ascendants & Divine Powers

---

### The Panion Seer / Thetas *(Lich of Kolanse)*
**First appearance:** Arc V

He claimed the throne of the Warren of Light.

**Current status:** Ascended.

---

## Tier VI — Minor / Transient Characters

| Name | First Appeared | Role | Status |
|------|---------------|------|--------|
| **Thetas** | Arc VIII (vision) | The human among the twelve | Unknown; sanity in question |

---
`);
    const dupes = crossCheck(d).filter((f) => f.kind === 'duplicate-identity');
    expect(dupes).toHaveLength(1);
    expect(dupes[0].severity).toBe('error');
    expect(dupes[0].message).toContain('See Tier 3');
    expect(dupes[0].ids).toContain('thetas');
  });

  it('spots an identity the prose declares but the heading does not', () => {
    // How the Thetas duplicate would have been caught without a person noticing it.
    // The archive bolds the whole clause — `**He is Thetas**` — not just the name.
    const d = parseDossier(`# T

## Tier II — Principal Antagonists

---

### The Panion Seer *(Lich of Kolanse)*
**First appearance:** Arc V

**He is Thetas** — the first human mage of the post-Tyranny era.

**Current status:** Alive.

---

## Tier VI — Minor / Transient Characters

| Name | First Appeared | Role | Status |
|------|---------------|------|--------|
| **Thetas** | Arc VIII (vision) | The human among the twelve | Unknown; sanity in question |

---
`);
    const found = crossCheck(d).filter((f) => f.kind === 'undeclared-alias');
    expect(found).toHaveLength(1);
    expect(found[0].message).toContain('The Panion Seer / Thetas');
    expect(found[0].ids).toEqual(['the-panion-seer', 'thetas']);
  });

  it('is quiet once the duplicate is a pointer instead of a record', () => {
    // The fixture is the fixed shape: the Tier VI Thetas row says "See Tier III".
    expect(of('duplicate-identity')).toHaveLength(0);
  });

  it('is quiet about the fixture it has no complaint with', () => {
    expect(of('duplicate-id')).toHaveLength(0);
    expect(of('dangling-pointer')).toHaveLength(0);
    expect(of('arc-order')).toHaveLength(0);
  });
});

describe('describeFindings', () => {
  it('says so plainly when it found nothing', () => {
    expect(describeFindings([])).toBe('Cross-check: nothing obvious.');
  });

  it('counts errors and reviews separately', () => {
    const report = describeFindings(findings);
    expect(report).toMatch(/Cross-check: \d+ error\(s\), \d+ to review\./);
  });
});
