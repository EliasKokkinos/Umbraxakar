# Chaos Maps: audit and plan for the next version

*Johanna, 13 December 2026. This is a design pass. Nothing under `src/` was changed. The audit comes from reading all of `src/app/` plus `CLAUDE.md`, `Mission Statement.md` and `README.md`. I also loaded the live instance at `http://umbrel.local:7401/control` and `/present` in headless Edge: health reports `{"storage":"browser"}`, and the renders are in `live/`. The mockups answering this audit are beside this file: `control-dark.html`, `control-light.html`, `sessions.html` and `present-states.html`, each with a PNG render made in headless Edge.*

The mockups are self-contained. Alegreya and Alegreya Sans are embedded from the app's own `@fontsource` packages, and all the art is original SVG drawn for the purpose: placeholder battlemaps, portraits and handouts. In `control-*.html` the bar's sun or moon button switches theme, and the Maps / Handouts / Cast tabs switch the workspace between its three modes.

---

## Verdict

The grid engine is very good. `grid/` is pure, tested and careful: it reduces offsets by lattice period, keeps strokes in screen pixels, and calibrates in source pixels. None of that needs to change. What the app lacks is everything around the grid that a DM needs while six people watch the TV:

- **No staging.** Every action goes live the moment it happens.
- **No framing.** The TV always shows the whole map, fitted to the screen.
- **No memory beyond one origin.** Saved work only exists at the one address and in the one browser it was made in.
- **No library at the table.** When hosted, as it is on game night, the folder library does not work at all.

The DM's requests (rotation, sessions, gallery, portraits, themes) fit cleanly on top of the engine if two things change first: the app gains a **prepared / on-the-TV split**, and saved work moves to **one store that every address can see**.

---

## 1. What exists today

| Area | What it does | Where |
|---|---|---|
| Library | A File System Access folder, with its handle kept in IndexedDB. Scans 5 folders deep, up to 3000 files. Filter by path. | `data/library.ts` |
| Loading | Drop a file or a folder, or use the file picker. Folder drop works where Chrome policy blocks the picker. | `control-screen.ts` `onDrop`, `onPick` |
| Grid | Square, plus hex point-up and flat-up. Pitch, offset, angle (±45° square, ±30° hex), colour, opacity, weight, and a heavier line every N cells (square only). | `grid/grid.ts`, `control-screen.html` |
| Calibration | Drag across counted cells; pitch, angle and offset are solved together. | `grid/calibrate.ts`, `shared/map-stage.ts` |
| Filename hints | `_50grid`, `UHD40` and `gridless` suggest a starting grid; the DM confirms it. | `grid/filename-hints.ts` |
| Presets | One grid per map, keyed on `name:size`, stored in IndexedDB. | `data/presets.ts`, `map-source.ts` `mapKey` |
| Preview | Zoom and pan on the laptop. One renderer is shared by both screens. | `shared/map-stage.ts` |
| TV | Three states: map and grid, blackout, or a bare "Chaos Maps" waiting screen. | `present/` |
| Sync | `BroadcastChannel`. A TV window says hello and the control window republishes everything. `presentMap` strips the filename. | `data/sync.ts`, `sync.spec.ts` |
| Hosting | Umbrel app on port 7401, stateless, with a private registry. | `Dockerfile`, `deploy/`, `tools/serve.mjs` |

## 2. What is weak

### Critical

1. **Everything goes live instantly, so the table watches the DM work.**
   - `load()` posts `show` the moment a map is clicked (`control-screen.ts:214`).
   - Every grid change posts on the same tick through an `effect` (`control-screen.ts:114`).
   - So browsing the library, opening the wrong map, or calibrating all happen on the TV. Today the only protection is remembering to press blackout first.
2. **The TV cannot be framed.**
   - Zoom and pan are local signals inside `MapStage` (`map-stage.ts:74–75`) and are never sent. The TV always shows the whole map, letterboxed.
   - On a 16:9 TV, a tall map such as a cathedral nave uses about 35% of the screen.
   - A 4K dungeon cannot be cropped to the room the party is standing in.
3. **The library does not work when the app is hosted, which is how it is played.**
   - On `http://umbrel.local:7401` the origin is not a secure context, so `FileSystemDirectoryHandle` is withheld. The control screen then says *"This browser cannot read a folder"* (`control-screen.html:34`).
   - That is the wrong diagnosis. The browser is fine; the address is the problem. The message should say so and point at the fix (HTTPS).
   - Every map at the table currently has to be dragged in by hand. A "resumable session" means little until this is fixed.

### Major

4. **Saved work is split by address.**
   - IndexedDB belongs to one origin. Presets made at `umbrel.local:7401` are invisible at `100.78.163.65:7401` (Tailscale) and at `localhost:4300` (dev).
   - That is three addresses and three separate sets of grids, with no export to reconcile them. Clearing site data loses months of alignment work.
5. **The last map does not come back after a reload.**
   - The Mission Statement requires that *"the library, the last map and every preset come back"*. Nothing records the last map.
6. **The thumbnails the Mission Statement promises were never built.**
   - `STORE_THUMBS` exists (`storage.ts:19`) and nothing writes to it.
   - The library is a text list of vendor filenames in capitals (`ROCK_CUT_TEMPLE_ENTRANCE_DAY_40grid`), which is slow to scan and reads as shouting.
7. **The control window cannot tell whether a TV is listening.**
   - The Chaos Engine has a `connected` signal. Chaos Maps sends into the void, and a closed TV window looks the same as a working one.
8. **No keyboard path.**
   - Blackout, the most urgent control in the app, is a mouse target in the top bar. There are no shortcuts anywhere.

### Moderate

9. **The `File` crosses to the TV still carrying its name.**
   - `presentMap` drops the name *field*, but `File.name` travels with the object. `sync.spec.ts` acknowledges this.
   - It is harmless while the TV renders only maps. It matters once portraits (`Apollyon - Son of the Morning.jpg`) and handouts cross the same boundary.
   - Fix: send `file.slice(0, file.size, file.type)`. That is a nameless `Blob` over the same bytes, with no copy.
10. **"Forget this map's grid" is one click, with no confirmation and no undo** (`control-screen.ts:267`). It is the one destructive action in the app.
11. **Every slider tick writes to IndexedDB** (`update` → `persist`, `control-screen.ts:219`). It works, but the writes should be debounced, and they will need to be once presets go to a server.
12. **Small type.**
    - Hints are 0.8 rem of a 15 px base, which is 12 px in grey.
    - The Codex audit set a 14 px floor for anything that is read, and I carry that into these drafts.

### Minor

- The scan reads each file's size one file at a time with `getFile()` (`library.ts:202`). That is fine at 400 files and slow at 3000.
- Video maps cannot be paused, which is useful for a "freeze" moment or to save a laptop's battery.
- The waiting screen says "Chaos Maps" on the TV: harmless, but it is chrome on a screen that should carry none.

---

## 3. Feature list

Effort: **S** is up to half a day, **M** one to two days, **L** three to five days, counting tests. Ranked within each tier by value at the table.

### Must (the next version)

| # | Feature | Why | Effort |
|---|---|---|---|
| M1 | **Prepared and On the TV** (preview before send) | The single biggest fix. The DM prepares out of sight and presses Enter to send. A small program monitor shows what the TV is showing right now. Grid tweaks to the map already on air wait for Send unless "live grid" is switched on. | M |
| M2 | **Hold and blackout as first-class states, with keys** (`H`, `B`) | Today's blackout plus a hold card (campaign mark and an optional line). A new TV window starts on hold. | S |
| M3 | **Framing sent to the TV** (zoom and pan focus) | Drag and zoom inside the prepared monitor, which is drawn at the TV's own aspect ratio. The frame goes out with the scene. | M |
| M4 | **Quarter turns** (`R`) | Turn art and grid together in 90° steps. Turned, a tall map fills 90% of a 16:9 TV instead of 35%. See §4.1. | M |
| M5 | **Sessions** | A running order of scenes plus the session's cast, handouts, notes and hold line, resumed where it stopped. See §4.2. | L |
| M6 | **Storage on the Umbrel, with export and import** | One store for sessions, presets and images, seen from every address and browser. A file export as the backup. See §4.3. | M |
| M7 | **Handouts (the gallery)** | Images the DM adds to a session and sends full screen, with fit, turn, framing and an optional caption. | M |
| M8 | **Portrait spotlight** (`P`) | Full screen or beside the map. The name is hidden by default on every send, and shown only by choice, with the wording editable. `Esc` clears it. | M |
| M9 | **Keyboard shortcuts** | `Enter` send · `B` black · `H` hold · `←` `→` scenes · `1`–`9` prepare a scene · `R` turn · `F` whole map · `G` grid · `M` measure · `P` spotlight · `Esc` clear the overlay · `/` search · `Ctrl` `Z` undo. All of them do nothing while a text field has focus. | S |
| M10 | **Light and dark themes on `/control`** | Chosen per browser (localStorage), following the OS on first run. `/present` is always dark. See §4.5. | S |
| M11 | **TV status and the right message when hosted** | A "TV connected 1920 × 1080" pill fed by the hello message. Replace "This browser cannot read a folder" with the real cause and the fix. | S |
| M12 | **A secure origin for the Umbrel** | Without it, sessions cannot open their maps at the table. There is an untracked `deploy/umbrel-local-ca.crt` in the repo, which suggests HTTPS for `umbrel.local` is already in progress. `tailscale serve` is the alternative. This is setup work, not app code. | S–M (setup) |

### Should

| # | Feature | Why | Effort |
|---|---|---|---|
| S1 | **Library thumbnails and readable names** | Already promised by the Mission Statement. Generate them lazily into the thumbnail store. Show "Rock cut temple entrance, day" and keep the filename on hover and in the inspector. | M |
| S2 | **Search, tags and filters** | Animated or still, has a grid or needs one, used recently, and DM tags such as `#underground`. Tags are stored beside presets and never in the files. | M |
| S3 | **Preload the next scene on the TV** | A UHD video can take seconds to report its size. Send the bytes ahead to a hidden element so the cut is instant ("Ready on the TV, preloaded"). Hidden is not displayed, so the no-spoiler rule holds. | M |
| S4 | **Day and night variants** | `…_DAY_40grid` / `…_NIGHT_40grid` are the same art at the same size. Offer the pair, share the grid preset, and switch while keeping the frame. | M |
| S5 | **Undo for grid edits and "forget"** | Makes the one destructive action safe. | S |
| S6 | **Fade or cut transitions** | A short crossfade on send; a cut under reduced motion. | S |
| S7 | **Ping** (`Alt`-click) | A ring that pulses on the TV for three seconds at a point in source pixels, to say "the door is here". It is stored nowhere. Borderline on the not-a-VTT line; see the decisions. | S |
| S8 | **Pause an animated map** | A freeze moment, and battery. | S |
| S9 | **Scene and session notes** | DM-only text beside the scene. It never crosses the boundary. | S |
| S10 | **Codex cast import** | Fill the cast from a Codex export rather than one portrait at a time. See §4.4. | M |

### Later, or out

| Item | Recommendation |
|---|---|
| Rulers and 5e templates | Later. The Mission Statement already defers them, and that still holds. |
| Cropping a handout (stored as a rectangle, never baked into the image) | Later. Framing covers most of the need. |
| Free-angle rotation of the view | Out. See §4.1. |
| Fog of war, reveal masks, tokens, initiative, dice | **Out.** VTT territory. The Mission Statement should keep saying so. |
| Music or ambient sound | Out. The table has its own. |
| A separate TV device over the network | Out for now. It needs a relay server and the maps served from the Umbrel: hundreds of MB per scene over Wi-Fi, and the library moved onto the box. It is a different product. |
| Live link to the Chaos Engine | Out. They are separate apps with separate TV windows. |

---

## 4. Architecture notes

### 4.1 Rotation

There are **two rotations, and they must not be merged.**

- **Grid angle** (today's `GridSpec.angle`, ±45°): the grid relative to the art, for scans that are not square to the frame. It stays as it is.
- **View turn** (new): art and grid turn together relative to the screen, in **quarter turns only** (`0 | 90 | 180 | 270`).

How the turn works:

- **Where it lives.** It is *not* a `GridSpec` field. It is a CSS transform on `MapStage`'s `.frame`, the element that already holds both the media and the SVG. Because both turn as one, the grid cannot slide off the art, and **every grid length stays in source pixels**: the grid's numbers and its preset do not change.
- **Fit.** `fitted()` swaps the natural width and height for 90° and 270°: `scale = min(box.w / n.h, box.h / n.w)`.
- **Calibration** keeps working. `toSource()` reads `getScreenCTM()`, which includes CSS transforms, so a drag on a turned map still lands in source pixels. It needs one spec with a turned fixture.
- **Hex grids.** A point-up hex grid turned 90° *looks* flat-up on screen. Do not "correct" the shape: it is still point-up in the source frame, which is the frame that matters.
- **Framing** is stored as a centre in source pixels plus a zoom factor relative to "whole map", so it survives a turn.
- **Presets.** The map preset gains a default turn, because a tall map wants it every time it is shown. A scene may override it.
  - The record becomes `{ v: 2, grid, turn, tags }`.
  - `readPreset` accepts the old bare `GridSpec`: anything with a `shape` key is v1.
  - All of it goes through normalising readers, like `normaliseSpec` today.
- **Hint.** When the map's aspect and the TV's disagree (tall map, wide TV), the inspector suggests a quarter turn. It is a hint the DM confirms, never automatic, in the same spirit as the filename hints.
- **Why not free angles.** A rotated rectangle letterboxes on all four sides and wastes more screen than it saves. The art is resampled and softens. A small skew is already covered by the grid angle.

### 4.2 Sessions: what a session is

```ts
interface Session {
  id: string; name: string; date?: string;          // the real-world session date
  createdAt: string; updatedAt: string; lastOpenedAt?: string; archived?: boolean;
  scenes: Scene[];                                   // the running order
  cast: string[]; handouts: string[];                // ids into the shared stores
  notes: string; holdLine?: string;
  resume: { sceneId?: string };                      // where "Resume" lands, prepared, never sent
}
interface Scene {
  id: string; title: string;                         // DM-only, never sent
  map: { key: string; path: string; name: string; size: number; kind: MapKind }; // a reference, never a copy
  turn?: 0 | 90 | 180 | 270;                         // overrides the map preset's default
  frame?: { cx: number; cy: number; zoom: number } | 'whole' | 'fill';
  notes?: string;
}
interface CastMember { id: string; name: string; line?: string; images: string[]; source: 'codex' | 'manual'; codexId?: string }
interface Handout   { id: string; title: string; image: string; caption?: string }
```

The rules that go with the model:

- **The grid belongs to the map; the framing belongs to the scene.** Align a map once and every scene that uses it inherits the grid, which keeps today's "aligning is done once" principle.
- **A scene points at a map by `mapKey` plus its path.**
  - On resume it is resolved against the library, by key first, then by path.
  - A miss shows *"Not in the library. Find it"* and the DM drags the file in. Nothing fails silently.
- **Resuming never sends anything.** It opens `/control` with the resume scene prepared and the TV on hold.

### 4.3 Storage: recommendation

**Recommended: a small data volume on the Umbrel, as the Chaos Engine already has, plus a file export.**

| | Browser only (IndexedDB) | **Umbrel volume (recommended)** |
|---|---|---|
| Seen from umbrel.local, the Tailscale IP and other browsers | No: each origin is a silo (§2, item 4) | **Yes** |
| Survives clearing site data or a new laptop | No | **Yes**, and it backs up with the Umbrel |
| Prepare on the PC, play on the laptop | No | **Yes** |
| Container stays stateless | Yes | No: `DATA_DIR` plus `${APP_DATA_DIR}/data:/data` |
| Precedent | Today's Chaos Maps | `Chaos Engine/tools/serve.mjs` already does exactly this |

What lives where:

- **On the Umbrel** (`/data`):
  - `sessions/*.json`
  - `presets.json` (grid, turn and tags, keyed by `mapKey`)
  - `cast.json`, `handouts.json`
  - `media/` holding portraits and handouts. Files are named by SHA-256, accept images only, and are capped at about 25 MB each. Handouts and portraits are a few MB each, which is why copying them is reasonable.
  - Small REST routes in `tools/serve.mjs`, with writes going through a temp file and a rename.
- **In the browser:**
  - The library folder handle. It is a structured-clone value and cannot leave the browser.
  - Display preferences: the theme.
  - A write-through cache, so a dropped connection mid-scene does not stop the table.
- **Never:** map files. They stay in the DM's folder, read-only.
- **Export and import:** one `.chaosmaps.json` holding sessions, presets, cast and handouts, with images embedded as data URLs (optional). It serves as the backup, the migration path from today's IndexedDB presets, and the way to work on `localhost:4300` with no server.
- **Security.** The Umbrel sits on the LAN and the tailnet with no login (`PROXY_AUTH_ADD: "false"`).
  - A read API would serve the DM's scene notes and unrevealed portraits to anyone who guesses the URL, players on the tailnet included.
  - I recommend a **DM key**: a random token generated into `/data` on first run, entered once per browser and sent as a header on every API call. The TV never needs it.
  - The Chaos Engine accepts this risk today; Chaos Maps would be storing more spoiler-shaped content. This is a decision for the DM.

### 4.4 Where NPC portraits come from

Today's facts:

- The Codex knows every NPC and has a curated portrait map (`Codex/src/app/dossier/portraits.ts`, 85 images in `public/portraits/`).
- But the **Umbrel Codex is the player edition**: `deploy-umbrel.ps1` refuses anything else, so it holds only NPCs the party has met.
- Fetching from `umbrel.local:7402` therefore gives the wrong set for a reveal, and needs CORS besides.

Proposed flow, file-based, with no code crossing folders:

1. **The Codex gains `npm run export:cast`.** It runs on the PC from the DM payload and writes a folder: `codex-cast.json` (`id`, `name`, `aliases`, `epithet`, `met`, image file names, a `dmOnly` flag per image) plus the images.
2. **Chaos Maps imports that folder** by drag and drop.
   - The importer uses `webkitGetAsEntry()`, which works on an insecure origin, unlike `getAsFileSystemHandle()`.
   - The images are copied into the Umbrel media store.
3. **Manual adds are always possible.** Drop any image, type a name.
4. **Safeguards** carried from the Codex:
   - An image flagged `dmOnly` there (today, one Johanna picture) is marked with a lock in the cast and needs a second press to send.
   - `met` is shown to the DM as a hint and never decides the nameplate.

What crosses to the TV is `presentSpotlight(member, choice)`. It carries the image as a nameless `Blob`, the layout, and a `name` / `line` **only when the DM chose Shown**, using the DM's edited wording. Each of these gets a line in the leak test.

### 4.5 Theming

- **Tokens become semantic** (`--cm-surface`, `--cm-ink`, `--cm-rule-strong`, `--cm-accent`, `--cm-live`…), set once per theme under `[data-theme]` on `<html>`. The full set is in the drafts.
  - **Night** is today's war table, unchanged in hue.
  - **Day** is the Codex's "same room by day": grey paper, slate ink, brass darkened to `#7a5a19`, so the sibling apps stay one system.
  - Each new token maps to an old one: `--cm-slate`→`--cm-surface`, `--cm-iron`→`--cm-surface-2`, `--cm-bone`→`--cm-ink`, `--cm-ash`→`--cm-ink-dim`, `--cm-brass`→`--cm-accent`.
- **New: `--cm-rule-strong`** gives control borders at least 3:1 (WCAG 1.4.11), which today's `--cm-rule` does not.
- **New: `--cm-live`**, the broadcast "on air" tally colour. Red for live is a convention every DM already reads. It is kept separate from the error colour so the two can be tuned apart.
- **The stage is black in both themes.** The prepared and program monitors are the TV in miniature, and the grid colour has to be judged against what the TV will show.
- **`/present` is always dark and takes no theme.**
  - It is read across a dim room, and a pale screen floods the table with light.
  - Letterboxing must vanish into the bezel, as `map-stage.scss` already argues.
  - The DM's theme is about laptop glare and has nothing to do with the room.
  - Syncing the theme across windows would also add a message to the boundary for no gain.
- **Type.** Alegreya and Alegreya Sans, as now. The drafts set a 14 px floor for read text on `/control` (today's hints are 12 px). The TV's type is sized in screen heights, so a name is about a tenth of the screen tall.

### 4.6 The sync contract, as it would change

| Message | Carries | Never carries |
|---|---|---|
| `scene` (replaces `show` + `grid`) | the map as a nameless `Blob`, kind, grid, turn, frame, transition | title, filename, path, size, notes |
| `overlay` | `portrait` or `handout`: image `Blob`, layout or fit, and `name` / `line` / `caption` only if shown | Codex data, filenames, unshown names |
| `hold` | `off` / `black` / `card`, plus an optional hold line | the next scene |
| `preload` | a map `Blob`, kept hidden until a `scene` names it | anything displayed |
| `ping` | one point in source pixels | anything stored |
| `hello` (TV → control) | the TV window's size, for the status pill and the prepared monitor's aspect | anything else; the TV still asks for nothing |

`/control` remains the only writer, and `/present` still holds no state of its own.

---

## 5. Proposed Mission Statement changes

These are for the DM to approve; `Mission Statement.md` has not been edited.

**Purpose.** Replace the first paragraph with:

> A presentation console for the *Book of the Fallen* table. It shows battlemaps (a still image or an animated map video, with a grid the DM can shape and align to the artwork) and the other things a DM puts in front of the players mid-session: a handout, a portrait of someone they have just met, a hold screen between scenes. Sessions are prepared in advance as a running order of scenes and resumed at the table.

**What it is not.**

- *Not a VTT.* Keep the bullet, and append:

  > A ping is a pointer, not a token: it fades and is never stored. There are no player devices; one TV is driven from one laptop.

- *Not a map editor.* Keep the bullet, and append:

  > Turning a map for the TV is a view setting stored beside the map, like its grid.

- *Not an asset manager.* Replace the bullet with:

  > **Not an asset manager for maps.** It reads a folder the DM points it at and never moves, renames, converts, copies or deletes a map. Handouts and portraits are the one exception: they are small stills, and the app keeps its own copy of the ones the DM adds, so a session can be resumed on any screen. That copy belongs to the app; removing it never touches the DM's original.

**The two screens.**

- For `/present`, replace "The map and the grid, nothing else." with:

  > Only what the DM has sent: a map and its grid, a handout, a portrait, or a hold screen. No chrome, no controls, no file names, no cursor. A name or a caption appears only when the DM chooses to show it for that send.

- After "/control is the only writer…", add:

  > `/control` prepares out of sight; nothing reaches the TV until the DM sends it.

**The grid.**

- Rename the *Rotation* bullet to **Grid angle**, with its text unchanged.
- Add a new bullet:

  > **Turning the map:** the map and its grid turn together in quarter turns, so a tall map can fill a wide TV. A turn never changes the grid's numbers, which stay in source pixels.

**Requirements.**

- Replace "A session must survive a reload: the library, the last map and every preset come back." with:

  > A session must survive a reload, another browser and another address for the same Umbrel. Sessions, scenes, presets, handouts and portraits are kept on the Umbrel, with an export file as the backup. The map library itself stays on the DM's disk.

- Replace "Works offline. Fonts are bundled; there is no network call at the table." with:

  > Works without the internet. Fonts are bundled; the only network traffic is to the Umbrel the app is served from.

- Add:

  > `/control` has a light and a dark theme, the DM's choice per browser. `/present` is always dark.

**Should stay out**, and the Mission Statement should keep saying so: fog of war, tokens, initiative, dice, music, free-angle rotation, and a networked TV device. Measurement stays "a later decision".

---

## 6. Open decisions for the DM

1. **Storage.** Approve a data volume on the Umbrel, which makes Chaos Maps stateful and puts it in the backups? Or stay browser-only with export and import, and accept that each address keeps its own presets?
2. **A DM key on the data API.** The Umbrel has no login in front of the app. Protect sessions and unrevealed portraits with a key (recommended), or accept the Chaos Engine's level of exposure?
3. **HTTPS for the Umbrel.** Finish the local CA for `umbrel.local` (the untracked `deploy/umbrel-local-ca.crt`), or use `tailscale serve`? One of the two is needed before sessions can open maps at the table.
4. **Where the cast comes from.** Approve a Codex `export:cast` script, a change in the Codex folder? Or keep v1 to manual adds?
5. **Grid changes while a map is on air.** Make them wait for Send (recommended default, with a "live grid" switch), or always go live as today?
6. **Nameplate default.** Hidden on every send (recommended), or shown by default when the Codex says the party has met them?
7. **Ping.** In (S7) or out, as too close to a VTT?
8. **Hold screen.** The campaign mark plus an optional line (drafted), a chosen image, or plain black?
9. **Turn ownership.** A default per map with an override per scene (recommended), or per scene only?
10. **Transitions.** A short fade as the default (drafted), or a cut?
11. **The Mission Statement wording in §5.**

---

## Files

- `audit.md`: this file.
- `control-dark.html` / `.png`: the `/control` workspace, dark, in map mode. A tall map is prepared and turned a quarter, with the grid inspector open.
- `control-light.html` / `.png`: the same workspace, light, in cast mode. A portrait is prepared beside the map with the name hidden.
- `sessions.html` / `.png`: the session manager. It shows the list, the running order with reordering by pointer and keyboard, the missing-map and confirm-the-hint states, and the storage and export panel.
- `present-states.html` / `.png`: the TV in eight states. Each has what is sent and what is never sent.
- `live/`: the current hosted app, rendered from the Umbrel.
