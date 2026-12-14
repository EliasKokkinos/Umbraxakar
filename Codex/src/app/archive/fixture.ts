/**
 * Small sources in the real files' exact shapes, for the archive specs to parse.
 *
 * **Every name and sentence here is invented.** The repo is public; the archive is not.
 * What is copied from the real files is the *shape*: the roster's three tables and its
 * Notes bullets, a dossier's `**Label:** value | **Label:** value` header and its sections,
 * a private section headed "(from DM, known only to …)", a paragraph the DM has yet to
 * tell, `loot.md`'s holder headings with an italic row for a thing not carried, its stash
 * groups, its *Pending / Outstanding* list with a DM note, `boons.md`'s four sections, and
 * Aurora XML with nested emphasis, a table, a commented-out element and grants.
 */

export const ROSTER = `# The Iron Company — Player Roster & Divine Titles

> *Last updated: March 2026. A line the roster carries.*

---

## Active Players

| Player | Character | Race / Class | Status |
|---|---|---|---|
| quill (Quentin) | **Tessaly** | Human Lantern Cleric | Active |
| brannoch (Bran) | **Orrin / Varos** | Elf Duskblade | Active |
| Anomander (DM) | **Sable** | Shade Scout | Active |
| pelt (Petra) | **Maud 7 (MD 7)** | Golem Knight | Active |

---

## Past Characters

| Player | Character | Fate |
|---|---|---|
| quill (Quentin) | **Hask** | Killed at the Salt Gate (Arc II) |

---

## Divine Titles

### Player Characters

| Character | Player | Mortal Sword | Shield Anvil | Destriant | High Priest | God |
|---|---|---|---|---|---|---|
| Tessaly | quill | **✓** | — | — | *Pending* | The Lamplighter |
| Orrin / Varos | brannoch | — | **✓** | — | — | The Tide |

---

## Notes

- **Sable** — possibly the hand of the Drowned Saint; unconfirmed
- **Orrin / Varos** — Varos was the public name until Arc IV
`;

export const TESSALY = `# Tessaly Brightwater

**Player:** quill | **Race/Class:** Human Lantern Cleric | **Divine Role:** Mortal Sword of the Lamplighter
**Born:** Tessaly of the Wick

---

## Backstory

Tessaly carried a lamp through the flood and never set it down. **Captain Ilse Marrow** taught her the sword.

---

## Class & Abilities

### Ascendant Status
- Immune to ageing.

### Custom Spell — Wickfire
A spell of her own.

### Feats
- **Lantern Bearer:** +1 Wisdom.

---

## Key Equipment

### Ember Lance
Her spear.

### Lantern of Hours
A lamp the loot ledger never recorded.

---

## Private Intelligence (from DM, known only to Tessaly)

She has seen the Lamplighter weep, which no one else knows.

### Lore: The Wick
*Tessaly knows this. Not to be stated unprompted in-game.*

The Wick is older than the flood.

---

## Current Status

Active, and carrying the lamp.

Open threads: the lamp's oil is running out *(DM ruling, 2 March 2026; to be told to her in-game)*.
`;

export const ORRIN = `# Orrin (Varos)

**Player:** brann | **Race/Class:** Elf Duskblade | **Weapon:** Gloamcloak

---

## Current Status

Orrin walks the tideline.
`;

export const LOOT = `# Iron Company — Loot & Equipment

*Party stash tracker.*

---

## Party-Wide Passives

### Company Lantern
A passive the boons file also carries.

### Salt Ward
A passive the boons file forgot.

---

## Assigned Items (Current Holders)

### Tessaly Brightwater
| Item | Notes |
|------|-------|
| **Ember Lance (+2, Reach)** | Legendary; attunement; her spear |
| **Ring of the Tidewarden** | Very rare, attunement; for Orrin when he wants it |
| **Plate of Hours** | Attuned. Grants the Steady Hand feat |
| *Unfinished Bell* (Wondrous, project) | **Not on the sheet.** The smith never rang it |

### Orrin (Varos)
| Item | Notes |
|------|-------|
| **Gloamcloak** | Very rare; dims light around him |
| **Sealed Letter** | Unopened *(DM note: it names the traitor)* |

---

## Party Stash

### Weapons
| Item | Last Known Status |
|------|-------------------|
| **Ember Lance (+2, Reach)** | A second lance, the same make |
| **Saltglass Knife** | Received from Orrin; nobody carries it |

### Consumables
| Item | Qty | Notes |
|------|-----|-------|
| **Potion of Brine** | 2 | Heals 2d4 |

### Currency
| Source | Amount |
|--------|--------|
| Salt Gate | 40gp |

---

## Retired / Deconstructed Items

| Item | Fate |
|------|------|
| **Rusted Anchor** | Melted down |

---

## Pending / Outstanding Loot

- **Drowned chest** — handed out at the table, never posted. *(DM note: the chest holds the Crown of Kelp, which they have not found.)*

---

## Prologue Loot *(pre-current party)*

| Item | Recipient | Notes |
|------|-----------|-------|
| **Old Compass** | Hask | Points at the sea |
`;

export const BOONS = `# Iron Company — Boons & Permanent Gifts

---

## Party-Wide Boons

### Company Lantern *(Arc II, May 2022)*
*Granted by the Lamplighter.*

- **Lamp Sight:** See in magical darkness.
- **Warm Hands:** Advantage on saves against cold.

---

## Individual Boons

### Tessaly Brightwater (quill)

**Lantern Oath** *(June 2022)*
Tessaly may relight a dead lamp once a day.

**Gift of the Wick** *(July 2022)*
Full text in Aurora.

---

### Orrin / Varos (brannoch)

*(No standalone boon text posted.)*

---

## Divine Title Gifts

### Shield Anvil — Bear the Weight *(1/Long Rest)*
Take another's wound as your own.

---

## Legacy Boons *(Old Party)*

| Character | Boon | Effect |
|-----------|------|--------|
| **Hask** | **Salt Blood** | Resistance to drowning. |
`;

export const ITEMS_XML = `<?xml version="1.0" encoding="utf-8" ?>
<elements>
\t<info>
\t\t<name>Fixture Items</name>
\t\t<update version="1.0.3">
\t\t\t<file name="items.xml" url="https://example.invalid/items.xml"/>
\t\t</update>
\t</info>
\t<element name="Ember Lance" type="Magic Item" source="Fixture" id="ID_FIX_EMBER_LANCE">
\t\t<description>
\t\t\t<p>A lance of <strong>banked <em>ember</em></strong> &amp; ash.</p>
\t\t\t<p class="indent"><ul><li><em>Kindle.</em> +1d6 fire on a hit.</li><li>Lights a lamp at ten paces.</li></ul></p>
\t\t\t<table><tr><td>Roll</td><td>Effect</td></tr><tr><td>1</td><td>Sputter</td></tr></table>
\t\t\t<p><script>alert(1)</script></p>
\t\t</description>
\t\t<setters>
\t\t\t<set name="category">Magic Weapons</set>
\t\t\t<set name="type" addition="spear">Weapon</set>
\t\t\t<set name="rarity">Legendary</set>
\t\t\t<set name="attunement">true</set>
\t\t\t<set name="enhancement">2</set>
\t\t\t<set name="damage" type="piercing">1d8</set>
\t\t</setters>
\t\t<sheet><description>+2 spear; +1d6 fire.</description></sheet>
\t</element>
\t<element name="Ring of the Tidewarden" type="Magic Item" source="Fixture" id="ID_FIX_RING_TIDEWARDEN">
\t\t<description><p>The tide answers.</p></description>
\t\t<setters><set name="type">Ring</set><set name="rarity">Rare</set><set name="attunement">true</set></setters>
\t</element>
\t<element name="Plate of Hours" type="Magic Item" source="Fixture" id="ID_FIX_PLATE_OF_HOURS">
\t\t<description><p>Each hour a bell.</p></description>
\t\t<setters><set name="type" addition="plate">Armor</set><set name="rarity">Legendary</set><set name="attunement">true</set></setters>
\t\t<rules><grant type="Feat" id="ID_FIX_FEAT_STEADY_HAND"/></rules>
\t</element>
\t<element name="Gloam Cloak" type="Magic Item" source="Fixture" id="ID_FIX_GLOAMCLOAK">
\t\t<description><p>Dims the light.</p></description>
\t\t<setters><set name="type">Wondrous Item</set><set name="rarity">Very Rare</set><set name="attunement">true</set></setters>
\t</element>
\t<element name="Crown of Kelp" type="Magic Item" source="Fixture" id="ID_FIX_CROWN_OF_KELP">
\t\t<description><p>Whoever wears the kelp crown commands the drowned host of the reef.</p></description>
\t\t<setters><set name="type">Wondrous Item</set><set name="rarity">Legendary</set><set name="attunement">true</set></setters>
\t\t<rules><grant type="Spell" id="ID_FIX_SPELL_CALL_THE_DROWNED"/></rules>
\t</element>
\t<!-- PENDING IN GAME ROLLS
\t<element name="Saltglass Knife" type="Magic Item" source="Fixture" id="ID_FIX_SALTGLASS">
\t\t<description><p>Not loaded.</p></description>
\t</element>
\t-->
</elements>
`;

export const GIFTS_XML = `<?xml version="1.0" encoding="utf-8" ?>
<elements>
\t<info><name>Fixture Gifts</name><update version="1.0.0"><file name="gifts.xml" url="https://example.invalid/gifts.xml"/></update></info>
\t<element name="Lamp Sight" type="Magic Item" source="Fixture" id="ID_FIX_GIFT_LAMP_SIGHT">
\t\t<description><p>You see through magical darkness to 60 feet.</p></description>
\t\t<setters><set name="category">Supernatural Gifts</set><set name="type">Epic Boon</set></setters>
\t</element>
\t<element name="Gift of the Wick" type="Magic Item" source="Fixture" id="ID_FIX_GIFT_WICK">
\t\t<description><p>Once per day you relight what has gone out.</p></description>
\t\t<setters><set name="category">Supernatural Gifts</set><set name="type">Epic Boon</set></setters>
\t</element>
\t<element name="Ascendant" type="Magic Item" source="Fixture" id="ID_FIX_GIFT_ASCENDANT">
\t\t<description><p>You no longer age.</p></description>
\t\t<setters><set name="category">Supernatural Gifts</set><set name="type">Epic Boon</set></setters>
\t</element>
\t<element name="Shield Anvil" type="Magic Item" source="Fixture" id="ID_FIX_GIFT_SHIELD_ANVIL">
\t\t<description><p>You carry the weight of others.</p></description>
\t\t<setters><set name="category">Supernatural Gifts</set><set name="type">Epic Boon</set></setters>
\t\t<rules><grant type="Archetype Feature" id="ID_FIX_FEATURE_SHARED_PAIN" level="9"/></rules>
\t</element>
\t<element name="Mortal Sword" type="Magic Item" source="Fixture" id="ID_FIX_GIFT_MORTAL_SWORD">
\t\t<description><p>You are your god's blade.</p></description>
\t\t<setters><set name="category">Supernatural Gifts</set><set name="type">Epic Boon</set></setters>
\t</element>
\t<element name="Destriant" type="Magic Item" source="Fixture" id="ID_FIX_GIFT_DESTRIANT">
\t\t<description><p>The destriant's gift is kept for the god's own healer, whom no one at this table serves.</p></description>
\t\t<setters><set name="category">Supernatural Gifts</set><set name="type">Epic Boon</set></setters>
\t</element>
\t<element name="High Priest" type="Magic Item" source="Fixture" id="ID_FIX_GIFT_HIGH_PRIEST">
\t\t<description><p>Two prayers held at once, while the confirmation of the title is still awaited.</p></description>
\t\t<setters><set name="category">Supernatural Gifts</set><set name="type">Epic Boon</set></setters>
\t</element>
\t<element name="Shared Pain" type="Archetype Feature" source="Fixture" id="ID_FIX_FEATURE_SHARED_PAIN">
\t\t<description><p>You may take half of an ally's damage.</p></description>
\t</element>
\t<element name="Steady Hand" type="Feat" source="Fixture" id="ID_FIX_FEAT_STEADY_HAND">
\t\t<description><p>Your hand does not shake.</p></description>
\t</element>
\t<element name="Wickfire" type="Spell" source="Fixture" id="ID_FIX_SPELL_WICKFIRE">
\t\t<description><p>A ribbon of lamp-flame.</p></description>
\t\t<setters><set name="level">3</set><set name="school">Evocation</set><set name="time">1 action</set><set name="range">60 feet</set><set name="duration">Instantaneous</set><set name="hasVerbalComponent">true</set><set name="hasSomaticComponent">true</set><set name="hasMaterialComponent">false</set></setters>
\t</element>
\t<element name="Call the Drowned" type="Spell" source="Fixture" id="ID_FIX_SPELL_CALL_THE_DROWNED">
\t\t<description><p>The drowned rise from the reef and answer the wearer of the crown.</p></description>
\t\t<setters><set name="level">7</set><set name="school">Necromancy</set></setters>
\t</element>
\t<element name="Tideblade" type="Archetype" source="Fixture" id="ID_FIX_ARCHETYPE_TIDEBLADE">
\t\t<description><p>A subclass the party has never seen fought.</p></description>
\t\t<rules><grant type="Archetype Feature" id="ID_FIX_FEATURE_UNDERTOW" level="3"/></rules>
\t</element>
\t<element name="Undertow" type="Archetype Feature" source="Fixture" id="ID_FIX_FEATURE_UNDERTOW">
\t\t<description><p>The undertow drags a foe five feet toward the deep water.</p></description>
\t</element>
</elements>
`;

/** The NPC records the ledger links to, as the NPC dossier publishes them. */
export const NPCS = [
  { id: 'sable-the-grey', name: 'Sable the Grey', aliases: ['Sable the Grey'], portrait: 'portraits/sable-the-grey.jpg' },
  { id: 'captain-ilse-marrow', name: 'Captain Ilse Marrow', aliases: ['Captain Ilse Marrow'] },
  { id: 'hask', name: 'Hask', aliases: ['Hask'] },
  { id: 'the-drowned-saint', name: 'The Drowned Saint', aliases: ['The Drowned Saint'] },
];
