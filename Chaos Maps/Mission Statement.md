# Chaos Maps — Mission Statement

The source of truth for what Chaos Maps is and is not. Read it before design or implementation
work, and keep it in sync when requirements change in conversation.

---

## Purpose

A battlemap presenter for the *Book of the Fallen* table. It loads a map — a still image or an
animated map video — shows it on the TV, and lays a grid over it that the DM can shape and align to
the artwork.

The campaign's map library is mostly commercial VTT assets. A good share of them are `_gridless`
(there is no grid in the art at all), and the rest carry a grid baked in at a known pitch —
`Cathedral_square_day_50grid.m4v`, `ROCK_CUT_TEMPLE_ENTRANCE_DAY_40grid.m4v`,
`DemoDungeonUHD40.m4v`. Chaos Maps exists to put a usable, correctly aligned grid over the first
group and to let the DM match the second group instead of fighting it.

## What it is not

- **Not a VTT.** No tokens, no fog of war, no initiative, no character sheets, no dice.
- **Not a map editor.** It never modifies the source file. Every grid lives as a small preset
  beside the map, never baked into the art.
- **Not a measurement tool** in v1. Rulers and 5e templates are a later decision, not a gap.
- **Not an asset manager.** It reads a folder the DM points it at. It does not move, rename,
  convert or delete anything.

## The two screens

The same split as the Chaos Engine, for the same reason: the DM works while the players watch.

- **`/control`** — the laptop. The map library, drag-and-drop, every grid control, the calibration
  tool, presets. Shows a working preview with the full control surface around it.
- **`/present`** — the TV. The map and the grid, nothing else. No chrome, no cursor furniture, no
  controls, no file names. It never reads a directory and never shows a dialog.

They stay in step over `BroadcastChannel`, the same mechanism the Engine uses. `/control` is the
only writer; `/present` renders what it is sent and asks for nothing.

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
- **Rotation:** a small angle, because scanned and photographed maps are rarely square to the frame.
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

## Requirements

- Readable and operable at the table: `/present` is read across a room, `/control` is a dense
  working surface on a laptop.
- The grid must sit still relative to the artwork under zoom and pan. A grid that drifts is worse
  than no grid.
- Nothing about a map is ever written back to the source file.
- A session must survive a reload: the library, the last map and every preset come back.
- Works offline. Fonts are bundled; there is no network call at the table.
- `/present` must never display anything the DM has not put there.
