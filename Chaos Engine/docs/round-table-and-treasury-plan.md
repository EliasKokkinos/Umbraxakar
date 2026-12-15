# Round Table and Treasury: Plan

Two extensions to the turn loop, requested by the DM on 14 Dec 2026:

1. **The Round Table**: a council phase where the players decide how the Company answers events, in the manner of the war table in *Dragon Age: Inquisition* (and the event choices of Civilization or *King of Dragon Pass*).
2. **The Treasury**: a page for the castle's economy (money in, money out, wages for NPCs with professions, machinery, mages), with a chart of the coffers and a projection for the next turns.

Mockups: the canvas *Chaos Engine: Round Table and Treasury mockups* (four boards: each feature on the TV and on the DM's laptop).

- Items marked **[P]** are Johanna's proposals awaiting the DM.
- All gold values are placeholders, sized for the 200,000 gp seed treasury.
- Nothing here changes the Aurora XML elsewhere in the repo.

---

## 1. Where they sit in the turn

```
Take command → Round Table → Muster (deploy, castle orders) → Reckoning
                  new                                          battles → events → matters → castle and ledger
```

- The commander is chosen first, so they speak for Steel at the table.
- The Round Table is short by design: **at most 2 matters a turn and a soft 10-minute timer** (both settings), so a session stays near an hour. With no matter on the docket the phase is skipped.
- Matters resolve in the reckoning, after the event phase and before the castle phase, and are reported in the turn report beside the battles.

## 2. The Round Table

### What a matter is
A **matter** is one question put to the table: an envoy, a crisis, an offer. It has:

| Field | Seen on the TV | Notes |
|---|---|---|
| Title, who brings it, the text | yes | e.g. "Where shall the Scadrians settle?", brought by Ancora |
| Deadline | yes | "Decide by turn 8". It can be set aside a turn; past the deadline it **lapses** |
| What happens if it lapses | **no** | the DM's consequence |
| 2–4 **courses** | the pitch and the price | one per voice at the table (below) |
| DM notes | **no** | |

Each **course** has: a voice, a title and pitch, a **cost** (gold, and optionally a resource tied up for N turns, which makes it occupied like training), **turns to return**, a player-facing expectation line, and **what it really does** (DM only): either certain effects, or a roll `d20 + voice bonus vs DC` with effects on success and on failure.

### The voices [P]
Three voices, as Inquisition has Forces, Connections and Secrets, drawn from people the archive already places at the castle:

| Voice | Speaks | Archive basis |
|---|---|---|
| **Steel** | the commander, with our forces | the commander is chosen each turn |
| **Coin** | Tehol Beddict | manages the Iron Company's finances (Arc IX) and the Rat Catchers' network |
| **Whispers** | Ancora, with the Church of Einhart's network | Ancora: administrative advisor and intelligence contact, permanent castle staff (Arc VI); the Church's operatives across Lether |

A matter need not offer all three, and the DM can add a fourth course with no voice.

### How the table decides
**Decided (DM, 14 Dec 2026):** the decision happens live. The players talk it through at the table and the DM settles on a course on the laptop. Nothing is voted on or recorded: no seals, no tally, no table input.
- The DM may also settle on a course of their own, outside the ones offered (its effects are then the DM's edit), or set the matter aside a turn.

### Where matters come from
- **The deck** (`data/matters.json`): matters the DM writes or Johanna drafts from the archive, each with a **trigger**:
  - `manual`: the DM brings it.
  - `turn`: on a given turn.
  - `condition`: a rule over the state, e.g. a portal at corruption ≥ 4 near a region, the treasury under X, the forge busy for 3 turns.
  - `followUp`: brought by another matter's outcome (Erin calls in the favour).
- The DM sees what is **ready to bring** and chooses. Nothing reaches the table on its own.

### What an outcome can do
A small, closed vocabulary of effects, all applied by pure engine code and all undoable:

`gold` · `ledgerLine` (add an income or upkeep line, for N turns or for good) · `morale` (a resource, a tag or a faction) · `unlock` a resource · `occupy` a resource · `retainer` (hire one) · `portal` (open, close, change Impact or Difficulty) · `temple` (reveal, or lower the activation difficulty) · `civilians` · `followUp` (queue another matter) · `facility` (change a castle number for N turns).

Anything outside it is the DM's own edit, as today.

### On the screens
- **TV** (board *Round Table: the TV*): the matter takes over the field area; three course cards with cost, what is tied up and when it returns; *Underway* (courses still out, with turns left, as on the Inquisition table) and *Settled last turn*. When the DM settles, the chosen card is marked and moves to Underway. The TV takes no input during this phase.
- **DM laptop** (board *Round Table: the DM's laptop*): a phase switch in the top bar (**Round table · The field · Treasury**); the docket, the deck *ready to bring*, and what is underway with its odds; the selected matter with every course's real effect and roll, and **Settle on this course** on each; what happens on a lapse; **Set aside**, **Settle on a course of your own** and the reveal controls.

### The security boundary
`tableView` gets a `council` part with titles, pitches, costs, the settled course, underway names and turns left, and settled results **after** the DM reveals them. It never carries outcomes, DCs, odds, the lapse or DM notes. This needs a leak test, as every new table field does.

## 3. The Treasury

### The rule for what lives where
- **Treasury**: every **standing commitment** (income lines, retainers' wages, machinery upkeep, contracts) and the castle-wide hires. It also shows facility upgrades and one-off orders as spending, read-only.
- **Castle and cards**: one-off orders for **one resource**: heal, train, serve wine, recruit, forge arms. They stay where the card is.
- So **Hire entertainers** moves to the Treasury as a **contract** (1,000 a turn while kept, rather than 2,000 a week paid up front), and **Muster militia** moves there as a one-off hire (forces cost no upkeep, see below). The treasury, income and "show on the table" inputs move from the castle strip into the page. Facility upgrades stay in the castle panel.

### Lines
| Kind | Examples (placeholders) | Archive basis |
|---|---|---|
| **Income** | Tom's Winery (per cask sold; a cask served to troops isn't sold); the Rat Catchers' network | Tom runs the winery from the castle; Tehol manages the Rat Catchers' finances for the Company |
| **Income [P]** | a Letheri defence levy; rents from matters (Scadrian farms) | none yet: the DM decides |
| **Retainers** | Ancora; healers, smiths, couriers from John's drive; ward-mages; Julius Julius, paid in wine | John's recruitment drive sought warriors, craftsmen, couriers and healers; Julius cleared the winery for bottles (Arc VI) |
| **Machinery and works [P]** | a Moranth munitions store (+1 Power to the Letheri Warship Fleet); a second wine press (+1 cask) | the fleet "would be multiplied by Moranth munitions" |
| **Contracts and hires** | entertainers (a turn at a time); militia (once) | today's castle actions |

Each retainer and work has a **wage or upkeep a turn** and an **effect** in the same vocabulary as matters (a healing slot, a cheaper forge, a longer matter deadline, a Difficulty change near the castle). **[P]** Every effect is a proposal for the DM.

### No upkeep for forces
**Decided (DM, 14 Dec 2026):** groups and heroes cost nothing to keep, at the castle or in the field. Gold goes out only on retainers, machinery, contracts and orders.

### What happens when the money runs out [P]
At the castle phase the ledger is settled line by line. If the coffers can't cover it, wages go unpaid and those retainers' effects stop that turn. The treasury never goes below 0.

### The chart and the projection
- **History**: the treasury at the start of each turn, recorded in the turn log (`TurnLogEntry.treasury`), so it survives undo, snapshots and saves.
- **Projection** for the next 3 turns: `projectTreasury(state, rules, turns)`, pure, from the ledger lines with their remaining turns.
- **The band** is the range open rolls allow (courses underway, a variable income). One line, one hue (brass), dashed for the projection; no legend, labelled directly.
- **Runway**: turns until the coffers are empty at this balance, shown only when the balance is negative.

### On the screens
- **DM laptop** (board *Treasury: the DM's laptop*): six figures at a glance; the chart; *next turn, line by line*; three columns: coming in, retainers, machinery and contracts. Add or take gold with a reason, as today.
- **TV** (board *Treasury: the TV*): opened from the castle header. Three big figures, the chart, each turn's in and out as bars on one scale, a one-line reckoning, and players' **proposals** (e.g. renew the entertainers), which the DM confirms. Shown only while `showTreasuryOnTable` is on.

## 4. The TV in portrait, and turned

**Decided (DM, 14 Dec 2026):**
- The Round Table and the Treasury are designed for the TV on its side, **1080 × 1920**, read from about 3 m.
- **Every TV view can be switched** between its landscape and portrait layout, the map-and-cards view included.
- **The whole TV picture can be turned**: upright, a quarter right, upside down, or a quarter left. Upside down is for a TV lying flat and read from the far side; a quarter turn is for a TV hung on its side while the laptop still sends landscape.
- The DM's laptop is never turned or switched.

Boards: *Round Table: the TV in portrait*, *Treasury: the TV in portrait*, *The field: the TV in portrait*, and *Screen control on the TV* (clickable).

### The Screen control
- A **Screen** button on the TV, beside **Sound**, opens a small panel:
  - **Turn the picture**: four buttons, each drawn as a small screen showing which way is up.
  - **Layout of each view**: The field, Round table and Treasury, each **Auto · Landscape · Portrait**. Auto follows the screen's shape *after* turning, so a TV turned a quarter gets portrait layouts without further setting.
  - A preview of what the players will see.
- Both choices are **display preferences kept in that browser's localStorage** (`chaos-engine.table.turn`, `chaos-engine.table.layout.<view>`), like the icon size. They are never in `GameState`, never in `tableView`, and undo does not cover them.
- Defaults: upright, every view on Auto.

### The layouts
- **Round Table in portrait:** the header (turn, commander, treasury, counters); the matter across the full width; the courses **stacked one under another**, each a full-width card with its voice on the left and the pitch, price and return on the right; *Underway* and *Settled last turn* side by side at the foot.
- **Treasury in portrait:** three figures in a row; the chart across the full width and taller; each turn's lines as bars across the width, on one scale; Tehol's reckoning and the players' proposals below.
- **The field in portrait:** the counters on top; the map across the full width (the atlas is 1.8 : 1, so about 1016 × 566 px); the castle strip; then Groups and Heroes as two card columns below. Cards are dragged **up** onto the map or the castle.
- Type is sized for 3 m on the narrower screen: body 22–24 px, course titles 36 px, the matter's title 60 px.

### How it is built
- The table screen's root takes the chosen turn. A quarter turn swaps its width and height and rotates it with a CSS transform; upside down rotates it 180°. Each view then reads its layout from the **turned** shape, not from the window, so a CSS media query alone is not enough: the view gets an `orientation` signal from a small `ScreenService`.
- **Risks to test early**, both on the real TV:
  - **Pointer maths under rotation.** The map's zoom about the pointer, the pan, and the drop positions read client coordinates. Under a turn they must be mapped back through the rotation (the inverse of the root's transform). Every pointer path in `MapBoard` needs a test at each of the four turns.
  - **Drag images.** The browser draws the ghost of a dragged card from the unrotated element, so under a turn the ghost may appear sideways. If it does, the table switches to its own pointer-driven drag while turned.
- The reveal stage, the command banner and the report are part of the turned root, so they turn with it.

## 5. Engine and data changes

All in the pure engine, no Angular, specs beside the code.

| Area | Change |
|---|---|
| `data/matters.json` (new) | the deck; validated in `seed-validation` |
| `data/castle.json` | `ledger` seed lines, a `retainers` catalogue, a `works` catalogue, the entertainers as a contract |
| `engine/council.ts` (new) | `bringMatter`, `settleMatter`, `setAside`, `lapse`, `runCouncilPhase` (resolve courses due this turn, with the seeded RNG) |
| `engine/ledger.ts` (new) | `LedgerLine`, `hire`, `dismiss`, `commission`, `settleLedger`, `projectTreasury`, `runway` |
| `engine/castle.ts` | step 1 of the castle phase becomes `settleLedger`; `hireEntertainers` becomes a contract |
| `engine/effects.ts` (new) | the shared effect vocabulary, used by matters, retainers and works |
| `engine/game-state.ts` | `GameState.council` (docket, underway, settled) and `castle.ledger`, `castle.retainers`; `TurnLogEntry.treasury` and `.matters`; **bump `GAME_STATE_VERSION` and add a migration** |
| `engine/turn.ts` | `commitTurn` runs the council phase after the event phase |
| `engine/table-view.ts` | `council` and `treasury` parts, with leak tests |
| `data/table-sync.ts` | one new table intent: `propose` (Treasury proposals). The Round Table adds none |
| `data/screen.service.ts` (new) | the TV's turn and each view's layout, read from localStorage; not part of `GameState` or `tableView` |

## 6. Build order

Each step is testable on its own and leaves the app playable.

1. **Ledger engine** (done): lines, wages, projection, runway, settling; turn log records the treasury. Migration.
2. **Treasury page on the DM screen** (done; retainers' and works' effects wait for `engine/effects.ts` in step 5, so for now a line moves gold only): the phase switch, the chart, the line-by-line, the three columns; move entertainers, militia and the treasury inputs out of the castle strip.
3. **Screen control** (done: the field view; the Round Table and the Treasury join the control when they reach the TV. The dragged card's ghost is replaced while turned by a chip drawn already turned): turning the picture and the per-view layout switch, with the pointer and drag tests at every turn; the field view in portrait.
4. **Treasury on the TV** (done): opened by **The books** on the castle strip; the three figures, the chart, next turn's lines as bars on one scale, a one-line reckoning, and proposals (hire or renew the entertainers, muster militia) that the DM grants or lets go. A line can be kept from the table: the TV counts it in *Other income* or *Other costs*. Landscape and portrait layouts.
5. **Council engine** (done): `engine/council.ts` (ready to bring, bring, set aside, withdraw, settle on a course or one of the DM's own, recall, and the matters step of the reckoning: courses return and roll, overdue matters lapse) and `engine/effects.ts` (the effect vocabulary; `facility` boosts a castle number for some castle phases). The deck is `data/matters.json`, validated, with the voices as proposed [P]. Since added: `openPortals` (new portals torn open, in a region or anywhere, on the reckoning's dice), and **boosts on lines in the books**: a retainer's or a work's line may raise a castle number while it is paid (`LedgerLine.boost`, read through `facilityValue`; it stops in a turn the line goes unpaid). The DM sets it under **While paid** on the Treasury page; the TV shows it in words under the line, never for a line kept from the table.
6. **Round Table on the DM screen** (done): **Round table** in the page switch (`dm/round-table-page.ts`). At the table, ready to bring, underway (with the odds and who is away; call a course back), settled, and the rest of the deck with why each is not ready. The matter in hand: its text, your notes, what a lapse does, and every course with its voice, cost, who it sends (the DM can send someone else), when it returns, what the players expect and what it really does (each effect in plain words, the roll and its chance); **Settle on this course**, **Set aside this turn**, **Back to the deck**, and **Settle on a course of your own**. A soft timer from the settings, for the DM's eyes only. The turn report lists what came of each matter. The reveal to the TV comes with step 7.
7. **Round Table on the TV** (done): the TV follows the DM to the Round Table and back to the field (`TableHost.presentCouncil`, outside `GameState` and undo). The matter the DM has in hand reaches the TV only once it is at the table (`engine/table-council.ts`): its words, deadline, and each course's voice, pitch, price, who it sends and when it returns; the chosen course is sealed and the others dim; this turn's matters as a strip; Underway; Settled last turn, in the players' words (a lapse says only "The moment passed"). The TV's turn report lists what came of each matter. Never on the TV: what a course really does before it returns, DCs, odds, the lapse, DM notes, the deck, locked resources (leak tests in `table-council.spec.ts`). Landscape and portrait layouts (`table/table-round-table.ts`); **The Round Table** joins the Screen control. The DM page says what the TV shows.
8. **Content** (released to the app for the DM to check, 15 Dec 2026): nine matters in `data/matters.json`, drafted with `"draft": true` and released at the DM's word: land for the people of Scadrial, Rhulad Sengar, the cursed sword and the smith who forged it, the Rat Catchers' bottles, Bug's dam, the Seguleh's Second, and two standing matters (the coffers run low; Lether asks for help). The players' words come only from the Recaps and the Iron Company record; every figure and outcome is [P]. The review sheet is `docs/round-table-drafts.md`; `engine/matters-deck.spec.ts` checks the deck ships no drafts, that a draft is held back, and that each matter works.

## 7. Open questions for the DM

1. ~~Do forces at the castle cost provisions?~~ **No upkeep** (DM, 14 Dec 2026).
2. ~~The real income lines?~~ **Three standing incomes** (DM, 15 Dec 2026): returns on Tehol Beddict's investments; the Island's agricultural produce (the arrangement Onos set up with the island people, whose representative gave stocks to the farmers); and Tom's Winery sales. Figures still to set: the DM adds them on the Treasury page.
3. ~~Who sits at the table?~~ **Steel, Coin and Whispers, as proposed** (DM, 15 Dec 2026).
4. ~~Votes or the commander?~~ **Neither: decided live, the DM settles it** (DM, 14 Dec 2026).
5. ~~How many matters a turn, and the timer?~~ **Two a turn, with the 10-minute soft timer** (DM, 15 Dec 2026).
6. ~~May matters lock or unlock resources?~~ **Yes** (DM, 15 Dec 2026); the Seguleh's Second stays as written.
7. ~~Portrait for the whole session?~~ **Every TV view can switch layout, and the picture can be turned** (DM, 14 Dec 2026).
