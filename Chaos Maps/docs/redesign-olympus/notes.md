# Chaos Maps on Olympus: design notes

> **Decision and build, 13 Dec 2026.** The DM chose **Verdigris**, and the re-theme is now built into the app (`src/`). The mockups below still show Moonlight, the original recommendation; the app differs from them in three ways:
> - **Accent:** Verdigris replaces Moonlight. Dark is `#5cc8c0` / `rgb(92 200 192 / 13%)` / text `#06201e` (9.8:1 on the page, 8.5:1 for its text). Light is darkened from the mockup's borderline `#0f7f78` to **`#0a6b65`** / `rgb(10 107 101 / 10%)` / text `#ffffff`: 6.1:1 on the page, 6.4:1 for white on it, 5.3:1 on its own tint.
> - **"All is well" is no longer a green pill.** Verdigris and Olympus's `--k-done` green are close, so "TV connected", a measured grid and the inspector's grid hint are now a **neutral pill or panel** (`--bg-active`, `--text-2`) carrying only a green dot or check. Prepared stays a teal-tinted pill with teal text, so the two differ in fill and text colour, not only in hue. See `live/control-dark-1600x900.png` and `live/control-light-cast-1600x900.png` (TV connected beside Prepared) and `live/sessions-light-1600x900.png` (the "Grid set" pill beside the teal "Resume").
> - **The hold card** is kept a step below full white (`--night-text-2` for the title, `--night-mark` for the line), because it can sit on the TV for an hour in a dim room.
>
> Screenshots of the built app are in `live/`. CLAUDE.md carries the rules as built (section 6 below is the proposal it came from).

Mockups only. Nothing in `src/` had changed when these were made. `docs/redesign/` is untouched so the two passes can be compared.

| File | What it shows |
|---|---|
| `control-dark.html`, `control-light.html` | `/control` as built after phase 2: running order, Maps / Handouts / Cast tabs, the prepared monitor, the send bar with the program monitor, the inspector and the key strip. The theme toggle, tabs, Hold / Black (watch the program monitor), the Grid button, the cast name toggle and the **accent switcher** (bottom right) all work. Add `#verdigris` or `#amethyst` to the URL to open on an alternative accent. |
| `sessions.html` | `/sessions` in server mode. Open `sessions.html#key` for the DM key prompt, shown in its "wrong key" state. |
| `present-states.html` | The six TV states: hold with a line, map with grid, handout, portrait full and named, portrait beside the map, black. |
| `*.png` | Each page at 1600 × 900, `control-dark-1366x768.png`, `sessions-key.png`, and `accent-verdigris.png` / `accent-amethyst.png` for side-by-side comparison. |

Inter Variable and JetBrains Mono 500 are embedded from Olympus's `node_modules`. Alegreya 500 and 400 italic are embedded from Chaos Maps' own. All the art is original SVG.

---

## 1. The accent

The DM does not want Olympus's amber, so the accent is new. Everything else from Olympus is kept as it is. The accent uses the same three tokens as Olympus.

| Accent | Theme | `--accent` | `--accent-soft` | `--accent-text` | Accent on page bg | Text on the accent |
|---|---|---|---|---|---|---|
| **Moonlight** (default) | dark | `#8c9eff` | `rgba(140,158,255,.14)` | `#0b0f26` | 7.9 : 1 | 7.6 : 1 |
| | light | `#3d50d4` | `rgba(61,80,212,.09)` | `#ffffff` | 6.1 : 1 | 6.4 : 1 |
| Verdigris | dark | `#5cc8c0` | `rgba(92,200,192,.13)` | `#06201e` | 9.8 : 1 | 8.5 : 1 |
| | light | `#0f7f78` | `rgba(15,127,120,.09)` | `#ffffff` | 4.7 : 1 | 4.9 : 1 |
| Amethyst | dark | `#b79cf2` | `rgba(183,156,242,.14)` | `#1a0f2e` | 8.4 : 1 | 7.9 : 1 |
| | light | `#7a4fd6` | `rgba(122,79,214,.09)` | `#ffffff` | 5.1 : 1 | 5.4 : 1 |

All six pass WCAG AA for text, both on the page and as button text.

**Why Moonlight is the default.**
- **It contrasts with the art.** Battlemaps are mostly warm browns, ochres, torchlight and greens. A cool periwinkle blue is the complement of those warm colours, so the prepared monitor's outline, the selected scene and the Send button never blend into the art.
- **It suits a dark room.** A desaturated, lighter blue reads as moonlight rather than a neon UI colour, so it does not glare or bloom at low screen brightness.
- **It stays clear of the states.** It is the one accent that clashes with none of them: rose means live, green means connected, and amber means warning.

**The two alternatives, and where they fall short.**
- **Verdigris** is Olympus's own `--c-teal`. It has the most contrast in the dark theme. However, it sits next to the greens of forest maps, and the Prepared tint is close to the green "TV connected" pill (compare `accent-verdigris.png`). In light mode it only just passes AA (4.7 : 1).
- **Amethyst** is Olympus's `--k-other`. It is handsome and works well against brown and green. However, violet does not read as "selected, about to go" as readily as blue, and on a warm projector or TV it drifts towards pink, close to the live rose.

Olympus's `--k-want` blue (`#7aa2f7`) is too close to Moonlight, so Chaos Maps does not use it as a kind colour.

---

## 2. Token mapping

**Taken from Olympus as they are:**
- `--bg`, `--bg-elev`, `--bg-hover`, `--bg-active`, `--border`, `--border-strong`, `--text`, `--text-2`, `--text-3`
- `--shadow`, `--scrim`, the `--k-*` kind colours, `--danger`
- `--radius` (8 px) and `--radius-lg` (12 px), `--topbar` (52 px)
- the building blocks: `.btn`, `.icon-btn`, `.seg`, `.field`, `.input`, `.select`, `.textarea`, `.toggle`, `.status`, `.kbd`, `.card`, `.modal`, `.brand-mark`

| Olympus token | Chaos Maps use |
|---|---|
| `--bg` | The page, the left column (running order and library), the inspector, the session list, the key strip. This is Olympus's quiet sidebar. |
| `--bg-elev` | Cards: the send bar, the running-order table, the spotlight panel, gallery tiles, buttons, fields. |
| `--bg-hover` / `--bg-active` | Row hover. The chosen map, person or session. Pressed segment buttons. |
| `--border` / `--border-strong` | Column dividers, card edges. `--border-strong` for dialogs. |
| `--text` / `--text-2` / `--text-3` | Titles / field labels and values / hints, counts, file paths, the key strip. |
| `--accent`, `-soft`, `-text` | Prepared (the monitor outline, the selected scene, the Resume tag), the Send button, primary buttons, focus rings, range sliders, the brand mark. |
| `--radius` / `--radius-lg` | Buttons and fields / cards and monitors. The TV monitors use 10 px and 8 px. |
| `.btn` at 32 px, `.btn.sm` at 28 px | Every button. **Send to TV** is a new `.btn.lg` at 40 px. See section 5. |
| `.status` pills | Every state in the running order, the library and the send bar. |
| `.kbd` | Shortcut chips on buttons and in the key strip. |
| `.mono` (JetBrains Mono) | File paths in the running-order table, the cell-size input, `.kbd`, the `dm-key` file name. |
| `.num` = `tabular-nums` | Every number: counts, cell size, offsets, angles, times, sizes. |

### States mapped onto Olympus's kinds

New aliases sit in front of the kinds, so a later palette change touches one line:

| Chaos Maps state | Alias | Olympus kind | Dark | Light | Why |
|---|---|---|---|---|---|
| **On the TV** | `--cm-live` | `--k-dropped` (rose) | `#f2849e` | `#c2385a` | The tally light. It pulses gently, and the pulse stops under reduced motion. |
| **Prepared** | `--cm-prep` | `--accent` | Moonlight | Moonlight | What Send will send, so it shares the Send button's colour. |
| **Hold / Black** | `--cm-hold` | `--k-ignored` (grey) | `#8b8b94` | `#6b6b74` | The TV is parked. This is a neutral state, not an alarm. A pause or square icon carries the difference between the two. |
| **Needs a grid** | `--cm-warn` | `--k-active` (amber) | `#e0b25c` | `#a46a00` | **The only amber left.** It appears only as a small pill on running-order rows, never as a fill, border or button. |
| **Not in the library** | `--cm-bad` | `--danger` | `#f87171` | `#dc2626` | An error. It always carries a warning triangle **in place of** the dot, so it is never told apart from the rose live pill by hue alone. |
| **TV connected**, grid measured | `--cm-ok` | `--k-done` (green) | `#6fcf97` | `#17824a` | Healthy. "No TV window" is Olympus's dashed `.status.none`. |

`--danger-bg` is new (Olympus has no tinted danger background). It is `rgba(248,113,113,.12)` in dark and `rgba(220,38,38,.08)` in light.

### Night tokens (drawn on or over the map, the same in both themes)

| Token | Value | Use |
|---|---|---|
| `--night-stage` | `#000` | The stage, the letterbox, black, the handout backdrop |
| `--night-plate` | `rgba(12,12,14,.84)` | Labels over the monitors (Prepared, On the TV, the cell count) |
| `--night-text` / `--night-text-2` | `#ececef` / `#a1a1aa` | Portrait name and line, the hold card. These are Olympus's dark `--text` and `--text-2`, fixed. |
| `--night-mark` | `#8b8b94` | The campaign mark on the hold card. It was brass `#7a6a45`. |

---

## 3. Typography: Alegreya survives in one place

**Decision: Inter for everything the DM operates. Alegreya only for the two title cards the table reads on the TV:**
- the hold card ("Book of the Fallen" and the session's line);
- a named portrait's name and line.

This applies on `/present`, and to the miniatures of those cards in the program monitor and the sessions hold preview.

**Why.**
- **Inter for the tools.** On `/control` and `/sessions`, Inter is what makes the app read as Olympus's sibling. Dense numeric controls want Inter's tabular figures, not Alegreya's old-style ones.
- **Alegreya for the TV.** The TV is the table's window into the world. A title card set in Inter reads like a software splash screen. These two cards are the only text the players ever see, and they are the campaign's voice.
- **Small cost.** It costs two font files: Alegreya 500 normal and 400 italic. Alegreya Sans and the other weights go.
- **No numerals problem.** Neither card shows numbers, so the old-style numerals problem disappears.

Weights:
- Inter: 400 body, 500 labels and buttons, 600 titles. Sizes: 22 px page titles, 13.5–15 px panel titles, 12–13.5 px controls.
- JetBrains Mono 500: `.kbd`, paths, the cell-size input.

---

## 4. The TV

**Decision: `/present` adopts Olympus's dark tokens for anything that is chrome, but the stage stays true black.**
- **Black stage.** `#000`, not `#0c0c0e`. On a television in a dim room `#0c0c0e` lifts to a visible grey, and an OLED pixel at `#000` is simply off. The letterbox, Black and the handout backdrop are all `--night-stage`.
- **Night colours over the map.** Anything over the map uses the night tokens above, which are Olympus's dark text colours fixed in place. The night rule is unchanged: it applies in both themes, and the theme never reaches the TV.
- **No accent on the TV.** The accent marks the DM's selection, and the TV has none. The program monitor's rose outline and plates exist only on `/control`.
- **Hold card.** The brass ring becomes zinc (`--night-mark`), and the radial glow goes from slate `#141824` to neutral `#141417`. These are the only visual changes on the TV beyond the font scope.

---

## 5. What did not translate from Olympus

- **The amber accent.** Replaced at the DM's request, as above.
- **Uppercase small labels.** Olympus's `.nav-label` and `.task-group h4` use `text-transform: uppercase` with letter-spacing. Chaos Maps' "no all-caps labels" rule wins, so group labels are sentence case, 12 px, weight 600, `--text-3` (see `.group-label`).
- **The 252 px navigation sidebar.** Chaos Maps has two DM screens, so a nav column would cost a quarter of a 1366 px laptop for two links. Instead, the left work column takes the sidebar's role and styling (`--bg`, a right border, nav-item rows): the running order and library on `/control`, the session list on `/sessions`. Navigation goes in the topbar crumbs.
- **Emoji in nav items.** Chaos Maps uses its stroked icon set; Olympus's mockups use the same 1.75 stroke.
- **The 32 px button height for Send.** Send is the one action that must be findable without looking, so it is a 40 px `.btn.lg`. Everything else stays at 32 px or 28 px.
- **Olympus's drawer and toast patterns.** Not used: Chaos Maps keeps its inline notices.
- **Range inputs.** Olympus has none. They take `accent-color` and nothing else.

---

## 6. CLAUDE.md changes the re-theme would need

In `Chaos Maps/CLAUDE.md`, under *Invariants you do not break*, replace these two bullets:

> - **Themes live in tokens.** `/control` reads semantic `--cm-*` tokens from `styles.scss`, defined for `:root[data-theme='dark']` and `[data-theme='light']`. `/present` calls `applyTheme('dark')` and is always dark. The map stage and anything drawn over the map use the night colours in both themes. The theme is a browser preference, never part of a preset or a scene.
> - No all-caps labels. Numbers use `.num` (`lining-nums`), and SVG text sets `lining-nums`, because Alegreya's old-style digits never sit centred.

with:

> - **Themes live in tokens, and the tokens are Olympus's.** `styles.scss` carries Olympus's tokens unchanged (`--bg`, `--bg-elev`, `--bg-hover`, `--bg-active`, `--border`, `--border-strong`, `--text`, `--text-2`, `--text-3`, the `--k-*` kinds, `--danger`, `--radius`, `--radius-lg`) for `[data-theme='dark']` and `[data-theme='light']`, except the accent, which is Chaos Maps' own (Verdigris, as built: `#5cc8c0` dark, `#0a6b65` light). Copy changes from `E:\Projects\Olympus\src\styles.css` rather than drifting from it. States go through the `--cm-*` aliases, never a raw kind: `--cm-live` (On the TV), `--cm-prep` (Prepared), `--cm-hold` (Hold and Black), `--cm-warn` (Needs a grid), `--cm-bad` (Not in the library), `--cm-ok` (connected, measured). Amber appears only as `--cm-warn`, and only in small pills.
> - **The night.** The stage is `#000` in both themes. Anything drawn on or over the map uses the `--night-*` tokens, never a theme token. `/present` calls `applyTheme('dark')` and never shows the accent. The theme is a browser preference, never part of a preset or a scene.
> - **Type.** Inter Variable for all UI, JetBrains Mono 500 for `.kbd`, paths and numeric inputs. Alegreya (500 and 400 italic) appears only in `hold-card.ts` and the portrait caption in `overlay-view.ts`. No all-caps labels: Olympus's uppercase small labels become sentence case. Numbers use `.num` (`tabular-nums`), and SVG text sets `font-variant-numeric: tabular-nums`.

Also:
- **In the *Layout* section**, change the `hold-card.ts` line to read "(the campaign mark in `--night-mark` and the session's hold line, the only Alegreya on the TV besides a portrait's name)".
- **Dependencies:** remove `@fontsource/alegreya-sans`, keep `@fontsource/alegreya` (two files only), and add `@fontsource-variable/inter` and `@fontsource/jetbrains-mono`.
- **The parent `.claude/agents/johanna.md`.** Its "Numbers drawn in SVG must set `lining-nums`" line is about the Chaos Engine, which keeps Alegreya, so it stays as it is. The re-theme is Chaos Maps only.
