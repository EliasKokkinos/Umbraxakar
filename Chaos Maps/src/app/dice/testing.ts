/**
 * Spec helpers for the dice engine. Not imported by the app.
 *
 * The stat blocks are invented, in the exact shapes the DM has: the campaign archive's
 * markdown, a 2014 block pasted as plain text, and a 2024 block. The repo is public, so no
 * real campaign monster goes in here.
 */

import { Rng } from './notation';

/** Dice that fall as told, in order. A value that does not fit the die fails the spec. */
export function scripted(values: readonly number[]): Rng & { left: () => number } {
  let at = 0;
  const rng = ((sides: number) => {
    if (at >= values.length) throw new Error(`The script ran out of dice at a d${sides}.`);
    const v = values[at++];
    if (v < 1 || v > sides) throw new Error(`Scripted ${v} does not fit a d${sides}.`);
    return v;
  }) as Rng & { left: () => number };
  rng.left = () => values.length - at;
  return rng;
}

/** Every die rolls its highest face. */
export const maxRng: Rng = (sides) => sides;

let counter = 0;
export function seqId(): string {
  return `id${++counter}`;
}

/** The archive's markdown shape: lore, a header table, ### sections, **Name.** entries. */
export const ARCHIVE_BLOCK = `# Rime Warden, Keeper of the Pale Gate

> *It has stood at the gate since the gate was made.*

---

## Lore

The Rime Warden was set at the gate long ago. It does not remember why.

---

## Stat Block

**Rime Warden, Keeper of the Pale Gate**
*Large Construct (Ice), Lawful Neutral*

---

| |                   |
|---|-------------------|
| **Armor Class** | 19 (rime plate) |
| **Hit Points** | 168 (16d10 + 80) |
| **Speed** | 30 ft.            |

---

| STR | DEX | CON | INT | WIS | CHA |
|:---:|:---:|:---:|:---:|:---:|:---:|
| 22 (+6) | 12 (+1) | 20 (+5) | 8 (−1) | 14 (+2) | 6 (−2) |

---

| |                                                             |
|---|-------------------------------------------------------------|
| **Saving Throws** | STR +11, CON +10                 |
| **Skills** | Athletics +11, Perception +7      |
| **Damage Immunities** | Cold, Poison                                                |
| **Challenge** | 12 (8,400 XP) · **Proficiency Bonus** +4                   |

---

### Traits

**Gate-Bound (3/Day).** If the Warden fails a saving throw, it may choose to succeed instead.

**Chill Field.** Any creature that starts its turn within 10 feet of the Warden takes (2d6) cold damage.

**Innate Spellcasting.** The Warden's spellcasting ability is Wisdom (spell save DC 15).

| Frequency | Spells |
|---|---|
| At will | *frost bolt* (3d8), *mist step* |
| 1/day each | *hail of needles* |

---

### Actions

**Multiattack.** The Warden makes two Rime Maul attacks, or makes one Rime Maul attack and uses Frost Breath.

**Rime Maul.** *Melee Weapon Attack:* +11 to hit, reach 10 ft., one target. *Hit:* 19 (3d8 + 6) bludgeoning damage plus 7 (2d6) cold damage.

> *A creature that touches the maul bare-handed takes 5 (2d4) cold damage.*

**Frost Breath (Recharge 5–6).** The Warden exhales in a 30-foot cone. Each creature in the cone must make a **DC 17 Constitution saving throw**.

- *Failed save:* 45 (10d8) cold damage.
- *Successful save:* Half damage.

---

### Legendary Actions

The Warden can take 2 legendary actions, choosing from the options below.

**Stamp (1 Action).** Each creature within 10 feet must succeed on a **DC 17 Strength saving throw** or be knocked prone.

**Shard Volley (2 Actions).** *Ranged Weapon Attack:* +7 to hit, range 60 ft., one target. *Hit:* 13 (3d8) piercing damage.

---

### Regional Effects

- The air within a mile is always below freezing.

---

## Encounter Notes

**The Gate.** The Warden never moves more than 30 feet from the gate.

---

## Further Reading

| Spell | Level | Notes |
|---|---|---|
| Frost Bolt | 1st | 3d8 cold damage, ranged |
`;

/** A 2014 block, pasted from a PDF as plain text. */
export const PLAIN_2014 = `Bog Raider
Small humanoid (bogfolk), neutral evil
Armor Class 15 (leather armor, shield)
Hit Points 7 (2d6)
Speed 30 ft., swim 30 ft.
STR DEX CON INT WIS CHA
8 (-1) 14 (+2) 10 (+0) 10 (+0) 8 (-1) 8 (-1)
Skills Stealth +6
Senses darkvision 60 ft., passive Perception 9
Languages Common, Bogtongue
Challenge 1/4 (50 XP)
Slippery Escape. The raider can take the Disengage or Hide action as a bonus action on each of its turns.
Actions
Multiattack. The raider makes two attacks with its hook knife.
Hook Knife. Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage.
Sling. Ranged Weapon Attack: +4 to hit, range 30/120 ft., one target. Hit: 4 (1d4 + 2) bludgeoning damage.
`;

/** A 2024 block: initiative printed, a save table, Attack Roll and Saving Throw wording. */
export const PLAIN_2024 = `Cinder Hound
Medium Monstrosity, Unaligned
AC 14 Initiative +4 (14)
HP 33 (6d8 + 6)
Speed 40 ft.
Str 14 +2 +2 Dex 15 +2 +4 Con 13 +1 +1
Int 3 −4 −4 Wis 12 +1 +1 Cha 6 −2 −2
Skills Perception +3
Senses darkvision 60 ft., Passive Perception 13
CR 2 (XP 450; PB +2)
Actions
Bite. Melee Attack Roll: +4, reach 5 ft. Hit: 7 (1d10 + 2) Piercing damage plus 3 (1d6) Fire damage.
Ember Breath (Recharge 6). Dexterity Saving Throw: DC 12, each creature in a 15-foot Cone. Failure: 14 (4d6) Fire damage. Success: Half damage.
`;
