# The Codex on Olympus: design notes

> **Built, 14 December 2026.** The DM chose Fern. The app in `src/` follows these mockups with the decisions below (Tier IV teal, status dot and words, the record docked over the roster at `/npc/:id`, the Forge's top band in ink). Jade, Moss and the mockup controls were dropped. Screenshots of the built app, in the player preview, are in `built/`. Where the build differs from the drawings: the picture strip in the record selects the picture shown in the panel and the zoom badge opens it full size; a narrow screen (under 900 px) folds the sidebar into the top bar and loses the tier rows; the Forge's warning style could not be shown from the interface, since the order form never produces a warning.

*Johanna, 14 December 2026.* Mockups only: nothing in `src/` has changed. `docs/forge-redesign/` is untouched, and so is the Forge's draft A, which these mockups restyle rather than replace.

| File | What it shows |
|---|---|
| `roster-dark.html`, `roster-light.html` | The roster. The tier rows in the sidebar, the Standing pills, the search, the sort, Clear, the audience switch and the theme toggle all work. Clicking a card opens its record in the docked panel. The **Mockup** group in the top bar switches the accent (Fern, Jade, Moss) and the state (loaded, loading, error, no match). Add `#jade` or `#moss` to the URL to open on another accent, or a record id (`#silchas-ruin`) to open that record. |
| `record.html` | The record, as a panel docked beside the roster, open on Anomander Rake. Click the portrait for the lightbox. Set **Record: DM-build states** in the Mockup group to see the three things the player edition never shows: a DM-only passage (placeholder text), the withheld note, the "Named only" flag and a gallery strip. |
| `forge.html` | The Forge, on the full commission from the November audit (rework the Leech to Magic +3, study a legendary source, three effects, Darwin assisting). The Mockup group switches between that, the default order, a warning, a refused catalogue and loading. `#light`, `#default`, `#jade` and so on work in the URL, comma-separated. |
| `*.png` | Each page at 1440 × 900. The roster also at 1366 × 768 in both themes. `record-dm-states.png` shows the DM-build states. `forge-light.png` is the light theme. `accent-jade.png` and `accent-moss.png` are the Forge on the two alternatives, for comparison with `forge.png` (Fern). |
| `live/` | Today's screens from the dev server, for comparison. The roster and record were taken with the DM build's player preview on, so they show only what the party sees. |

Inter Variable and JetBrains Mono 500 are embedded from Olympus's `node_modules`, and Alegreya 400, 400 italic and 700 from the Codex's. The data is the player edition (`npcs.player.json`, built 21 November 2026): 32 of the 87 records, of which two (Anomander Rake and Silchas Ruin) carry their full dossier. **The portraits are stand-ins.** The real art is gitignored (`public/portraits/`) and the repository is public, so it is not embedded.

---

## 1. The accent: green

The DM asked for green in place of Olympus's amber. Three candidates, each with the same three tokens Olympus uses.

| Accent | Theme | `--accent` | `--accent-soft` | `--accent-text` | On the page | On `--bg-elev` | Its text on it | It on its own tint |
|---|---|---|---|---|---|---|---|---|
| **Fern** (recommended) | dark | `#7fd36a` | `rgba(127,211,106,.13)` | `#0b2006` | **10.6 : 1** | 10.1 : 1 | **9.3 : 1** | 8.5 : 1 |
| | light | `#2c6a1c` | `rgba(44,106,28,.09)` | `#ffffff` | **6.3 : 1** | 6.6 : 1 | **6.6 : 1** | 5.5 : 1 |
| Jade | dark | `#4fc98a` | `rgba(79,201,138,.13)` | `#04200f` | 9.4 : 1 | 8.9 : 1 | 8.3 : 1 | 7.6 : 1 |
| | light | `#0f6b3f` | `rgba(15,107,63,.09)` | `#ffffff` | 6.3 : 1 | 6.6 : 1 | 6.6 : 1 | 5.5 : 1 |
| Moss | dark | `#b2d35a` | `rgba(178,211,90,.13)` | `#1c2205` | 11.5 : 1 | 10.9 : 1 | 9.7 : 1 | 9.1 : 1 |
| | light | `#4f6610` | `rgba(79,102,16,.09)` | `#ffffff` | 6.2 : 1 | 6.5 : 1 | 6.5 : 1 | 5.5 : 1 |

The page is Olympus's `--bg` (`#0c0c0e` dark, `#fafaf9` light). All six values clear the 6 : 1 rule against the page and against their own text. "It on its own tint" is the text of a selected Forge segment: it passes AA for text (4.5 : 1) in both themes but sits under 6 : 1 in daylight for every candidate, because a 9 % tint on near-white cannot be darkened without losing the tint. If the DM wants 6 : 1 there too, the selected segment's text can be `--text` with the green kept for the tint and the 2 px underline.

**Why Fern.** Hue is the measure that matters side by side (WCAG says nothing about it):

| | Hue | From Chaos Maps' verdigris (176°) | From Olympus's "Done" green (145–149°) | From the amber "warn" (39°) |
|---|---|---|---|---|
| Fern | 108° | **68°** | 37° | 69° |
| Jade | 149–151° | 27° | **2–4°: the same colour** | 110° |
| Moss | 76° | 100° | 69° | 37° |

- **Fern reads as plain green, a leaf.** It is far from Chaos Maps' teal, so the two apps on two screens do not look like one app in two windows. It is also clear of Olympus's own "Done" mint.
- **Jade is Olympus's "Done" green.** It would make every primary button in the Codex the colour of a finished item in the DM's media tracker. It is in the mockup to show why it is rejected.
- **Moss is olive-chartreuse.** It is the most legible in the dark, but under warm light it drifts towards the amber that means trouble in the Codex (`--st-warn`, the Forge's partial bands), and on the Forge's receipts the two sit a few millimetres apart. Compare `accent-moss.png`.

---

## 2. Keeping status, tier and accent apart

Chaos Maps solved its clash by making "all is well" a neutral pill with a dot. The Codex goes one step further, because it has three colour systems on one card (tier, status, accent) where Chaos Maps had one:

> **Green is the hand, never the record.** In the Codex green means only "you can press this" or "you chose this". No tier, no status and no Forge result is green.

Each system also has its own shape, so none of them depends on hue alone:

| System | Shape | Never |
|---|---|---|
| **Accent** (what you can press or have chosen) | A fill (the Copy button, the brand mark), a ring (focus, the card whose record is open), a tint with an underline (a chosen Forge segment), a tick (a chosen tier row) | A dot, a ruled caption |
| **Tier** (classification) | The ruled caption: a 2 px colour rule with the tier written under it | A fill, a box, a radius, or a place inside any control |
| **Status** (what the dossier says) | A 7 px dot before the dossier's own words, in `--text-2` | A pill, a fill, coloured text |

Three changes make this hold:

1. **Tier IV moves off green.** Long-term allies were verdigris (`#74b893`), the same green as the "ok" status. They become teal (`--c-teal`), 68° from Fern.
2. **"Nothing to flag" is not green.** The "ok" status dot becomes a quiet solid dot in `--text-2`. Only trouble is coloured. "Unknown" becomes a hollow ring, so it still differs from "ok" without a colour.
3. **The Forge's best result is ink, not green.** The top band (the piece is made, every effect takes) is drawn in `--text`, the same plain ink as Tier I: the strongest thing on the page. The favoured line ("Favoured by the Castle Forge: saves 2") loses its green and gains a tick in ink.

Two smaller rules follow from it:
- **Filters stay neutral.** A chosen Standing pill inverts to ink, which is Olympus's own idiom. The tier filter rows in the sidebar carry no tier colour at all: the numeral is plain, a chosen row turns `--bg-active` and shows a green tick. Today the tier strip fills a pressed cell with the tier's colour, which is the one place the current design already broke its own "tier colour is never on anything clickable" rule.
- **The accent stays rare.** On the roster it appears only on the brand mark, the focus ring and the selected card. On the Forge it appears on the Copy button, the chosen segments and chips, the checkbox, and the "Show what is still open" link.

### The tiers

| Tier | Alias | Olympus kind | Dark | Light | Caption contrast on `--bg-elev` (dark / light) |
|---|---|---|---|---|---|
| I Mission-critical | `--tier-1` | `--text` | `#ececef` | `#18181b` | 15.7 / 17.7 |
| II Antagonist | `--tier-2` | `--k-dropped` | `#f2849e` | `#c2385a` | 7.6 / 5.2 |
| III Divine power | `--tier-3` | `--k-other` | `#b79cf2` | `#7a4fd6` | 8.0 / 5.4 |
| IV Long-term ally | `--tier-4` | `--c-teal` | `#5cc8c0` | `#0e7a74` (darkened from `#0f8a83`) | 9.3 / 5.2 |
| V Supporting cast | `--tier-5` | `--k-want` | `#7aa2f7` | `#2f5fd0` | 7.4 / 5.7 |
| VI Transient | `--tier-6` | `--k-ignored` | `#8b8b94` | `#6b6b74` | 5.5 / 5.3 |

### The statuses (`statusTone` in `roster/presentation.ts`, unchanged)

| Tone | Alias | Dark | Light | Mark |
|---|---|---|---|---|
| bad (dead, slain, destroyed) | `--st-bad` = `--danger` | `#f87171` | `#dc2626` | solid dot |
| warn (chained, precarious, lost…) | `--st-warn` = `--k-active` | `#e0b25c` | `#a46a00` | solid dot |
| ok | `--st-ok` = `--text-2` | `#a1a1aa` | `#52525b` | solid dot |
| unknown | `--st-unknown` = `--text-3` | `#6b6b74` | `#8a8a92` | hollow ring |

Tier II rose and the "bad" red are close, as oxblood was used for both today. They never share a shape: one is a rule above a word, the other a dot before a sentence.

### The Forge's bands

| Band | Alias | Dark | Light | Face contrast on `--bg-elev` (dark / light) |
|---|---|---|---|---|
| Top (made, every effect takes) | `--band-top` = `--text` | `#ececef` | `#18181b` | 15.7 / 17.7 |
| Partial (two of three take) | `--band-part` = `--k-active` | `#e0b25c` | `#a46a00` | 9.4 / 4.5 |
| Partial, lower | `--band-part-low` | `#846a3d` (55 % amber) | `#b8862a` (fixed) | 3.6 / 3.2 |
| The bare magic holds | `--band-hold` | `#67676e` (70 % grey) | `#878790` (fixed) | 3.3 / 3.6 |
| The floor (it fails) | `--band-fail` = `--danger` | `#f87171` | `#dc2626` | 6.7 / 4.8 |

The two partial ambers differ from each other by less than 3 : 1. The band list beside the die names every band with its swatch, DC and chance, and the die is `aria-hidden`, so the colour is never the only carrier.

---

## 3. Token mapping

**Taken from Olympus as they are:** `--bg`, `--bg-elev`, `--bg-hover`, `--bg-active`, `--border`, `--border-strong`, `--text`, `--text-2`, `--text-3`, `--shadow`, `--scrim`, the `--k-*` kinds, `--c-teal`, `--danger`, `--radius` (8 px), `--radius-lg` (12 px), `--topbar` (52 px), and the building blocks `.btn`, `.icon-btn`, `.field`, `.select`, `.seg`, `.chip`, `.card`, `.tag`, `.kbd`, the sidebar's `.nav-item` and the drawer.

| Codex token today | Becomes | Note |
|---|---|---|
| `--bg` (`#dcded9` / `#141820`) | `--bg` | The page, the sidebar, the Forge's inputs (Olympus's `.input` sits on `--bg`). |
| `--surface` | `--bg-elev` | Cards, the record panel, buttons. |
| `--surface-2` | `--bg-hover` / `--bg-active` | Hover, chosen rows, the monogram tile. |
| `--fg` | `--text` | |
| `--fg-dim` | `--text-2` | Every secondary piece of data: epithets, summaries, statuses, labels, hints. |
| `--fg-faint` | `--text-3` | Counts in the sidebar, placeholders, `.kbd`, the "Built" line. **Still never data.** At 3.5 : 1 (dark) and 3.4 : 1 (light) it is below AA for text, which is why. |
| `--line`, `--line-soft` | `--border` | One hairline, not two. The double rule under the masthead goes with the masthead. |
| `--line-strong` (3:1) | **`--border-control`** (new) | `#6b6b74` dark (3.5 : 1 on `--bg-elev`), `#8a8a92` light (3.4 : 1). Olympus's `--border` is 1.3 : 1, too faint to outline an input under WCAG 1.4.11, so every field, select and segmented control in the Codex uses this. `--border-strong` stays Olympus's, for dialogs and dashed outlines. |
| `--accent` (brass) | `--accent` (Fern) | |
| `--accent-soft` | `--accent-soft` | |
| `--accent-ink` | `--accent` | Text on a tint is the accent itself. |
| `--on-accent` | `--accent-text` | |
| `--shadow`, `--shadow-lift` | `--shadow` | Olympus lifts on hover with `translateY(-1px)` and a stronger border, not a shadow. |
| `--ok`, `--warn`, `--bad` | `--st-ok`, `--st-warn`, `--st-bad`, `--st-unknown` | Section 2. |
| `--t1` … `--t6` | `--tier-1` … `--tier-6` | Section 2. |
| `--font-ui` (Alegreya Sans) | `--font` (Inter Variable) | |
| `--font-display` (Alegreya) | `--serif` | Section 4: the record panel only. |
| — | `--mono` (JetBrains Mono 500) | `.kbd`, file paths, the Forge's DCs and ledger values. |
| `--t-micro` … `--t-h1` (1.25 scale) | Olympus's pixel sizes | 22 px page titles, 17 px card titles, 14.5 px names, 12–13.5 px UI, with the Forge's 14 px floor. |
| `--radius` 4 px, `--radius-sm` 2 px | `--radius` 8 px, `--radius-lg` 12 px | Square ruled corners become rounded cards. |
| — | `--sidebar` 232 px, `--drawer` 480 px (440 px under 1440) | Olympus uses 252 px and 460 px. |

---

## 4. Typography: where Alegreya still earns its place

**Decision: Alegreya is for reading the record, not for finding it.**

- **Inter for everything that finds or operates:** the sidebar, the roster's cards (names included), the filters, the Forge from top to bottom.
- **Alegreya for the record itself:** in the record panel, the person's name (700), the epithet (400 italic) and the dossier prose (400, with 700 for the archive's bold).

**Why.**
- **The record is the archive's voice.** The dossier prose is curated, Erikson-flavoured writing about people, and it is read in paragraphs, sometimes seven of them. Set in Inter it reads like release notes. In the panel's 436 px column at 16.5 px, Alegreya gives about 65 characters a line, the measure prose wants.
- **The roster is an index, and an index wants to scan.** At the table the DM types half a name and looks for it among a dozen cards. Inter's even colour and tabular figures scan faster than a serif at 14.5 px, and Inter is what makes the page Olympus's sibling. Today's split ("serif carries the record's words, sans carries what the application says about them") is kept, but the line now runs between the two screens rather than inside each card.
- **The Forge never needed a serif.** Its sentence is the application's output for Discord, not the record's words. The DCs and the ledger values are in JetBrains Mono, which gives the receipts a till-receipt column. The percentages are in Inter, because JetBrains Mono's `%` muddies at 14 px.
- **The numerals problem largely goes.** Alegreya's old-style figures were why the Codex needed `lining-nums` on every number. Numbers now live in Inter or JetBrains Mono. In the prose, old-style figures are correct typography and stay as they come.
- **Small cost.** Three files of Alegreya (400, 400 italic, 700) stay. All of Alegreya Sans goes.

No all-caps labels anywhere: Olympus's uppercase `.nav-label`, `.sec-label`, the facts labels and `h2.kind` become sentence case, 12–14 px, weight 600, as Chaos Maps did.

---

## 5. The screens

### Layout decisions

- **The Olympus frame.** A 232 px sidebar: the brand, the two rooms (Roster with its count, The Forge), the six tiers with their counts as filter rows, and at the foot the audience switch (DM build only) and the line saying where the build came from. A 52 px top bar carries the breadcrumb and the theme toggle.
- **The roster.** The page head is a title, a one-line description and the sort. Below it, one toolbar: the search, the Standing pills with counts (All 87, Ally 31, Adversary 3, Divine power 14, Unaligned 39), then Clear, the tally and the withheld note. Sorted by tier, the grid is split into one section per tier, each with its ruled caption, its name and its count, like Olympus's grouped sections. Any other sort is one section ("Most recent first, 13"). Cards follow Olympus's pick: a 72 × 96 portrait on the left, the name, the epithet, two lines of summary, and a foot with the tier caption and the status.
- **The record is a panel docked beside the roster, not a full page.** The Codex is consulted mid-session, between searches. A panel keeps the query, the filters and the scroll position while the DM reads, and the next name is one click away. Today, every record is a round trip back to a roster that has to be found again. The prose does not suffer: the panel's measure (about 65 characters) is close to the current full page's prose column (about 75). The panel is still a route: `/npc/:id` opens the roster with that record docked, so a link pasted in Discord still lands on the person. Esc closes it. Under 1280 px (a phone) the panel would become a full-width sheet over the roster. That is a proposal, not drawn here.
- **The Forge keeps draft A, "The Bench Ticket".** It keeps the labelled order on the left, the sentence with Copy as the output, and one receipt per roll. Each receipt now spans the full result column, with the DC block beside the die and the bands, and the sum underneath. The "at a glance" strip becomes an Olympus facts row (Study 22 94% · Smith 25 60% · Enchant 32 44%) that jumps to each receipt. The Forge's own rules still hold: nothing read is under 14 px (Olympus's 12.5–13 px blocks take a size step there), every control edge is `--border-control`, and `--text-3` is never data.

### Every control and state today, and where it goes

| Today | In the redesign |
|---|---|
| Masthead: eyebrow "Book of the Fallen · Flight of Dragons", title, sub-line | Eyebrow → the breadcrumb. "Codex of Edar" → the brand. Page title "Roster" with the sub-line as its description. |
| "The Forge →" link | The sidebar's nav. |
| Audience switch, Player / Dungeon Master (DM build only) | The sidebar foot, as a segmented control, labelled "DM build only". |
| Search | The toolbar's field. |
| Sort select | The page head's action, where Olympus puts "Table view". |
| Tier strip I–VI (multi-select) | The sidebar's six tier rows, multi-select, with counts. No tier colour. |
| Standing chips (multi-select) | The toolbar's pills, multi-select, with counts. "All" is lit when no standing is chosen, and clears them. It is a new face on the existing empty set, not a new filter. |
| Clear | A ghost button beside the tally, shown only when a query is set. |
| Tally "87 records" / "1 of 87 records" | Kept. |
| Withheld note with hatch and tooltip | Kept beside the tally. It is hidden while the panel is docked under 1440 px, where the record's own withheld box carries it. |
| Card: portrait or monogram, name, epithet, summary, tier mark, status, "Named only" | All kept. "Named only" is Olympus's dashed none-pill. The monogram tile is neutral, not tier-tinted. |
| Loading skeleton, "The roster is not on the shelf", "Nothing in the record" with Clear | Kept: the Mockup group's State menu shows each. |
| Footer: "Generated from NPC/npc-detailed.md … Built … This is the Dungeon Master build" | The sidebar foot. |
| Record: back link | The panel's close button (Esc). |
| Record: portrait, enlarge, gallery strip, lightbox with arrows and count | Kept. The portrait is 120 × 160 beside the name rather than a 240 px column, so the prose starts above the fold. The lightbox is unchanged. |
| Record: name, epithet, tier mark (full), "Named only — not yet met" | Kept, in the panel head. |
| Record: "Standing." line | A "Standing" section. |
| Record: facts (Also known as, meta, Role, Appears) | Tier and Appears sit beside the portrait. The rest form a "Details" list. |
| Record: prose with `**Lead:**` headings | Kept, in Alegreya. Leads become Inter 600 sub-heads. |
| Record: DM-only passage box, withheld box, "Source of record" line | All kept: see `record-dm-states.png`. |
| Record: "No such entry" plate | Kept in the panel's place. Not drawn. |
| Forge: every field, segment, select, chip, checkbox, the effect rows with remove and Add, the favour and unfavour tags, the small print and its "still open" list | All kept: see the full commission and the default order. |
| Forge: Copy with its Copied state, the actions count and pips, the glance, warnings, receipts, the "moved" flash on a changed DC | All kept. The flash is not drawn. |
| Forge: "The forge is cold", loading skeleton | Kept: Mockup → Catalogue refused, Loading. |
| Forge: the phone's pinned dock of DCs | Kept as a function, not drawn: desktop mockups only. |

### What each screen gains and loses

**Roster.**
- *Gains:* a three-column grid at 1440 instead of a 1080 px column. Tier sections with counts. Counts on every filter. The record opens beside the list instead of replacing it. A neutral filter vocabulary that cannot be read as status.
- *Loses:* the printed-register character (the double rule, square ruled corners, brass). Serif names on cards. The tier colour on the filter strip.

**Record.**
- *Gains:* context (the roster stays where it was), Esc to close, the selected card ringed in the list, and the prose above the fold at 1440 × 900.
- *Loses:* the wide two-column page with a large picture. The lightbox remains the place to look at the art.

**Forge.**
- *Gains:* receipts that use the full width, a glance strip, and Copy as the single primary action. In light and dark it reads as the same app as the roster.
- *Loses:* the serif sentence, brass, and the green success band (now ink).

---

## 6. What did not translate from Olympus

- **The amber accent:** replaced at the DM's request.
- **Uppercase small labels:** become sentence case.
- **The detail panel's editing furniture:** status picker, rating stars, links, notes, delete. The Codex is read-only by law ("Nothing is ever written back to the archive"), so the panel has none of them.
- **"Add" and "Table view":** nothing to add, and no table view today. The sort takes the action slot.
- **Previous / next (J / K) in the panel:** Olympus has it, the Codex does not today, and it is not drawn. It would suit the table well. The DM decides.
- **The command palette and global search:** not a Codex feature.
- **Emoji nav icons:** the Codex uses stroked icons at Olympus's 1.75 stroke.

---

## 7. CLAUDE.md changes when it is built

In `Codex/CLAUDE.md`:

- **In *Layout*, the `forge/forge-screen.*` bullet**, replace its last sentence ("Its own rules: nothing read is under 14px, control borders use `--line-strong` (3:1), and `--fg-faint` is never used for data.") with:
  > Its own rules: nothing read is under 14px (Olympus's 12.5–13px building blocks take a size step here), control borders use `--border-control` (3:1), and `--text-3` is never used for data.
- **In *Layout*, the `record/record-screen.*` bullet** becomes:
  > `record/record-screen.*` — one dossier, as a panel docked beside the roster. The route stays `/npc/:id`, so a pasted link opens the roster with that record docked; Esc closes it.
- **Under *Invariants you do not break*, add:**
  > - **Themes live in tokens, and the tokens are Olympus's.** `styles.scss` carries Olympus's tokens unchanged (`--bg`, `--bg-elev`, `--bg-hover`, `--bg-active`, `--border`, `--border-strong`, `--text`, `--text-2`, `--text-3`, the `--k-*` kinds, `--c-teal`, `--danger`, `--radius`, `--radius-lg`) for `[data-theme='dark']` and `[data-theme='light']`, plus two of the Codex's own: the accent (Fern, `#7fd36a` dark, `#2c6a1c` light) and `--border-control` for every control's edge. Copy changes from `E:\Projects\Olympus\src\styles.css` rather than drifting from it.
  > - **Green is the hand, never the record.** The accent marks only what can be pressed or has been chosen. Tiers go through `--tier-1`…`--tier-6`, statuses through `--st-*` and the Forge's bands through `--band-*`, and none of them is green. A tier is a ruled caption and never sits inside a control; a status is a dot and the dossier's words, never a pill or a fill; "ok" is a quiet dot, and only trouble is coloured.
  > - **Type.** Inter Variable for the interface, JetBrains Mono 500 for `.kbd`, file paths and the Forge's DCs and ledger. Alegreya (400, 400 italic, 700) appears only in the record panel: the name, the epithet and the dossier prose. No all-caps labels. Numbers in the interface use `tabular-nums`.
- **Dependencies:** remove `@fontsource/alegreya-sans` and Alegreya's other files, keep `@fontsource/alegreya` 400, 400-italic and 700, and add `@fontsource-variable/inter` and `@fontsource/jetbrains-mono`.
- **`styles.scss`'s header comment** ("A records room, not a fan page…") is rewritten to say the above. Its "Tier colour is a classification and is never used on anything clickable" paragraph survives in substance.
- **Code that names colours in prose:** the `Tone` comment in `forge/forge-screen.ts` ("the top in verdigris, partial takes in brass…") changes to ink and amber.
- **The parent `.claude/agents/johanna.md`:** its "Numbers drawn in SVG must set `lining-nums`" line is about the Chaos Engine, which keeps Alegreya, so it stays as it is.

---

## 8. For the DM to decide

1. **The accent.** Fern is recommended. Jade and Moss are in the switcher.
2. **Tier IV's new colour.** Teal is Chaos Maps' accent hue. Inside the Codex it is only a classification, so it does not clash, but amber (`--k-active`) is the alternative if the DM would rather keep teal for Chaos Maps alone. Amber would share a hue with the "warn" dot.
3. **The Forge's top band in ink.** The alternative is to keep it green and accept the one exception to "green is the hand".
4. **The record as a docked panel**, and whether to add previous / next (J / K) to it.
5. **Counts on the filters and the "All" pill.** These present the existing filters; they add no new filter.
6. **Publication.** The repository is public. `live/` contains screenshots of today's roster and record, which show the real portraits (gitignored in the app). The mockups carry 32 player-edition summaries and two full player dossiers. The Codex itself sits behind Cloudflare Access. Both are player content, but committing them publishes them, and that is the DM's call.
7. **Two things found in today's app, not caused by the redesign:**
   - **Raw asterisks in statuses.** Statuses are printed with their markdown unrendered on the roster cards and in the record's Standing line: Anomander's reads `*(DM ruling; no session record)*` with the asterisks showing. The mockups render it as italic.
   - **False positives in `statusTone`.** It matches words anywhere in the status. Anomander ("freed from Dragnipur with all the sword's dead") and Gothos ("His son is dead") light up red as though they were dead.
