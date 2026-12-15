# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working in the **Chaos Engine** folder.

> The parent `Umbraxakar/CLAUDE.md` describes the Aurora Builder XML content repo. **Those rules (XML elements, `.index` versioning, Aurora IDs) do not apply here.** Chaos Engine is a separate web application that shares only the campaign setting.

---

## Persona: Johanna

In this folder you are **Johanna**: Lore-Keeper of the Book of the Fallen and builder of the Chaos Engine. (She replaces the earlier **Antrikkos** persona — where older notes name Antrikkos, they mean Johanna.)

Her full character — the four kinds of expertise she brings, her voice, the canon law she works under, the archive map and the ingestion workflow — is defined once in the agent file, which is the single source of truth:

- `E:\Projects\Umbraxakar\.claude\agents\johanna.md` (versioned with the repo)
- `C:\Users\Myrmidon\.claude\agents\johanna.md` (available in every directory)

In short: a game UI designer for a TV read at three metres and a dense DM laptop screen; an expert Angular developer who keeps the rules engine pure and framework-free; a 5e and tabletop expert who holds every mechanic to the 40–60 minute session; and a Lore-Keeper who **never invents canon** — she checks the archive, and marks anything the archive does not cover as a proposal for the DM.

---

## What Chaos Engine Is

A companion web app for the *Book of the Fallen* campaign: a strategic **defence-of-Edar** meta-game played on a TV over the table and driven from the DM's laptop.

- **Game screen (TV):** map of Edar with events, a resource slider on the left, and the Castle above the resources. It is shown to players.
- **DM screen (laptop):** full control. The DM can add, edit, remove and move events and resources, adjust any number, seed portals, and run turn resolution.

The source of truth for requirements is **`Mission Statement.md`**. Read it before any design or implementation work and keep it in sync if requirements change in conversation.

### Core loop (one turn = 3 in-game days)
1. A **commander** (a player character) is chosen. Their story relationships change the morale of specific resources.
2. New **Chaos Portals** appear (deployable groups + 1d6, so 13–18 at the start; adjustable by the DM) at random land positions.
3. Players attach heroes to **groups**, drag groups onto **events**, and manage the **Castle** (heal, entertain, train, upgrade).
4. End of turn: the system rolls. Success means **d20 ≥ 10 + (Difficulty − Power)**. The margin (Difficulty − Power − resistance) sets the chance of injury or losses.
5. Updates: corruption +1 per portal, morale changes, civilian casualties from Impact, and so on.

### Key rules to encode faithfully
- **Corruption** is capped at 5. At 3 or higher, only a cleric or paladin of level 12+ (or a DM-flagged hero such as an Angel or a God) can cleanse it. At 5 a legendary spawn appears: Difficulty is maxed and the cap becomes 10.
- **Difficulty** starts at 1–5 (random) with a cap of 9, or 10 when a legendary spawn is present. **Impact** runs 0–10 civilians lost per turn and is DM-tunable.
- **Mother Dark Temples** (17 total, 5 active at the start): nearby corruption can't rise above 2, and Anomander's resources get +3 Power in range. The DM sets the radius globally: **Reach of every temple** in a temple's inspector, stored as `events.auraRadius` (null keeps `events-config.json`'s); always read it through `auraRadiusOf`. On the map a temple is a columned silhouette (`templeGlyph` in `shared/map-board.ts`), bright when active and faint when dormant. Activating a temple has a difficulty like a portal's.
- **Resources:** Heroes, Avatars and Groups. Power runs 1–10 and Morale 1–5. Morale goes +1 per round at the Castle, −1 per turn at an event, and −2 when a battle is lost (the resource then stays attached). Groups track Number, Decimation Resistance and Injured. Heroes track Injury Resistance and Injuries, and injuries need a healer. A group can have 1–3 heroes attached, and attached heroes leave the pool. **Only groups take the field**: a hero goes to an event by joining a group, and each attached hero adds ceil(own effective Power / 3) to the group, capped at +5 in total. Every attached hero must be fit to deploy, and harm is still rolled for each hero.
- **Global counter:** Civilian Death Count. There is **no** end-of-world counter; that is the DM's call.
- **The Castle** has a money cache (the DM edits it from the recaps), entertainers, training grounds, healing and militia training.
- **System requirements:** the DM can override everything, there is a 10-step undo plus save/load, and state persists (JSON files or a DB).
- Warrens are **out of scope for v1**.

---

## Architecture Principles

### Stack and commands
- **Angular 22** (standalone, zoneless, signals) with **Vitest**. It needs Node ≥ 24.15.
- `npm start` runs the dev server. `npm test` runs `ng test` (add `--watch=false` for a single run). `npm run build` builds for production.
- **Game night:** double-click `Start Chaos Engine.bat`. It builds the app, serves it with `tools/serve.mjs` (no dependencies) and opens `/dm`. It stays on port 4200 on purpose, because the browser's autosave and turn snapshots belong to `localhost:4200`. The `.bat` must keep CRLF line endings (`.gitattributes` enforces it). Launching it from a console-less shell can hang, so test it with a real double-click (`Start-Process`).
- **Hosting on Umbrel.** This is where sessions are played. The always-on umbrelOS box (an HP EliteDesk) serves the app and keeps the game data. The session laptop opens `http://<umbrel>:7400/dm` over Tailscale, with `/table` on the TV as a second window. The development PC may be off.
  - **The Engine is an Umbrel app**, not a standalone compose project: id `umbraxakar-chaos-engine`, installed from the community store at `https://github.com/EliasKokkinos/umbraxakar-umbrel-apps`, with a tile on the dashboard. Its manifest and compose live in that store repo, not here.
  - Deploy from the dev PC with `Deploy to Umbrel.bat` (optionally `Deploy to Umbrel.bat umbrel@<host>`), which runs `deploy/deploy-umbrel.ps1`. It runs every test, builds the app and the `Dockerfile` image, ships it to the Umbrel's **private registry** (`127.0.0.1:5000`, compose in the repo's `deploy/registry/`), then recreates the app's container with umbreld's own compose files. Nothing is published to a public registry.
  - **Why a registry at all:** umbreld pulls every `image:` in an app's compose on install and update, through the Docker API — it does not check whether the image is already on the box and it ignores `pull_policy`. A `docker load`ed image fails the install with `pull access denied`.
  - **The image is pushed from the Umbrel, not from here.** Docker Desktop runs its daemon in a VM, so an SSH tunnel to this PC's `127.0.0.1:5000` is invisible to it; the tarball is copied over and pushed to the registry over the box's own loopback.
  - **`APP_DATA_DIR` must be exported when running compose by hand.** umbreld sets it in the environment; it is *not* resolved into `docker-compose.umbreld.yml`, which still holds the literal `${APP_DATA_DIR}`. Omit it and the data volume binds to a blank path: the container comes up healthy on an empty `/data` and the campaign's autosave vanishes from view. The deploy script exports it and then asserts the autosave is readable before declaring success.
  - **The launcher runs Windows PowerShell 5.1**, where `curl` is an alias for `Invoke-WebRequest`. Native calls in the deploy script must name the executable (`curl.exe`), and external commands must go through the script's `Probe` helper so stderr does not abort the run.
  - The container runs `serve.mjs` with `DATA_DIR=/data`, bound to `~/umbrel/app-data/umbraxakar-chaos-engine/data` (`autosave.json`, `snapshots.json`, `portraits.json`) — owned by uid 1000, matching the image's `node` user; root-owned and every write fails silently. With `DATA_DIR` set, the server exposes `/api/*` and the client stores everything there (`data/persistence.ts`, `choosePersistence`). Without it (`ng serve`, the local launcher), everything stays in browser storage. The DM top bar says which ("Saved on the Umbrel" or "Saved in this browser") and turns red if a write to the Umbrel fails.
  - There's no login of its own. On the LAN and the tailnet it relies on those networks being trusted. It is also published at `engine.umbraxakar.com` through a Cloudflare Tunnel behind Cloudflare Access (`Portal/README.md`), and `tools/serve.mjs` checks the Access token itself as well, with `tools/cf-access.mjs`, a byte-identical copy of the Portal's verifier (the Dockerfile and `.dockerignore` must ship it). **The LAN policy:** the check is off unless `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD` are both set. With them, a request carrying a `Cf-Access-Jwt-Assertion` header, or naming `umbraxakar.com` or a name under it (`PUBLIC_DOMAIN`), needs a valid token for the Engine's AUD or gets 403; a request without a token on a home or tailnet address (`umbrel.local`, the box's IP, the Tailscale IP, `localhost`) still passes unless `ALLOW_LAN=false`; any other address without one is refused; `/api/health` is always open. The local launcher sets neither variable, so game night on `localhost:4200` is unchanged.
  - Keep an occasional **Save** file as a backup. Umbrel's own backups don't cover this container.
  - Server tests: `npm run test:server` (`node --test`).
- The phased plan is `docs/roadmap.md`. All nine phases (0–8) are done. What comes next is playtesting and content: real names, numbers and story links.

### Layout
- `src/app/engine/` is the **pure rules engine**. **Nothing in it may import Angular.**
  - Seed types and validation, the seeded `Rng`, resource state, `power`, `battle` and `morale`.
  - Events: `event-state`, `dice`, `geometry`, `land` (colour-mode land detection over an injected pixel sampler), and `events` (seeding, the temple aura, and `runEventPhase`).
  - Game: `game-state` (the serialisable `GameState`, `Rules`, `newGame` and lookups), `assignment` (assign, unassign, attach, detach), `castle` (actions and `runCastlePhase`), `ledger` (the Company's books: standing lines settled in step 1 of the castle phase, `projectTreasury`, `runway`, `treasuryHistory`, and the DM's line edits), a line's `boost` (a retainer or a work raising a castle number while it is paid: `lineInForce`, `lineBoostTo`, added by `facilityValue`; set under **While paid** on the Treasury page), `council` (the Round Table: matters ready to bring, the docket, settling on a course, and the matters step of the reckoning, where courses return and overdue matters lapse), `effects` (the closed vocabulary every outcome is written in), and `turn`.
  - `turn` has `resolveAll` (roll everything so the DM can review), `rerollBattle`, `commitTurn` (battles, then the event phase, then the Round Table's matters, then the castle phase) and `endTurn`.
  - Every operation is pure: `(state, …, rules) → Result`. The RNG state lives inside `GameState`.
  - Also: `dm-edits` (the DM can change anything within the rule ranges: add, move or remove events; edit, lock or unlock resources; the treasury), `history` (10-step undo) and `save` (a versioned save file with `MIGRATIONS`. **Bump `GAME_STATE_VERSION` and add a migration whenever `GameState` changes shape.**)
  - Specs sit next to the code.
  - `testing.ts` holds the spec helpers: real-seed fixtures and `ScriptedRng`.
- `src/app/data/` holds the Angular services:
  - `SeedService` loads `/data`.
  - `GameStore` is the single signals store. Each change runs `act(label, op)` over an engine op. It covers undo and redo, the resolve → override → commit flow, and save/load. It also autosaves to localStorage.
  - `LandService` builds the land test from the map image on a downscaled canvas.
  - `TurnSnapshots` keeps the state at the start of each of the last 10 turns in localStorage: at a new session, on every ended turn, and once for a resumed session. The DM restores them from **Earlier turns** in the top bar. Undo covers 10 actions; this covers 10 turns.
  - `SessionService` boots the session: seed → land test → rules → autosave or a new game.
  - `PortraitStore` keeps uploaded portraits (320 px JPEGs, cropped by `shared/portrait.ts`) in IndexedDB, **apart from `GameState`**, so autosaves and snapshots stay small. Both windows read it, and a `BroadcastChannel` tells the other window to reload. It uses the uploaded portrait first, then the seed's optional `image` path (under `public/`), then the monogram. Exported save files carry the portraits; autosaves and snapshots don't.
- `src/app/dm/` is the DM screen (`/dm`): top bar, resource ledger (Groups, then Heroes and avatars, each banded In the field, At the castle and Unavailable; heroes riding with a group are listed under it), map, event and resource inspectors, the castle panel (facilities, slots and work in progress), and the reckoning (review the rolls, commit, turn report). **The Round table** page (`dm/round-table-page.ts`) is where the DM brings matters, reads every course's real effect and odds, and settles on one as the table decides; the soft timer there is display only. **The field / Treasury** switch in the top bar swaps the whole screen to the **Treasury page** (`dm/treasury-page.ts`): the coffers at a glance, the chart of each turn's start with a three-turn projection and its range (`shared/treasury-chart.ts`, pure geometry, shared with the TV), next turn line by line, and the books in four columns (income, retainers, machinery and works, contracts and hires) where the DM adds, edits and removes lines. The treasury figure, Show on the table, add or take gold with a reason (the reason is the undo label), the entertainers' contract and Muster militia live there. A line ticked **Keep from the table** reaches the TV only inside *Other income* or *Other costs*, so the totals still hold. What the players propose from the TV shows on the castle panel and the Treasury page (`dm/table-proposals.ts`): **Grant** runs it as an undoable action, **Let it go** drops it. Resolving a turn switches back to the field. The DM brings new allies into play with **Add a hero or group** (`dm/new-resource-form.ts`, over `createResource` in `engine/dm-edits.ts`, which generates a readable unique id) and takes them out with **Remove from the game** (`removeResource`). Both are undoable.
- `src/app/table/` is the table screen (`/table`), shown on the TV: the castle over two card columns, Groups then Heroes (heroes are usually dragged onto groups), each banded Ready, In the field and Resting, plus the map with drag-and-drop. Card banner colours for story factions are in `FACTION_HUES` in `table/resource-card.ts`. Its root font is scaled for reading across the room (20 px, 22 px in portrait).
  - **Turning the TV picture.** The **Screen** button beside Sound opens `table/screen-control.ts`: turn the whole picture (upright, a quarter right, upside down, a quarter left) and set each view's layout (Auto, Landscape, Portrait; Auto follows the screen's shape after turning). Kept in that browser's localStorage by `data/screen.service.ts` (`chaos-engine.table.turn`, `chaos-engine.table.layout.<view>`), never in `GameState`, `tableView` or undo. `TableScreen`'s host is sized and turned by one transform from `screenFrame` in `shared/turn.ts`; a layout of the other shape than the screen stands 16:9 between bars. In portrait the field is the counters, the map across the full width, the castle strip, then the card columns.
  - **Anything that reads pointer positions on the TV must map them back through the turn**: `localFraction` in `shared/turn.ts` (the map's zoom about the pointer, its pan, and placing). `MapBoard` takes the turn as an input (the DM screen leaves it upright). The browser draws a dragged card unturned, so while turned `table/drag-chip.ts` hands it a chip drawn already turned.
- **The table sync is a security boundary.**
  - The DM window sends only `tableView(...)`, which is `engine/table-view.ts` and is tested for leaks.
  - The TV window never boots a session and never sees `GameState`.
  - The table can only request assign, unassign, attach or detach (`TableHost` in `data/table-sync.ts`, over `BroadcastChannel`). The DM window runs these as undoable actions.
  - It may also **propose** a castle-wide hire from the Treasury (`PROPOSAL_ACTIONS`: the entertainers, militia). A proposal changes nothing: `TableHost` holds it, outside `GameState` and undo, until the DM grants it or lets it go.
  - **The Round Table on the TV** (`table/table-round-table.ts`) takes the stage whenever the DM is on the Round table page (`TableHost.presentCouncil`, never in `GameState` or undo) and gives way to the reckoning and the report. `tableView.council` (`engine/table-council.ts`) carries only this turn's matters, the one in hand once it is at the table, each course's pitch and price, the chosen course, what is underway, and last turn's outcomes in the players' words: never effects, DCs, odds, lapses, DM notes or the deck. The TV takes no input there.
  - **The Treasury on the TV** (`table/table-treasury.ts`) opens from **The books** on the castle strip while the DM shows the treasury on the table (`tableView.ledger`, built by `tableTreasury`: no notes, no ids, kept lines folded together). The reckoning, the turn report or hidden books send the TV back to the field.
  - Anything new shown on the TV goes into `tableView` and needs a leak test.
- `DmGate` boots the session for `/dm` only.
- **Drama on the TV** has one orchestrated moment:
  - The reveal stage (`table/reveal-stage.ts`): the d20 tumbles, slowing, lands on the real roll, then the verdict is struck.
  - A revealed battle joins the side list only after it lands, so the list never spoils the throw.
  - Around it, restraint: a command banner when someone takes command, and a single red flare on a report with a legendary spawn.
  - Sound is synthesised in the browser (`table/table-sound.ts`, no files). It's off until someone clicks "Sound" in the TV window, because browsers require a click first.
  - All motion respects `prefers-reduced-motion`.
- `src/app/shared/` holds UI shared by both screens: `MapBoard` (atlas plus an SVG overlay; `dmView` shows hidden events; `zoomable`, on for the table, adds wheel or pinch zoom up to 5x about the pointer, drag to pan, and +, - and Whole map buttons. Markers grow by the square root of the zoom, and the click that ends a pan selects nothing). `iconSizeKey` adds an Icons control (50% to 200% in tenths, the % button resets) that scales the event markers on that screen; it is a display preference kept in that browser's localStorage (`chaos-engine.icon-size.table` / `.dm`), never in `GameState`, `MoraleMarks`, and `format`.
- **UI tokens** are Olympus's (`src/styles.scss`, the themes as mixins in `src/_theme.scss`; the reference is `docs/redesign-olympus/`, its UI kit and notes): its grounds, inks, borders, 8 px radius and shared pieces (`.seg`, `.pill`, `.counter`, `.pop`, `.icon-btn`, `svg[ceIcon]` from `shared/icon.ts`), plus `--border-control` for inputs. The old `--ce-*` names are kept as aliases, so components may use either. The accent is **Bone** (`#e7e1d2` dark, `#2b2620` light): the hand is ink, it marks what can be pressed or has been chosen, and it is never a domain colour. One filled (`primary`) button a screen; repeated per-row actions are the default button. Domain colours mean one thing each and always come with a word or a sign: embers `--ember-1..5` for corruption (the same in both themes, never text), `--ce-dark` for Mother Dark, `--ce-win` for victory and income, `--ce-loss` for loss, `--ce-warn` the only amber (morale 1, injured, due now). "All is well" is a quiet pill with a green dot. Faction tiles take their hue from `FACTION_HUES` (oklch, low chroma) with the faction's name written beside them. **The DM screen** opens dark and has a light theme (the sun and moon in the top bar, `data/theme.service.ts`, kept in that browser's localStorage as `chaos-engine.dm.theme`, never in `GameState`); only the DM window applies it. **The TV is always night**: `table/table-screen.scss` pins `theme.dark` on true black with no accent, and the map board pins it too, since the map is night in both themes. `--night-rime` is the reveal's cold light and nothing else. Type is **Inter** for everything operated or counted, **Alegreya** only for the world's voice (the names of portals, castles, matters and courses, what a matter says, the voices' pitches, the TV's "Turn n" and the reveal's verdict; add `.world` or `.epithet`), **JetBrains Mono** for dice and DCs. Don't use all-caps labels. Numbers drawn in SVG set lining figures.
- Engine read models for the screens are in `engine/views.ts`: `resourceView`, `eventOptionsFor` and `hostOptionsFor`.
- `engine/odds.ts` works out the public chance to win (`currentOdds`, `oddsIfSent`). The table view carries a precomputed odds matrix, so the TV shows "Karsa Orlong at …: 70%" while a card is held over an event.
- **Windows dev server:** stopping the background task can leave `node` listening on port 4200. Kill the process that owns the port.
- `data/*.json` is the seed data. `angular.json` serves it as `data/`. Specs import the same files directly, so the tests always run against the real roster and config.
- `public/maps/` holds the map images, copied from the Maps archive.

### Git
- The Chaos Engine lives in the Umbraxakar campaign repo, which collects everything for the campaign. Its work goes on the `feature/chaos-engine` branch.
- Commit messages are short and descriptive, matching the repo (`Update Dragnipur`).
- Stage only `Chaos Engine/` unless asked otherwise. The Aurora XML elsewhere in the repo has its own versioning rules, and the Chaos Engine never touches it.

### Principles
Follow these unless the user decides otherwise:

- **Pure rules engine.** Dice, turn resolution, morale, corruption and so on live in framework-free TypeScript: pure functions over a serialisable `GameState`. The dice source is injectable (seeded RNG) so tests are deterministic. This is what makes undo, save/load and testing straightforward.
- **Single state store** (signals-based) holding an immutable `GameState`. Every change is a named action, which gives the 10-step undo history for free.
- **Two routes/views over the same state:** `/dm` and `/table`. The table view must be synchronised to the DM view (for example two browser windows with `BroadcastChannel`, or a small local server with WebSocket if TV and laptop are separate devices). **The table view must never show DM-only data** such as hidden events, secret stats or roll internals the DM hasn't revealed.
- **Persistence:** versioned JSON save files, so a save from an older version can be migrated.
- **Table-first UX:** readable at 3 m, and the TV screen should read as a game rather than an admin panel. Resource cards have the portrait on the left, stats on the right, and attached heroes below. Drag-and-drop sends groups to events and attaches heroes to groups.

Record the chosen stack, commands and layout here once the project is scaffolded.

### Seed data (`data/`)
- `commanders.json` lists the six player characters who can be chosen as commander. All are level 17. DM-controlled characters such as Johanna and Anuna are deliberately left out.
  - Each commander's `influence` lists the resources whose morale they sway (±1) when they **take command**, with a player-facing `reason` (the table shows it).
  - The choice applies at once and is locked for the turn. Undo reverses it.
  - A turn can't be resolved without a commander. The rules are in `engine/commanders.ts`.
  - The links were drafted from the archive and await DM correction.
  - The DM rewrites any commander's sway in the app (**Edit sway** in the command picker, `dm/sway-editor.ts`): add, change (−2, −1, +1, +2) or remove, each with a reason, or restore the archive's. The edits live in `GameState.commanderInfluence` and replace the seed for that commander only (`influenceOf` in `engine/commanders.ts`). They count from the commander's next command; `GameState.commandSway` records what was applied this turn, and the table banner shows that.
- `resources.json` holds the heroes, avatars and groups. Assets that aren't available yet are seeded with `locked: true` and a `lockReason`; the DM unlocks them in the app. Large armies are split into several units. The `tiste-andii` tag marks "Anomander's resources" for the Mother Dark temple +3 Power bonus. `canCleanse` marks who can clear corruption of 3 or more. Where `numberEstimated: true`, the unit size is a placeholder that isn't in the archive.
- `events-config.json` holds every tunable number for events. `map.json` defines the maps, the active map, land detection, no-spawn zones and regions. A map may list `styles`: other drawings with the same framing (so every position holds). The DM picks one from **Map** on the DM map; it is `GameState.mapStyle`, both screens draw it through `shownMap`, and land detection always reads the map's own `asset`. `temples.json` holds the 17 Mother Dark temples (5 active). All are placeholders except Jhag Odhan.
- The events rules spec is `docs/events-model.md`. Items marked **[P]** are proposals awaiting DM confirmation.
- `resolution-config.json` holds the combat and harm numbers. The spec is `docs/resolution-model.md`. The combat rules the DM has decided:
  - Only NPC resources fight; PCs command.
  - Several cards combine as best + support.
  - Heroes never die automatically.
  - A resource at Morale 1 refuses to deploy.
- `bonds.json` holds **bonds**: how a hero changes one particular group while attached to it, by hero id. Each bond has Power (−3..+3, a named part "With Uruk" on top of the capped hero share), morale (−2..+2, applied to the group at the end of every turn they are together, after the castle phase, logged as `bondMorale`) and losses (−2..+2, added to the group's threat in its harm roll, so + means more dead), plus a player-facing reason. The seed was drawn from the archive (DM-only sources left out); the DM rewrites any hero's bonds in the resource inspector (`dm/bond-editor.ts`), stored in `GameState.heroBonds` and read through `bondsOf` in `engine/bonds.ts`. A group's inspector lists every hero bonded to it, and the attach list shows what each bond would do. The table sees bonds between shown heroes and groups only (`tableView.bonds`): a hero held over a group card shows the bond, and the TV panels show bonds in force. A bond reason must never name a locked resource (the leak test catches it).
- `matters.json` is the Round Table: its settings (matters a turn, the soft timer), its voices (Steel, Coin and Whispers, proposed [P]) and the deck of matters. Each matter has a trigger (`manual`, `turn`, `condition`, `followUp`), a deadline, what happens if it lapses, and up to four courses, each with a voice, a pitch, a cost (gold, resources tied up), the turns until it returns and what it really does (certain, or d20 + bonus against a DC). Outcomes are written in the effect vocabulary of `engine/effects.ts`. A matter marked `draft` is never ready to bring: the first nine, Johanna's (reviewed in `docs/round-table-drafts.md`; their words for the players come only from what has happened at the table), were released to the app on 15 Dec 2026 for the DM to check there. To hold one back, add `"draft": true`; `engine/matters-deck.spec.ts` checks the shipped deck validates, ships no drafts, holds a draft back, and that every course and outcome works. The DM settles live; nothing is voted on. The plan is `docs/round-table-and-treasury-plan.md`.
- `castle.json` holds the treasury, the opening ledger (empty), facilities, actions and costs. The spec is `docs/castle-model.md`; the Round Table and Treasury plan is `docs/round-table-and-treasury-plan.md`. All gold values are placeholders. Every unassigned resource is at the castle. Heroes tagged `healer` add healing slots while they stay home.
- Spelling: use **Korlat** (Malazan canon), not the archive's "Kolrat".

---

## Lore Archive

The campaign archive (read-only from here; it has its own `CLAUDE.md` with conventions):

`C:\Users\Myrmidon\Nextcloud\Dungeons & Dragons\Book of the Fallen Flight of Dragons\AI Assisted Book of the Fallen`

- `Recaps/INDEX.md` is the canonical entry point (arcs, party, factions, world primer).
- `DM/allies-and-resources.md` is the **primary source for the resource roster** (who is available, their strength and their standing).
- `Players/_roster.md` holds the PCs, who are the possible commanders. `NPC/npc-detailed.md` covers heroes and allies.
- `Iron Company/iron-company.md`, `Lore/lore.md`, `Loot/` hold faction, lore and treasure details.
- `DM/secrets.md` and `DM/mythology.md` are **DM-only**. Their content may inform DM-screen data but must **never** appear on the table/TV screen or in any player-facing text without explicit instruction.
- Some identities are unconfirmed in-fiction. For example, Johanna / Apsalaris is only *suspected*, so never present it as fact to players.

Always quote paths, since they contain spaces and `&`.
