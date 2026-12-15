# Chaos Engine on Olympus: design notes

**Built into the app on 15 Dec 2026** with the Bone accent: the tokens and mixins are in `src/styles.scss` and `src/_theme.scss`, and `Chaos Engine/CLAUDE.md` carries the rules (section 7's wording, as built). The mocks stay as the reference. `live/` holds the screens from before the change, captured from the app with a fresh state.

The Codex and Chaos Maps have already moved onto Olympus (`Codex/docs/redesign-olympus/`, `Chaos Maps/docs/redesign-olympus/`). This pass follows their rules wherever the Engine's needs match theirs, and says so where it departs.

| File | What it shows |
|---|---|
| `dm-field.html` | `/dm`, the field, at 1600 × 900: top bar, the roster in its bands, the map with the on-map tools plate, the castle and its facilities, the inspector. Mockup states: **A portal** (the event inspector with odds and the sent card) and **Choosing the commander** (the picker with each commander's sway). |
| `dm-round-table.html` | The Round table page, with the Scadrial matter from `data/matters.json`: the docket, the matter in the world's voice, the DM's notes, the lapse, and the three courses with what each really does. States: **In hand** and **Settled**. |
| `dm-treasury.html` | The Treasury page at turn 4: the coffers at a glance, the chart (turn-start history, a dashed projection and its range, with the hover tooltip drawn open), next turn line by line, and the books in four columns with two lines that raise a castle number while paid. |
| `tv.html` | The TV. States: **The field** (1920 × 1080, a card held over a portal), **The reveal**, **Round Table** and **Settled** (portrait, 1080 × 1920), **The books** (portrait). |
| `ui-kit.html` | Every token and component in both themes, with the night section that stays the same in both. |
| `kit/kit.css` | The kit itself: Olympus's tokens and blocks, the Engine's accent, domain colours, night tokens and its own components. `kit/fonts/` holds the five woff2 files it embeds. |
| `kit/mock.js`, `kit/mock.css`, `kit/data.js` | Mockup plumbing only (icons, the theme/accent/state switcher, stand-in data). Not part of the kit. |
| `*.png` | Each page and state, dark and light. `accent-moonlight.png` and `accent-brass.png` show the field with the two alternative accents. |

Any page takes flags in its URL, comma-separated: `#light`, `#moonlight`, `#brass`, `#state-<name>` (for example `dm-round-table.html#light,state-settled`). The switcher at the bottom right does the same.

**What is real and what is not.** Names, factions, Power, morale and numbers come from the public seed in `data/`. The Scadrial matter is the shipped deck's text. Mock states (Third Legion at 288 of 300, the Northern Host at morale 1, Trull Sengar injured, the reveal's 14, the Treasury at turn 4) are illustrative. The Treasury's three income lines are the DM's (Tehol's investments, the Island's produce, Tom's Winery sales); **their figures are stand-ins**, as are the furnace, the healers and the chart's history. No portraits are embedded: every card shows its monogram tile, so the mocks are safe in the public repo. Nothing from the archive's `DM/` folder appears.

Inter Variable and JetBrains Mono 500 are embedded from Olympus's `node_modules`; Alegreya 400, 400 italic, 500 and 700 from the Engine's own. All OFL-1.1. Icons are original SVG.

---

## 1. The accent

The DM has turned down Olympus's amber twice. The Codex took Fern green and Chaos Maps took Verdigris teal. The Engine is the third: it needs an accent that collides with neither of them, nor with anything the Engine uses colour to mean.

| Accent | Theme | `--accent` | `--accent-soft` | `--accent-text` | On the page | Text on it |
|---|---|---|---|---|---|---|
| **Bone** (recommended) | dark | `#e7e1d2` | `rgba(231,225,210,.12)` | `#16140f` | 15.0 : 1 | 14.1 : 1 |
| | light | `#2b2620` | `rgba(43,38,32,.08)` | `#ffffff` | 14.4 : 1 | 15.0 : 1 |
| Moonlight | dark | `#8c9eff` | `rgba(140,158,255,.14)` | `#0b0f26` | 7.9 : 1 | 7.6 : 1 |
| | light | `#3d50d4` | `rgba(61,80,212,.09)` | `#ffffff` | 6.1 : 1 | 6.4 : 1 |
| Brass (today's) | dark | `#c9a55a` | `rgba(201,165,90,.13)` | `#1a1408` | 8.4 : 1 | 7.9 : 1 |
| | light | `#8a6a1f` | `rgba(138,106,31,.1)` | `#ffffff` | 4.8 : 1 | 5.0 : 1 |

**Why Bone: the hand is ink.**
- **Every hue is already spoken for.** Amber to red is corruption (the embers); violet is Mother Dark; green is victory and income; red is loss; amber is warning; the map's sea is pale blue; each faction tile carries its own hue. A coloured accent would have to borrow one of them, and the Engine's whole idea, colour only where it means something, would leak.
- **Bone is already the Engine's ink.** Today's `--ce-bone` (`#e7e1d2`) is the text colour of the war table. Making it the accent keeps the night-at-the-war-table character in one token, without a new colour.
- **It never blends into the map.** The atlas is pale blue and white; the DM laptop's accent sits on the chrome around it, and on the map only the selected portal's white halo is drawn.
- **It reads as "what you can press" by shape, not hue.** Primary is the one filled button; the chosen segment gets a 2 px underline; the chosen roster row and course card get an ink ring. This is the Codex's rule ("green is the hand, never the record"), with ink in place of green.

**Against the alternatives.**
- **Moonlight** is Chaos Maps' first recommendation and passes easily, but on the DM field it sits beside the atlas's blue sea and the Bluerose tiles. See `accent-moonlight.png`.
- **Brass** is today's accent and the DM knows it, but it is 1.2 : 1 against ember 1 (`#f5b04a`) and 1.2 : 1 against Olympus's warning amber. On the field a brass button and a corruption-1 portal read as the same thing, and brass *is* the amber the DM turned down. Its light step is only 4.8 : 1. See `accent-brass.png`.

The DM decides. Switching is three tokens in `kit.css`.

---

## 2. Keeping accent, domain colour and state apart

The Codex's rule carries over: **separate shapes** for the hand (accent), the record (domain colour) and the state (status). Colour is never the only carrier.

| Meaning | Token | Dark | Light | Shape it wears |
|---|---|---|---|---|
| The hand (press, chosen) | `--accent` | `#e7e1d2` | `#2b2620` | a filled button, a 2 px underline, a ring |
| Corruption 1–5 | `--ember-1..5` | `#f5b04a` `#f18f3b` `#e86b30` `#d9472a` `#c22a26` | same | a ring arc on a dark disc that fills by 20 % a step; at 5 the legendary double ring. Never text: the numeral on the disc is always ink. |
| Mother Dark | `--ce-dark` = `--k-other` | `#b79cf2` (8.4 : 1) | `#7a4fd6` (5.1 : 1) | the columned temple glyph, its aura, the "Warded" pill |
| Victory, income | `--ce-win` = `--k-done` | `#6fcf97` (10.3 : 1) | **`#137540`** (5.5 : 1) | a dot and a word ("Held"); a + sign on figures |
| Loss | `--ce-loss` = `--danger` | `#f87171` (7.1 : 1) | **`#c41f1f`** (5.6 : 1) | a dot and a word ("Lost · 88 dead") |
| Warning (the only amber) | `--ce-warn` = `--k-active` | `#e0b25c` (10.0 : 1) | **`#8f5c00`** (5.4 : 1) | a dot or the info icon, always with words: morale 1, an unpaid line, due this turn |
| Faction | `--h` per card | oklch L .34 C .06 | oklch L .93 C .035 | a monogram tile; the faction's name is always written beside it |

- **Light steps darkened.** Olympus's light green, red and amber are 4.1, 4.1 and 4.3 : 1 as small text on their own tints, and the Engine writes words in them. The Engine's aliases take one step darker in light (bold above), all ≥ 4.6 : 1 on the tint. Olympus's `--k-*` are untouched.
- **"All is well" is not a green pill** (Chaos Maps' rule). "Table connected" is a neutral pill with a green dot, so it never reads as a battle won.
- **The chaos portal pill is neutral too** (`.status.ember`: grey text, an ember dot with a dark ring). An ember-tinted pill failed contrast in light.
- **Embers stay the same in both themes** and only ever sit on the map or on the dark marker disc (`--marker`), so their contrast is against the disc: ember 1 on black 11.2 : 1, ember 5 3.7 : 1, as non-text marks.
- **Rime** survives only as `--night-rime`, the reveal's cold light on the d20. Nowhere else.

---

## 3. Token mapping from today's `--ce-*`

| Today (`src/styles.scss`) | On Olympus |
|---|---|
| `--ce-slate`, `--ce-iron` (grounds) | `--bg`, `--bg-elev`, `--bg-hover`, `--bg-active` |
| `--ce-bone` (text) | `--text`; and the accent, `--accent` |
| `--ce-ash` (secondary text) | `--text-2`, `--text-3` |
| hairlines | `--border`, `--border-strong`; inputs `--border-control` (3.7 : 1 dark, 3.3 : 1 light, Codex's token) |
| `--ce-brass` (actions, gold) | `--accent` for actions; gold is plain ink with tabular figures, + in `--ce-win` |
| `--ce-chaos-1..5` | `--ember-1..5` (same values) |
| `--ce-galain` (violet) | `--ce-dark` = `--k-other` |
| `--ce-verdigris` (victory) | `--ce-win` = `--k-done` |
| `--ce-oxblood` (loss) | `--ce-loss` = `--danger` |
| `--ce-rime` (cold light, locations) | `--night-rime`, the reveal only; locations are ink |
| radius 4 | `--radius` 8, `--radius-lg` 12 (Olympus) |
| — | night tokens: `--night-stage`, `--night-plate`, `--night-text`, `--night-text-2`, `--night-mark` (Chaos Maps), plus `--marker` |

---

## 4. Typography: Alegreya is the world's voice

Inter operates; Alegreya speaks for the world; JetBrains Mono rolls the dice.

- **Inter** for every control, label, list, figure and card name, on both screens. Resource card names on the TV are Inter 600: they are read as labels at three metres, and Alegreya Sans's narrow forms were the weakest part of today's TV.
- **Alegreya** only where the world speaks: the name and epithet of a record in the inspector ("The Hungering Tear of Quon Tali"), a matter's title and text, each course's title and pitch (italic), and the TV's title cards (Turn 1, the castle's name, the reveal's verdict). This is the same place the Codex and Chaos Maps keep it.
- **JetBrains Mono 500** for dice and DCs (`d20 ≥ 6`, `d20 vs DC 13`) and keyboard keys. Gold and percentages stay in Inter with tabular figures.
- Sentence case everywhere; group labels 12 px, 600, `--text-3` (no all-caps, the Engine's own rule).

---

## 5. The TV

- **Always night.** The TV ignores the DM's theme: put `data-theme="dark"` on the `.tv` element (or any night stage) so it brings its own tokens. The stage is true black (`--night-stage`), cards are `#111114`, and no accent is used there (Chaos Maps' rule): the held card is ringed in ink.
- **Root 20 px in landscape** (as today), **24 px on the portrait screens** that are only text (the Round Table, the books). Today's portrait is 22 px; the mocks showed the extra size fills the screen better without wrapping titles. Card names 1 em, figures up to 4.4 em.
- **The TV is interactive**: cards are dragged onto portals and onto groups. Cards keep a 44 px minimum height on their controls, and the held card's plate on the map shows the public odds (the `oddsIfSent` matrix) in large figures.
- **The reveal** keeps its one orchestrated moment: the d20 in rime light, the numeral on a dark backing so the die's edges never cross it, the verdict in Alegreya 700 at 104 px, and the side list of held and lost on the right.
- **The Round Table on the TV** shows only what `tableView.council` carries: the matter, each course's voice, pitch, price and what the table expects. No effects, DCs, odds, lapses or notes. Once settled, the chosen course is ringed in ink and the others step back.
- **The books on the TV**: the coffers in large figures, the same chart drawn heavier (4 px lines, 8 px markers, 22 px axis text), next turn line by line with what each paid line raises, and the hires the table may propose.

---

## 6. What did not translate

- **Olympus's amber** (`--k-active`) as the accent: turned down, and here it is the warning colour.
- **Olympus's status pills tinted in their kind** for "all is well": neutral pill with a dot instead (as Chaos Maps).
- **Alegreya Sans**: dropped. Inter takes every UI role.
- **Today's 4 px radius**: Olympus's 8 and 12 throughout; map markers stay round.
- **Colour-filled faction banners** on cards: now a quiet tinted monogram tile, with the faction's name written beside it.
- **Rime for locations**: locations are ink. Rime is kept for the reveal alone.

---

## 7. CLAUDE.md changes the re-theme would need

Done: the paragraph below is now in `Chaos Engine/CLAUDE.md`, extended with what building it settled (the DM's light theme, the night map, one filled button a screen). As first proposed:

> **UI tokens** follow Olympus (`docs/redesign-olympus/kit/kit.css`): its grounds, inks, borders, radius and building blocks, plus `--border-control` for inputs. The accent is **Bone** (`#e7e1d2` dark, `#2b2620` light): the hand is ink, and it is never a domain colour. Domain colours mean one thing each: embers `--ember-1..5` for corruption (the same in both themes, never text), `--ce-dark` for Mother Dark, `--ce-win` for victory and income, `--ce-loss` for loss, `--ce-warn` the only amber (morale 1, unpaid, due now), each carried with a word or an icon. "All is well" is a neutral pill with a green dot. Faction tiles are tinted by `FACTION_HUES` with the faction's name beside them. The TV is always night (`data-theme="dark"`, true black, no accent); rime is the reveal's light alone. Type is Inter for the UI, Alegreya only for the world's voice (record names, matters, pitches, the TV's title cards), JetBrains Mono for dice and DCs. No all-caps labels.

The Alegreya-in-SVG rule (lining figures) would then apply only to the TV title cards; markers draw their numerals in Inter.
