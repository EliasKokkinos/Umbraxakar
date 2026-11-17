/**
 * A small dossier in the real file's exact shape, for the specs to parse.
 *
 * Every quirk here is taken from `NPC/npc-detailed.md` rather than invented: the meta
 * block, the `**Current status:**` line, a mid-entry `**Possibly X:**` paragraph that
 * must *not* be read as meta, a `> [!DM]` callout inside an entry, the Tier VI table, a slashed
 * heading carrying an alias,
 * a row that only points at a fuller entry, and a tier-level DM note that opens by
 * naming the row it belongs to.
 */
export const FIXTURE = `# Iron Company — NPCs: Detailed Reference
*Compiled from all arc chronicles, player channels, lore, and NPC channel records.*

---

## Tier I — Mission-Critical
*The party's core objectives directly revolve around these figures.*

---

### Johanna the Red Shrike
**First appearance:** Arc III (attached to party by Meanas, January 2022)
**Last present:** Arc XI (attends remotely as Malazan Spymaster)
**Species/Class:** Human; Rogue / Mistborn

Johanna was with the Iron Company longer than almost any NPC.

**Possibly Apsalaris:** Apsalaris is the Goddess of Thievery. Shadowthrone knows; Johanna suspects; the party suspects. It has never been confirmed.

> [!DM]
> She is either possessed by or is the reincarnation of the goddess.

**Current status:** Malazan Spymaster. Attends remotely. True nature unconfirmed.

---

### Silchas Ruin *(The White Crow)*
**First appearance:** Arc I (future timeline — descended with Elysse)
**Species/Class:** Tiste Andii / Eleint; second son of Draconus

Silchas has been a constant presence — rarely at the front line but always present.

**Current status:** Leader of Bluerose. Advisor and ally.

---

## Tier III — Gods, Ascendants & Divine Powers

---

### Tom *(the Beholder)*
**First appearance:** Arc V (encountered in the Kolance Administrative Building)
**Species/Class:** Beholder; also the God of Beholders

Tom is also **positioned at the Warren of Light to delay the Panion Seer** from claiming the throne there.

**Current status:** Castle resident. Delaying the Seer.

---

### The Panion Seer / Thetas *(Lich of Kolanse)*
**First appearance:** Arc V (the dungeon beneath Kolance castle)
**Species/Class:** Human; Lich (Chaos-corrupted); Thetas

He claimed the throne of the Warren of Light in Arc XII.

**Current status:** Ascended. Holds the Warren of Light.

---

## Tier VI — Minor / Transient Characters

| Name | First Appeared | Role | Status |
|------|---------------|------|--------|
| **Lestibournes ("Spook")** | Arc XII (named) | Of Kelsier's old crew on Scadrial | Not yet found; the party reached Sazed first |
| **Tom** | Arc V | See Tier III | See Tier III |
| **Dhasim Ultor** | Arc VIII (Fisher Kel Tath) | First general of the Malazan armies | Historical figure |
| **Thetas** | Arc VIII (vision) | See Tier III | See Tier III |
| **Tharisdoom** | Arc XI (mentioned by Veronica) | God of Madness | Unknown |

> [!DM]
> **Dhasim Ultor.** Further context exists but has never been written down here.

---
`;
