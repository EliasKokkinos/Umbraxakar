# Chaos Maps — Mission Statement

The source of truth for what Chaos Maps is and is not. Read it before design or implementation
work, and keep it in sync when requirements change in conversation.

---

## Purpose

A presentation console for the *Book of the Fallen* table. It shows battlemaps (a still image or an
animated map video, with a grid the DM can shape and align to the artwork) and the other things a DM
puts in front of the players mid-session: a handout, a portrait of someone they have just met, a
hold screen between scenes. Sessions are prepared in advance as a running order of scenes and
resumed at the table.

The campaign's map library is mostly commercial VTT assets. A good share of them are `_gridless`
(there is no grid in the art at all), and the rest carry a grid baked in at a known pitch —
`Cathedral_square_day_50grid.m4v`, `ROCK_CUT_TEMPLE_ENTRANCE_DAY_40grid.m4v`,
`DemoDungeonUHD40.m4v`. Chaos Maps exists to put a usable, correctly aligned grid over the first
group and to let the DM match the second group instead of fighting it.

## What it is not

- **Not a VTT.** No tokens, no fog of war, no initiative, no character sheets, no dice. A ping is a
  pointer, not a token: it fades and is never stored. There are no player devices; one TV is driven
  from one laptop.
- **Not a map editor.** It never modifies the source file. Every grid lives as a small preset
  beside the map, never baked into the art. Turning a map for the TV is a view setting stored
  beside the map, like its grid.
- **Not a measurement tool** in v1. Rulers and 5e templates are a later decision, not a gap.
- **Not an asset manager for maps.** It reads a folder the DM points it at and never moves, renames,
  converts, copies or deletes a map. Handouts and portraits are the one exception: they are small
  stills, and the app keeps its own copy of the ones the DM adds, so a session can be resumed on any
  screen. That copy belongs to the app; removing it never touches the DM's original.

## The two screens

The same split as the Chaos Engine, for the same reason: the DM works while the players watch.

- **`/control`** — the laptop. The map library, drag-and-drop, every grid control, the calibration
  tool, presets. Shows a working preview with the full control surface around it.
- **`/present`** — the TV. Only what the DM has sent: a map and its grid, a handout, a portrait, or
  a hold screen. No chrome, no controls, no file names, no cursor. A name or a caption appears only
  when the DM chooses to show it for that send. It never reads a directory and never shows a dialog.

They stay in step over `BroadcastChannel`, the same mechanism the Engine uses. `/control` is the
only writer; `/present` renders what it is sent and asks for nothing. `/control` prepares out of
sight; nothing reaches the TV until the DM sends it.

## Loading a map

Two routes in, both landing on the same internal `MapSource`:

1. **Drag-and-drop or file picker** — one-off use. Works with any file, any size, no setup.
2. **A library folder** — the DM points the app at a directory once (`E:\D&D\…\Maps`, the Nextcloud
   `Maps/`, anywhere). It is listed with thumbnails and remembered between sessions, so the next
   session opens straight onto the library.

The library is read through the File System Access API and the directory handle is kept in
IndexedDB, so no map is ever copied, uploaded or duplicated. The library can be several gigabytes
of UHD video and none of it moves.

Supported: `.jpg`, `.jpeg`, `.png`, `.webp`, `.gif`, `.avif` as stills; `.mp4`, `.m4v`, `.webm` as
animated maps. `.m4v` is an MP4 container and plays natively; nothing is transcoded, and there is no
ffmpeg in the loop.

Animated maps loop silently and always muted — they are scenery, and the table has its own sound.

## The grid

The whole point of the application, so it has to be better than a rough overlay.

- **Shapes:** square, and hex in both orientations (pointy-top and flat-top).
- **Size:** the cell pitch in source pixels, not screen pixels, so the grid stays locked to the art
  through any zoom or pan.
- **Offset:** X and Y, to put the lines where the artwork's own walls and floors fall.
- **Grid angle:** a small angle, because scanned and photographed maps are rarely square to the frame.
- **Turning the map:** the map and its grid turn together in quarter turns, so a tall map can fill a
  wide TV. A turn never changes the grid's numbers, which stay in source pixels.
- **Appearance:** line colour, opacity and weight, and an optional heavier line every N cells.
- **Calibration:** the DM drags a line across a known number of cells in the artwork and the app
  solves the pitch, the offset and the angle from it. This is the primary way a grid gets set — the
  numeric controls are for refinement.
- **Filename hints:** `_50grid`, `40grid`, `UHD40` and the like pre-seed the pitch; `gridless` marks
  a map as needing one from scratch. A hint is a starting point the DM confirms, never a silent
  decision.
- **Presets:** each map's grid is saved against that map's identity and restored when it is opened
  again. Aligning a map is work, and it should be done once.

The grid draws as an SVG pattern over the media rather than a canvas redrawn per frame, so a UHD
video costs nothing extra to overlay and the lines stay crisp at any zoom.

## Sessions, handouts and portraits

- **A session** is prepared before game night: a running order of scenes, the session's cast and
  handouts, the DM's notes and the line on the hold screen. Notes and scene titles are for the DM
  and never reach the TV.
- **A scene points at a map, it never holds one**: by the map's name and size, then by its path in
  the library. A map that cannot be found is marked as such and opened by dragging it in; nothing
  is guessed. The grid belongs to the map, so aligning it once serves every scene; the turn
  override and the framing belong to the scene.
- **Resuming never sends anything.** It opens the table with the scene prepared and the TV on hold.
- **Handouts** are prepared and sent like maps, turned and fitted, over the map.
- **Portraits** go out at once, full screen or beside the map. The name is hidden on every send
  unless the DM chooses to show it for that send, in wording the DM can edit there and then. Esc
  clears a handout or a portrait.
- **The DM key.** Stored on the Umbrel, sessions and portraits sit behind a key the DM enters once
  per browser, because the box has no login and players share its network. The TV never needs it.

## Requirements

- Readable and operable at the table: `/present` is read across a room, `/control` is a dense
  working surface on a laptop.
- The grid must sit still relative to the artwork under zoom and pan. A grid that drifts is worse
  than no grid.
- Nothing about a map is ever written back to the source file.
- A session must survive a reload, another browser and another address for the same Umbrel.
  Sessions, scenes, presets, handouts and portraits are kept on the Umbrel, with an export file as
  the backup. The map library itself stays on the DM's disk. Served without a data folder (the dev
  server, or the Umbrel before its store compose gains one), they stay in the browser instead.
- Works without the internet. Fonts are bundled; the only network traffic is to the Umbrel the app
  is served from.
- `/control` has a light and a dark theme, the DM's choice per browser. `/present` is always dark.
- `/present` must never display anything the DM has not put there.
