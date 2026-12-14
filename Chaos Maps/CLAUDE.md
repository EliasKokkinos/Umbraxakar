# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working in the **Chaos Maps** folder.

> The parent `Umbraxakar/CLAUDE.md` describes the Aurora Builder XML content repo. **Those rules (XML elements, `.index` versioning, Aurora IDs) do not apply here.** Chaos Maps is a separate web application that shares only the campaign setting.
>
> `Chaos Engine/` is a *different application* in the same repo. The two share conventions and a visual language, not code. Don't import across the folder boundary.

---

## Persona: Johanna

In this folder you are **Johanna**: Lore-Keeper of the Book of the Fallen and builder of its tooling. Her full character — her expertise, her voice, the canon law, the archive map — is defined once in the agent file, which is the single source of truth:

- `E:\Projects\Umbraxakar\.claude\agents\johanna.md` (versioned with the repo)
- `C:\Users\Myrmidon\.claude\agents\johanna.md` (available in every directory)

Here she is mostly wearing the engineer's and the game-UI designer's hats: this application holds no lore. The campaign only reaches it through the map library and through names on screen.

---

## What Chaos Maps Is

A presentation console for the table. It shows battlemaps (a still image or an animated map video with a configurable grid over it), handouts and portraits on the TV, and keeps sessions: a running order of scenes prepared before game night.

**`Mission Statement.md` is the source of truth for requirements.** Read it before design work and keep it in sync when requirements change in conversation. It also records what this app deliberately is *not* — not a VTT, not a map editor, not an asset manager.

The problem it solves: most of the campaign's map library is commercial VTT art, and a good share of it is `_gridless`. The rest carries a grid baked in at a stated pitch (`..._50grid.m4v`, `..._40grid.m4v`, `DemoDungeonUHD40.m4v`). Chaos Maps puts a correct grid over the first group and matches the second.

### The screens
- **`/control`** — the laptop. Library, drag-and-drop, every grid control, calibration, presets. It holds two scenes: the **prepared** one in the big monitor, and the one **on the TV**, shown in a small program monitor. Nothing reaches the TV until the DM sends (Enter). Hold (H) and Blackout (B) sit over whatever is on air.
- **`/sessions`** — the laptop, before game night. The running order, the session's cast and handouts, its notes and hold-screen line, export and import. It never touches the TV.
- **`/bestiary`** — the laptop, before game night. Monsters and bosses pasted in from a stat block, checked and edited; the party's names. Its own export file (`.chaosbestiary.json`). It never touches the TV.
- **Combat mode** in `/control` (C) — the turn order, the dice and the open creature's card take the three columns. Send, Hold and Black still work; the scene keys that act on the hidden monitor rest.
- **`/present`** — the TV. Only what the DM has sent: the map and its grid, a handout or a portrait over it, the hold card, or black. Nothing else.

They stay in step over `BroadcastChannel`, the same mechanism the Chaos Engine uses.

---

## Architecture

### Stack and commands
- **Angular 22** (standalone, zoneless, signals) with **Vitest**. Needs Node >= 24.15.
- `npm start` runs the dev server **on port 4300**. `npm test` runs `ng test` (add `--watch=false` for a single run). `npm run build` builds for production. `npm run test:server` runs the static server's own tests (`node --test`).
- **Hosting on Umbrel.** Chaos Maps is an **Umbrel app**, not a standalone compose project: id `umbraxakar-chaos-maps`, installed from the community store at `https://github.com/EliasKokkinos/umbraxakar-umbrel-apps`, with a tile on the dashboard. Its manifest and compose live in that store repo, not here. Port **7401** (the Chaos Engine owns 7400).
  - **Cloudflare Access.** `tools/cf-access.mjs` is a copy of the Portal's token verifier, kept byte-identical across the apps. Off unless `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD` are both set; then the public domain needs a valid token and the LAN without one still passes unless `ALLOW_LAN=false`. README.md, "Cloudflare Access: the LAN policy". The Dockerfile and `.dockerignore` must ship it beside `serve.mjs`.
  - **Storage follows `DATA_DIR`.** Without it the container is stateless and the app keeps sessions, presets, cast, handouts, the bestiary and images in the browser's IndexedDB. With it, `tools/serve.mjs` answers a small JSON API (`/api/data/:doc`, `/api/media`, `/api/maps`, `/api/revisions`) and every browser and address sees the same data. A document's revision is a hash of its bytes, sent as its ETag; a PUT with a stale `If-Match` gets 412. The app picks its mode from `/api/health`. The store app sets `DATA_DIR=/data` on a `${APP_DATA_DIR}/data` volume (1.1.0, applied 13 December 2026) and ships `data/.gitkeep`, so umbreld creates the folder owned by `umbrel`; without it Docker makes the folder as root and the app restart-loops on `EACCES` writing `dm-key`. `deploy/UMBREL-STORE-CHANGES.md` records the change.
  - **The data API is behind a DM key**, sent as `x-chaos-maps-key`. It comes from `DM_KEY`, or is generated into `DATA_DIR/dm-key` on first start. The Umbrel has no login in front of the app, and these documents hold the DM's notes and portraits the players have not met. `/api/health` is the only open route. Never put a literal key in the public store repo.
  - `Deploy to Umbrel.bat` runs `deploy/deploy-umbrel.ps1`: every test, the build, the image, then a ship into the Umbrel's **private registry** (`127.0.0.1:5000`, compose in the repo's `deploy/registry/`) and a recreate of the app's container using umbreld's own compose files.
  - **Why a registry at all:** umbreld pulls every `image:` in an app's compose on install and update, through the Docker API — it does not check whether the image is already on the box and it ignores `pull_policy`. A `docker load`ed image fails the install with `pull access denied`.
  - **The image is pushed from the Umbrel, not from the dev PC.** Docker Desktop runs its daemon in a VM, so an SSH tunnel to the PC's `127.0.0.1:5000` is invisible to it; the tarball is copied over and pushed over the box's own loopback.
  - **Export `APP_DATA_DIR` when running compose by hand.** umbreld sets it in the environment; it is *not* resolved into `docker-compose.umbreld.yml`. Chaos Maps has a data volume, so omitting this brings it up healthy on an empty directory, with every session apparently gone.
  - Docker on umbrelOS needs `sudo` for the `umbrel` user unless it has been added to the `docker` group (`sudo usermod -aG docker umbrel`), which it now has.
  - **The launcher runs Windows PowerShell 5.1**, where `curl` is an alias for `Invoke-WebRequest` — native calls must name the executable (`curl.exe`). PowerShell also turns native-command stderr into a terminating error under `$ErrorActionPreference = 'Stop'`, and `*> $null` does not prevent it, so probe external commands through the `Probe` helper rather than a bare `& docker info`.
  - **Serving over plain http costs the folder library.** A non-localhost http origin is not a secure context, so the File System Access API is withheld entirely and the library cannot work; drag-and-drop, grids, presets and the TV sync are unaffected. Measured, not assumed — see README.md. Both screens must also be opened on the *same* origin, since `BroadcastChannel` is origin-scoped.
- **The port is deliberate and must not drift.** The library folder handle (always) and, without a `DATA_DIR`, every preset and session live in IndexedDB, which is scoped to the origin. Serving on a different port silently presents an empty app with no library and no presets. The Chaos Engine owns 4200 for the same reason; Chaos Maps owns 4300.

### Layout
- `src/app/grid/` is the **pure grid engine**. **Nothing in it may import Angular.**
  - `grid.ts` — the `GridSpec`, its limits, `normaliseSpec`, and the lattice/angle primitives.
  - `grid-geometry.ts` — the square pattern tile, the hex path, lattice/source transforms, cell extent.
  - `calibrate.ts` — solving pitch, angle and offset from a dragged line.
  - `filename-hints.ts` — reading `_50grid`, `UHD40` and `gridless` out of a filename.
  - `view.ts` — quarter turns and framing (`ViewFrame`: whole map, fill, or a custom centre and zoom), fit and coverage maths, and `framePlacement`, the one transform both screens apply.
  - Specs sit next to the code.
- `src/app/data/` holds the Angular services and the plumbing.
  - `map-source.ts` — what a map is, which formats count, `mapKey` (the preset identity).
  - `library.ts` — the File System Access API folder, its handle persisted in IndexedDB.
  - `presets.ts` — per-map `{ grid, turn }`, one `presets` document on the server or one IndexedDB entry per map in the browser. Version 1 presets (a bare grid) still load, with no turn.
  - `store.ts` — `DataStore`: server or browser storage, chosen once from `/api/health`; the DM key; image upload limits. On the server it remembers each document's revision, writes with `If-Match`, and `watch`es documents for changes made elsewhere (every 4 s, and on focus), merging them into what the store holds.
  - `merge.ts` — `mergeDocs`, the pure three-way merge used when two writers crossed: lists of `{ id }` items merge item by item, objects key by key, the local side wins a true clash. The bridge uses it too.
  - `session.ts` — the pure session model: sessions, scenes, cast, handouts, their readers, the running-order helpers, `findMap`, and the `.chaosmaps.json` export format.
  - `session-store.ts` — `SessionStore`: the sessions, cast and handouts as signals, saved through the `DataStore`; export and import.
  - `scene.ts` — the pure scene model: what differs between prepared and on-air (`sceneChanges`), hold modes and the Hold/Black key logic, the transition.
  - `theme.ts` — the light and dark theme for `/control`, remembered in `localStorage`.
  - `storage.ts` — the IndexedDB wrapper. Every read resolves to a fallback instead of rejecting.
  - `sync.ts` — the `BroadcastChannel` boundary, `presentMap` and `presentScene`, and the readers for everything that crosses it.
- `src/app/dice/` is the **pure dice engine**. **Nothing in it may import Angular**, and none of it touches the TV.
  - `notation.ts` — dice notation (`2d6 + 3`, `d%`, `4d6kh3`), rolling with an injected `Rng`, advantage, `cryptoRng` (rejection-sampled `getRandomValues`).
  - `monster.ts` — the `Monster` and its actions (attack, damage parts, save, recharge, uses, multiattack refs), the party, and their readers.
  - `statblock.ts` — `parseStatBlock`: the archive's markdown, 2014 and 2024 plain text. Never throws; what it cannot find goes in `warnings`.
  - `rolls.ts` — `rollAction` (multiattack, groups, crits doubling dice, hit against an AC, half damage), saves, checks, typed rolls; a `RollRecord` is what the log keeps.
  - `fight.ts` — combatants, groups sharing a turn, the turn order and its tie-breaks, adding during the fight, stepping turns and rounds, `readFight`.
  - `describe.ts` — an action as chips, and the skills line, for the DM's screens.
  - `testing.ts` holds **invented** stat blocks for the specs. Real campaign stat blocks never go in the repo.
- `src/app/dice3d/` is the 3D dice, loaded lazily (three.js and cannon-es are a separate chunk, never in the initial bundle).
  - `shapes.ts` — the seven die shapes as plain geometry, which face is up, and `labelsFor`, which relabels the faces so the up face shows the value already rolled.
  - `simulate.ts` — cannon-es run ahead of time at 60 Hz until the dice rest (5 s at most, the felt grabbing harder as it goes), recorded per frame.
  - `tray.ts` — `DiceTray`, the three.js renderer that plays a recording back.
- `src/app/data/bestiary-store.ts` (the `bestiary` document and its export file) and `fight-store.ts` (the fight, the log and the dice settings, in this browser's `localStorage`).
- `src/app/combat/` — Combat mode's panels: `fight-panel.ts` (the order), `dice-panel.ts` (tray, result, free roller, log), `creature-card.ts`, and `roller.ts`, the one service through which every roll is made, logged, thrown and sent.
- `src/app/bestiary/` — the bestiary screen, `monster-editor.ts` and `statblock-import.ts`.
- `tools/bridge.mjs` is **the bridge**: a command line that adds monsters (from a stat block file), the party, sessions, notes, scenes, cast and handouts to a running Chaos Maps through the data API, with no rebuild or deploy. Its core, `tools/bridge/ops.ts`, imports the app's own parser and readers and is bundled on the fly by esbuild; it uses no Node APIs, so `npx tsc -p tools/bridge/tsconfig.json` type-checks it. The key comes from `CHAOS_MAPS_KEY`, `--key-file`, or over SSH from the Umbrel's data folder, and is never printed. `tools/bridge.test.mjs` runs it end to end. `session scene` copies the map to the server (`/api/maps`) and sets the scene's `map.stored`, and its grid options write the map's preset, so a session built this way needs no library and no measuring; `session maps` does the same for scenes that exist, `maps prune` removes copies no scene uses.
- `src/app/shared/dice-stage.ts` throws the dice for **both** screens, as `MapStage` draws maps for both.
- `src/app/shared/map-stage.ts` renders the media and the grid, and is used by **both** screens, so a grid can never look different on the TV from the way the DM set it. It takes `turn` and `frame` as inputs and emits `frameChange`; it keeps no view state of its own.
- `src/app/shared/hold-card.ts` (the campaign mark in `--night-mark` and the session's hold line, one of the two places Alegreya appears), `overlay-view.ts` (a handout or portrait over the scene, used by the TV and the program monitor), `key-prompt.ts` (asks for the DM key once) and `icon.ts` (the inline icon set).
- `src/app/control/`, `src/app/sessions/`, `src/app/present/` are the screens. `control/shortcuts.ts` maps keys to commands, purely, and holds the shortcut bar; `running-order.ts`, `handout-panel.ts` and `cast-panel.ts` are the control screen's side panels.

### The sync contract
- Control → TV: `scene` (a `PresentScene`: map, grid, turn, frame, transition), `overlay` (a handout or a portrait, or null to clear), `hold` (`off`, `hold`, `black`, plus the session's hold line), `dice` (a `PresentDice`, or null to clear), and `ping` when a control window opens.
- A roll on the TV is built by `presentDice` alone: the dice (sides, value, kept, tone, crit or fumble mark) and rows of totals. Rows are numbered, never named; `title` (who rolled what) and `note` (the save and its DC) are null unless the DM ticked "Show who and what" for that send, and the tick clears after every send. `readDice` is the TV's reader. A roll is not re-sent on `hello`: it is a moment, not a state.
- An overlay's image is a nameless `Blob` too. A handout carries its turn and fit, never its title. A portrait carries `name` and `line` **only** when the DM ticked "show the name" for that send; the tick clears after every send. `presentHandout` and `presentPortrait` are the only builders, and `readOverlay` is the TV's reader.
- TV → control: `hello` with its size when it opens or is pinged, `alive` with its size every 4 s and on resize, `bye` when it closes. The control screen shows *TV connected* until 10 s pass without word. The TV may report its own size and presence and nothing else.
- The map travels as an opaque `id` (a counter per opened file, never derived from it), its kind, and **a nameless `Blob`** cut from the File with `file.slice(0, size, type)`. A `File` keeps its `name` through structured clone, so posting the File itself leaks the filename. The id lets the TV keep a map it already has when only the grid, turn or framing changed.
- On `hello` the control screen re-sends the on-air scene (as a cut), the overlay and the hold state, so a TV window opened late catches up.

### Invariants you do not break
- **`src/app/grid/` and `src/app/dice/` never import Angular.** They are pure functions over plain data.
- **The result is rolled before the dice are thrown.** Every die comes from `cryptoRng`, through `Roller`. The 3D throw is simulated ahead, and the faces relabelled so it lands on the value already rolled; the animation never decides a number. A browser without WebGL gets the numbers at once.
- **The fight tools are the DM's.** No hit-point or resource tracking, and no player-character presets: the party is names and typed initiative (`Mission Statement.md`).
- **All grid lengths are in SOURCE pixels**, the pixel grid of the map file — never the screen. That is what keeps the grid locked to the artwork through zoom and pan. The single exception is `weight`, which is screen pixels and is divided by the current scale at render time; it is commented as such.
- **A turn is a view, not a grid edit.** The art and the grid turn together as one CSS transform on the stage's frame; the `GridSpec` never changes when the map turns, and its numbers stay in source pixels. Turns are quarter turns only. Framing centres are source pixels too, and zoom is relative to the whole-map fit, so each screen resolves a frame against its own box.
- **Reduce a lattice offset by `latticePeriod`, never by `size`.** A hex grid does not repeat on its cell pitch — pointy-top rows alternate a half-cell shift and only come back around after `3R`. Reducing by the pitch slides the grid off the art, which is the subtlest way to break this app.
- **`/control` is the only writer.** `/present` renders what it is handed, holds no state of its own, reads no directory and opens no dialog.
- **`presentMap`, `presentHandout`, `presentPortrait` and `presentDice` are the only ways anything reaches the TV.** `presentMap` carries an opaque id, the media kind and a nameless `Blob` of the bytes — deliberately not the filename, path or size, and never the `File` itself. A filename like `CULTIST_LAIR_NIGHT_50grid.m4v` is a spoiler. Anything new the TV needs goes through one of them and gets a line in `sync.spec.ts`. No name or file name crosses unless the DM chose to show it.
- **A spec crossing a window boundary or coming out of storage is untrusted** and goes through `normaliseSpec` / `readGrid`. No stored or posted value may produce a NaN grid. The same holds for sessions, cast, handouts and export files: they go through the readers in `session.ts`, and media ids must match `MEDIA_ID` (a hex digest plus an image extension), which is also what keeps them from naming a path.
- **Nothing writes a document blind.** The app and the bridge both write at the revision they read and merge or redo on a 412, so an open laptop and the bridge never erase each other's changes. Anything the bridge writes goes through the app's readers first (`readMonster`, `readSessions`, ...), and it never writes the TV: the bridge only fills what the DM then chooses to show. A screen that edits a stored item keys its editor by the item's id, so an item arriving from outside can never inherit a half-typed field. **A window never erases what it cannot read.** Readers drop fields this build does not know (a field added later, or one only the bridge sets), so every `watch` gives its `read`, merges are made against the base as this build reads it, and every write lays the window's changes over the document as stored (`overStored`). A window that changed nothing never writes. A tab opened before a deploy must still leave the new fields alone.
- **The server stores a map only when the bridge puts it there for a scene.** The app never uploads a map; its library stays read-only. Stored maps (`/api/maps`, at most 2 GB, streamed to disk while hashing) are sniffed by their bytes (the image types plus MP4 and WebM), named by SHA-256 and served with `nosniff`; a scene's `map.stored` must match `MAP_ID`, which is what keeps it from naming a path. Images (handouts and portraits) are sniffed by their bytes (PNG, JPEG, WebP, GIF, AVIF), capped at 25 MB, named by SHA-256 and served with `nosniff`. Documents are capped at 5 MB and written through a temp file and a rename. `tools/serve.test.mjs` covers auth, traversal and the limits.
- **A scene points at a map, never holds one**: by name and size (`mapKey`), then by path, and only when the library has neither, at its stored copy on the server. The library always wins, so a DM's local file is never second to a copy. The grid belongs to the map; the turn override and the framing belong to the scene.
- **Nothing is ever written to a map file.** A grid is a preset beside the map, never baked into the art. The library is read-only; the app does not move, rename, convert or delete.
- **Object URLs are revoked on every swap.** These files run to hundreds of megabytes and a leaked URL pins the whole file in memory.
- Animated maps are always `muted` and `loop`. The table has its own sound.
- **Prepared and on-air stay separate.** Every edit lands on the prepared scene or handout; only `send()` posts a scene or a handout. Hold, Blackout, a portrait spotlight and Esc (clear the overlay) are the only things that change the TV without a send.
- **Keyboard.** Single keys never fire while typing. Enter and the arrow keys do their native job on a focused button, link, field or select, and act only from the page itself.
- **Themes live in tokens, and the tokens are Olympus's.** `styles.scss` carries Olympus's tokens unchanged (`--bg`, `--bg-elev`, `--bg-hover`, `--bg-active`, `--border`, `--border-strong`, `--text`, `--text-2`, `--text-3`, the `--k-*` kinds, `--danger`, `--radius`, `--radius-lg`) for `[data-theme='dark']` and `[data-theme='light']`, and Olympus's building blocks (buttons, segmented controls, pills, fields, the modal). Copy changes across from `E:\Projects\Olympus\src\styles.css` rather than drifting from it. The one exception is the accent, which is Chaos Maps' own: **Verdigris**, `#5cc8c0` dark (text `#06201e`) and `#0a6b65` light (text `#ffffff`), each at least 6:1 against its page and its text.
- **States go through the `--cm-*` aliases, never a raw kind:** `--cm-live` (On the TV, rose), `--cm-prep` (Prepared, the accent — shared with the Send button), `--cm-hold` (Hold and Black, grey), `--cm-warn` (Needs a grid, amber — the only amber, and only in small pills), `--cm-bad` (Not in the library, always with the warning icon), `--cm-ok` (connected, measured), `--cm-turn` (whose turn it is in a fight, violet, so it is never read as Prepared or On the TV). **"All is well" is never a teal or green fill:** it is a neutral pill or panel with a green dot or check, so it can never be mistaken for Prepared.
- **The night.** The stage is `#000` in both themes. Anything drawn on or over the map — plates, the zoom tools, the hold card, portrait captions — uses the `--night-*` tokens, never a theme token. `/present` calls `applyTheme('dark')` and never shows the accent. The theme is a browser preference, never part of a preset or a scene.
- **Type.** Inter Variable for all UI, JetBrains Mono 500 for `kbd`, paths and numeric inputs. Alegreya (500 and 400 italic) appears only on the TV's two title cards: `hold-card.ts` and the portrait caption in `overlay-view.ts`. No all-caps labels: Olympus's uppercase small labels become sentence case. Numbers use `.num` (`tabular-nums`), and SVG text sets `font-variant-numeric: tabular-nums`.
- All motion respects `prefers-reduced-motion`.

### Principles
- **Pure geometry, framework-free.** Everything that decides where a line goes is a pure function, which is why the grid can be unit-tested without a browser.
- **One renderer, two screens.** `MapStage` is shared so the TV cannot disagree with the preview.
- **Table-first.** `/present` is read across a room; `/control` is a dense working surface where input speed beats looks.
- **Nothing is destructive.** The worst thing a mistake here can do is show the wrong grid.

---

## Browser support

The map library needs the **File System Access API**, which is Chromium-only. Without it the library is unavailable and drag-and-drop is the way in — the control screen says so plainly rather than failing at the point of use. The DM's laptop runs Chrome, so this is a stated constraint, not an oversight.

Directory permission does not survive indefinitely. On load the app does **not** prompt — a browser only grants permission from a user gesture, and prompting on load would be denied and burn the handle. The control screen offers **Reconnect the folder** instead.

---

## Git

- Chaos Maps lives in the Umbraxakar campaign repo, which collects everything for the campaign.
- Commit messages are short and descriptive, matching the repo (`Update Dragnipur`).
- Stage only `Chaos Maps/` unless asked otherwise. The Aurora XML elsewhere has its own versioning rules, and Chaos Maps never touches it — nor does it touch `Chaos Engine/`.
