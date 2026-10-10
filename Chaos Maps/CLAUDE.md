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

A battlemap presenter for the table. It loads a still image or an animated map video, shows it on the TV, and lays a configurable grid over it.

**`Mission Statement.md` is the source of truth for requirements.** Read it before design work and keep it in sync when requirements change in conversation. It also records what this app deliberately is *not* — not a VTT, not a map editor, not an asset manager.

The problem it solves: most of the campaign's map library is commercial VTT art, and a good share of it is `_gridless`. The rest carries a grid baked in at a stated pitch (`..._50grid.m4v`, `..._40grid.m4v`, `DemoDungeonUHD40.m4v`). Chaos Maps puts a correct grid over the first group and matches the second.

### The two screens
- **`/control`** — the laptop. Library, drag-and-drop, every grid control, calibration, presets.
- **`/present`** — the TV. The map and the grid. Nothing else.

They stay in step over `BroadcastChannel`, the same mechanism the Chaos Engine uses.

---

## Architecture

### Stack and commands
- **Angular 22** (standalone, zoneless, signals) with **Vitest**. Needs Node >= 24.15.
- `npm start` runs the dev server **on port 4300**. `npm test` runs `ng test` (add `--watch=false` for a single run). `npm run build` builds for production. `npm run test:server` runs the static server's own tests (`node --test`).
- **Hosting on Umbrel.** Chaos Maps is an **Umbrel app**, not a standalone compose project: id `umbraxakar-chaos-maps`, installed from the community store at `https://github.com/EliasKokkinos/umbraxakar-umbrel-apps`, with a tile on the dashboard. Its manifest and compose live in that store repo, not here. Port **7401** (the Chaos Engine owns 7400). The container is **stateless** — no `DATA_DIR`, no volume — because every preset lives in the browser.
  - `Deploy to Umbrel.bat` runs `deploy/deploy-umbrel.ps1`: every test, the build, the image, then a ship into the Umbrel's **private registry** (`127.0.0.1:5000`, compose in the repo's `deploy/registry/`) and a recreate of the app's container using umbreld's own compose files.
  - **Why a registry at all:** umbreld pulls every `image:` in an app's compose on install and update, through the Docker API — it does not check whether the image is already on the box and it ignores `pull_policy`. A `docker load`ed image fails the install with `pull access denied`.
  - **The image is pushed from the Umbrel, not from the dev PC.** Docker Desktop runs its daemon in a VM, so an SSH tunnel to the PC's `127.0.0.1:5000` is invisible to it; the tarball is copied over and pushed over the box's own loopback.
  - **Export `APP_DATA_DIR` when running compose by hand.** umbreld sets it in the environment; it is *not* resolved into `docker-compose.umbreld.yml`. Chaos Maps has no volume today, but an app that gains one and omits this comes up healthy on an empty directory.
  - Docker on umbrelOS needs `sudo` for the `umbrel` user unless it has been added to the `docker` group (`sudo usermod -aG docker umbrel`), which it now has.
  - **The launcher runs Windows PowerShell 5.1**, where `curl` is an alias for `Invoke-WebRequest` — native calls must name the executable (`curl.exe`). PowerShell also turns native-command stderr into a terminating error under `$ErrorActionPreference = 'Stop'`, and `*> $null` does not prevent it, so probe external commands through the `Probe` helper rather than a bare `& docker info`.
  - **Serving over plain http costs the folder library.** A non-localhost http origin is not a secure context, so the File System Access API is withheld entirely and the library cannot work; drag-and-drop, grids, presets and the TV sync are unaffected. Measured, not assumed — see README.md. Both screens must also be opened on the *same* origin, since `BroadcastChannel` is origin-scoped.
- **The port is deliberate and must not drift.** The library folder handle and every grid preset live in IndexedDB, which is scoped to the origin. Serving on a different port silently presents an empty app with no library and no presets. The Chaos Engine owns 4200 for the same reason; Chaos Maps owns 4300.

### Layout
- `src/app/grid/` is the **pure grid engine**. **Nothing in it may import Angular.**
  - `grid.ts` — the `GridSpec`, its limits, `normaliseSpec`, and the lattice/angle primitives.
  - `grid-geometry.ts` — the square pattern tile, the hex path, lattice/source transforms, cell extent.
  - `calibrate.ts` — solving pitch, angle and offset from a dragged line.
  - `filename-hints.ts` — reading `_50grid`, `UHD40` and `gridless` out of a filename.
  - Specs sit next to the code.
- `src/app/data/` holds the Angular services and the plumbing.
  - `map-source.ts` — what a map is, which formats count, `mapKey` (the preset identity).
  - `library.ts` — the File System Access API folder, its handle persisted in IndexedDB.
  - `presets.ts` — per-map grids.
  - `storage.ts` — the IndexedDB wrapper. Every read resolves to a fallback instead of rejecting.
  - `sync.ts` — the `BroadcastChannel` boundary, and `presentMap`.
- `src/app/shared/map-stage.ts` renders the media and the grid, and is used by **both** screens, so a grid can never look different on the TV from the way the DM set it.
- `src/app/control/`, `src/app/present/` are the two screens.

### Invariants you do not break
- **`src/app/grid/` never imports Angular.** It is pure functions over plain data.
- **All grid lengths are in SOURCE pixels**, the pixel grid of the map file — never the screen. That is what keeps the grid locked to the artwork through zoom and pan. The single exception is `weight`, which is screen pixels and is divided by the current scale at render time; it is commented as such.
- **Reduce a lattice offset by `latticePeriod`, never by `size`.** A hex grid does not repeat on its cell pitch — pointy-top rows alternate a half-cell shift and only come back around after `3R`. Reducing by the pitch slides the grid off the art, which is the subtlest way to break this app.
- **`/control` is the only writer.** `/present` renders what it is handed, holds no state of its own, reads no directory and opens no dialog.
- **`presentMap` is the only way a map reaches the TV**, and it carries the media kind and the bytes — deliberately not the filename, path or size. A filename like `CULTIST_LAIR_NIGHT_50grid.m4v` is a spoiler. Anything new the TV needs goes through `presentMap` and gets a line in `sync.spec.ts`.
- **A spec crossing a window boundary or coming out of storage is untrusted** and goes through `normaliseSpec` / `readGrid`. No stored or posted value may produce a NaN grid.
- **Nothing is ever written to a map file.** A grid is a preset beside the map, never baked into the art. The library is read-only; the app does not move, rename, convert or delete.
- **Object URLs are revoked on every swap.** These files run to hundreds of megabytes and a leaked URL pins the whole file in memory.
- Animated maps are always `muted` and `loop`. The table has its own sound.
- No all-caps labels. Numbers use `.num` (`lining-nums`), and SVG text sets `lining-nums`, because Alegreya's old-style digits never sit centred.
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
