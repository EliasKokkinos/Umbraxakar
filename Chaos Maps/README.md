# Chaos Maps

A presentation console for the *Book of the Fallen* table. Load a still image or an animated
map video, show it on the TV, and lay a grid over it; put a handout or a portrait in front of
the players; and prepare whole sessions as a running order of scenes before game night.

It exists because most of the campaign's map library is commercial VTT art: a good share is
`_gridless` and needs a grid drawn, and the rest carries one baked in at a stated pitch
(`..._50grid.m4v`, `DemoDungeonUHD40.m4v`) that has to be matched rather than fought.

`Mission Statement.md` is the source of truth for what this is, and what it deliberately is
not. `CLAUDE.md` holds the conventions and the invariants.

## Running it

```
npm install
npm start        # http://localhost:4300
```

- **`/control`** on the laptop — the running order, library, handouts, cast, grid controls.
- **`/sessions`** on the laptop — preparing sessions before game night.
- **`/present`** on the TV — only what the DM sends, nothing else.

Open the TV window from the button in the control screen's top bar. The two stay in step
over `BroadcastChannel`; the control window is the only writer.

**The port matters.** Run this way, the map library, every grid preset and every session
live in IndexedDB, which is scoped to the origin. Serving on anything other than 4300 presents an empty app with no
library and no presets. The Chaos Engine owns 4200 for the same reason.

```
npm test                    # watch mode
npm test -- --watch=false   # a single run
npm run build               # production build
npm run test:server         # the server and its data API
```

To try the Umbrel's storage locally, serve the build with a data folder:

```
npm run build
DATA_DIR=./data DM_KEY=anything node tools/serve.mjs 4310
```

Leave out `DM_KEY` and a key is generated into `data/dm-key`. Use another port than 4300 for
this, so the browser's own data at 4300 stays separate.

## Using it

**Prepare, then send.** The big monitor in the middle is *Prepared*: it is drawn at the TV's own
shape and shows exactly what the table will see, but nothing in it reaches the TV until you press
**Enter** or *Send to TV*. The small red-bordered monitor below it is *On the TV*, and the line
beside it says what is prepared and not yet sent. Grid, turn and framing changes all wait for Send,
so the table never watches a calibration. A new map fades in by default; choose *Cut* for an
instant swap. The TV receives the map's bytes only, never its file name.

**Load a map.** Drag one onto the preview, or pick one from the library. Point the app at a
folder once — drag the folder in, or use *Choose a folder* — and it is remembered between
sessions. Nothing is copied: the library can be gigabytes of UHD video and it stays where it
is.

**Set the grid.** The fast way is *Measure the grid*: drag along the artwork across a run of
cells you can count — a wall, a row of flagstones — then say how many you crossed. The pitch,
the angle and the offset are all solved from that one line. The numeric controls are for
refinement afterwards.

Square and hex grids are supported, hex in both orientations. Everything is saved against
that map and comes back the next time you open it.

**Turn and frame it.** **R** and **Shift R** turn the map a quarter at a time, art and grid
together; a tall map on a wide TV gets a hint saying how much a turn would fill. *Whole map*
(**F**) shows all of it, *Fill* covers the screen, and the wheel and a drag frame it by hand. The
framing goes to the TV with the scene. The turn is saved with the map, like its grid.

**Hold or black out the TV.** **H** shows the hold screen (the campaign mark) and **B** blacks the
TV out; pressing the same key again lifts it, and sending a scene lifts it too. A fresh TV window
starts on the hold screen.

**The TV indicator.** The top bar shows *TV connected* with the TV's resolution while a TV window
is open on the same address, and *No TV window* when there is none.

**Sessions.** On `/sessions`, start a session for the next game night, give it a date, and
build its running order: *Add from the library* on that screen, or *Add the prepared map* on
the table screen, which keeps the turn and framing you set. Each scene points at a map in your
library by name and size; nothing is copied. A scene marks itself *Not in the library* or
*Needs a grid* so you can fix it before the table sits down. Add the session's cast and
handouts, write notes (never shown on the TV), and set the line for the hold screen.

**Resume at the table.** *Resume at scene N* opens the table screen with that scene prepared
and the TV on hold. Nothing is sent until you press Enter. The running order sits down the
left: **1**–**9** prepare a scene, **←** **→** step through them. If a scene's map is not in
the library, drag the file in and it opens with that scene's view.

**Handouts.** On the *Handouts* tab, *Add a handout* (PNG, JPEG, WebP, GIF or AVIF, up to
25 MB). Clicking one prepares it in the monitor, where it turns and fits like a map; Enter sends
it over the map. Its title stays on the laptop.

**Portraits.** On the *Cast* tab, add someone with a name and a picture. Choose them, then
*Full screen* or *Beside the map*: a spotlight goes out at once. The name is hidden unless you
tick *Show the name on the TV* for that send, with the wording you can edit there and then, and
the tick clears after every send. **Esc** clears a handout or a portrait from the TV.

**Export and import.** *Export everything* writes one `.chaosmaps.json` file: sessions, every
grid (including this browser's own), the cast, the handouts and their images. *Restore an
export* brings it back, and also copies in this browser's grids without overwriting any.

**The bestiary.** On `/bestiary`, *From a stat block* takes a pasted stat block (the archive's
markdown, a 2014 or a 2024 book) and shows what it read before you add it: AC, HP, the scores
and saves, skills, initiative, and every action with its dice. What it could not read is listed.
Everything is editable afterwards; *Try* rolls an action there to check its dice. Name the party
there too, one name per line. *Export* writes a `.chaosbestiary.json` file.

**Combat.** **C** turns the table into the fight: the turn order on the left, the dice in the
middle, the open creature's card on the right. Add monsters from the bestiary, any number, as one
group taking one turn or each on its own, before or during the fight, and *Add the party*. Roll
initiative for the monsters and type the party's as the players call it; **N** starts the fight
and passes the turn (**Shift N** goes back). A monster's turn opens its card, where every action,
save and skill is a button and **1**–**9** roll the first nine actions. A group can roll for all
its standing members at once. **A** and **D** give the next roll advantage or disadvantage; type
a target's AC to see hits and misses. The free dice and the typed line (`2d6 + 3`, `4d6kh3`;
Shift-click a die to add it to the line) cover everything else. The fight survives a reload.

**Dice on the TV.** Every roll stays on the laptop until you send it: **T** or *This roll to the
TV*, or the TV button on any line of the log, or *Every roll to the TV too*. The table sees the
dice tumble and the totals, numbered, never named. Tick *Show who and what* to put the monster,
the attack and the save's DC up for that one send. **Esc** takes the dice away; they leave by
themselves after a few seconds. The numbers are rolled with the browser's cryptographic random
numbers before the throw; the 3D dice only show them.

**The bridge.** `tools/bridge.mjs` adds to the Chaos Maps on the Umbrel from this PC's command
line, with no rebuild or redeploy; an open control or bestiary screen shows the change within a
few seconds, and nothing you are typing there is lost. It reads the DM key over the same SSH login
the deploy uses, and never prints it.

```
npm run bridge -- status
npm run bridge -- monster add "Bog Raider.md" "Rime Warden.md"
npm run bridge -- monster add "Bog Raider.md" --replace      (an updated stat block, same monster)
npm run bridge -- party set Morrow Iskra Vell
npm run bridge -- session add "The Drowned Bell" --date 2026-12-20
npm run bridge -- session notes 2026-12-20 notes.md --append
npm run bridge -- session scene 2026-12-20 "D:\Maps\Coast\BELL_TOWER_50grid.m4v" --path Coast --grid 50
npm run bridge -- session maps 2026-12-20 "D:\Maps\Coast\HARBOUR.jpg"   (copy a map for scenes that exist)
npm run bridge -- map grid "D:\Maps\Coast\HARBOUR.jpg" --grid 70 --grid-offset 12,4
npm run bridge -- maps prune                                          (delete copies no scene uses)
npm run bridge -- cast add "Old Tesk" --picture tesk.png --line "Keeper of the bell" --session 2026-12-20
npm run bridge -- handout add "The letter" --image letter.jpg --session 2026-12-20
```

`npm run bridge -- help` lists everything. A stat block may be the archive's markdown, a 2014 or
2024 book's text, a monster as JSON, or a `.chaosbestiary.json` export; `--dry-run` shows what it
read without adding it, and anything it could not read is listed to check. `--json` gives
machine-readable output. For another server, `--url`, and `--key-file` or `CHAOS_MAPS_KEY`.
The bridge never touches the TV.

A scene added by the bridge is ready to run. Its map is copied to the Umbrel (`--no-upload` skips
that), so `/control` opens it even in a browser with no library folder; if the library has the same
file, the library's copy is used. `--grid <px>` (with `--grid-offset x,y`, `--hex pointy|flat`,
`--grid-angle`, `--turn`) saves the map's grid exactly as Measure the grid would, so there is no
"Needs a grid". Everything stays adjustable in the app.

**Keyboard.** Enter send · B black · H hold · ← → scenes · 1–9 prepare a scene · R / Shift R
turn · F whole map · G grid · M measure · Esc clear the overlay (or cancel measuring) · /
search the library · C combat. In combat: 1–9 roll · N / Shift N turns · A advantage · D
disadvantage · T to the TV · Esc clear the TV. The bar along the bottom lists them. None of them fire while you are typing
in a field, and on a focused button or field Enter and the arrows do that control's own job.

**Light or dark.** The sun and moon button switches the control screen's theme, and this browser
remembers the choice. The TV is always dark.

## Hosting on Umbrel

Sessions are played off the always-on Umbrel box, so the development PC can be off.

**Where data lives.** Given a `DATA_DIR`, the server keeps sessions, grids, the cast, handouts
and their images on the box, and every browser and every address sees the same ones. Without
it, as today's store compose has it, everything stays in each browser. The store change that
turns it on, the DM key and how to bring each browser's old grids across are written up in
`deploy/UMBREL-STORE-CHANGES.md`. The DM key is asked for once per browser; the TV never
needs it. The
Chaos Engine owns port 7400; **Chaos Maps owns 7401**.

```
"Deploy to Umbrel.bat"                      # or: Deploy to Umbrel.bat umbrel@100.x.y.z
```

Chaos Maps runs there as a proper **Umbrel app** with a dashboard tile, installed from the
community app store at <https://github.com/EliasKokkinos/umbraxakar-umbrel-apps>. Its
manifest and compose live in that repo; this one builds and ships the image.

The script runs every test, builds the app and the image, copies it to the Umbrel, pushes
it into the box's **private registry**, and recreates the app's container using umbreld's
own compose files. The container is **stateless** — unlike the Engine there is no
`DATA_DIR` and no volume, because every grid preset lives in the browser. There is nothing
on the Umbrel to back up.

### Cloudflare Access: the LAN policy

Chaos Maps is also published at `maps.umbraxakar.com` through a Cloudflare Tunnel, behind
Cloudflare Access (`Portal/README.md` explains the arrangement). The server checks the Access
token itself as well, in `tools/cf-access.mjs`, a copy of the Portal's verifier.

The check is **off** unless both `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD` are set. With them:

- A request that carries a `Cf-Access-Jwt-Assertion` header must carry a valid token for this
  app's AUD tag, or it gets 403.
- A request for `umbraxakar.com` or any name under it (`PUBLIC_DOMAIN`) without a token gets 403.
- **The LAN policy:** a request without a token on a home or tailnet address (`umbrel.local`,
  the box's IP, the Tailscale IP, `localhost`, a `*.ts.net` name) still passes, exactly as
  before, unless `ALLOW_LAN=false`. Any other address without a token is refused.
- `/api/health` is always open.

The DM key is unchanged and still needed on top. The compose change is listed in
`Portal/deploy/STORE-CHANGES.md`.

### Why there is a registry

umbreld pulls every `image:` in an app's compose on install and on update, through the
Docker API. It does not check whether the image is already on the box, and it ignores
`pull_policy`. An image placed there with `docker load` is invisible to the installer, and
the install fails with `pull access denied`.

So the box runs `registry:2` on `127.0.0.1:5000` — loopback only, unreachable from the LAN
or the tailnet. Its compose lives in this repo at `deploy/registry/`. The image is pushed
*from the Umbrel*, not from the dev PC: Docker Desktop runs its daemon in a VM, so an SSH
tunnel to the PC's own `127.0.0.1:5000` is invisible to it.

Docker on umbrelOS needs `sudo` for the `umbrel` user unless it is in the `docker` group,
which it now is (`sudo usermod -aG docker umbrel`).

- At home: `http://umbrel.local:7401/control`, TV on `/present`
- Over Tailscale: `http://100.78.163.65:7401/control`
- Or the **Chaos Maps** tile on the Umbrel dashboard

**Open both windows on the same origin.** The two screens talk over `BroadcastChannel`,
which is scoped to the origin — `/control` on the Umbrel and `/present` on `localhost` will
not see each other.

### What hosting costs you: the folder library

This is measured, not predicted. Served from the Umbrel the origin is
`http://umbrel.local:7401`, which is **not a secure context**, and the File System Access
API is secure-context gated. On that origin the browser reports:

| | localhost | hosted over http |
|---|---|---|
| `isSecureContext` | true | **false** |
| `FileSystemDirectoryHandle` | yes | **no** |
| folder library | works | **unavailable** |
| drag a map file in | works | works |
| grid, calibration, presets (IndexedDB) | works | works |
| TV sync (BroadcastChannel) | works | works |

So everything works hosted **except the remembered folder**; maps are opened by dragging a
file onto the preview. The app detects this (`window.isSecureContext`) and says so in the
library panel: the address is plain http, so open Chaos Maps over https or on localhost. It
no longer blames the browser, which was the wrong diagnosis on the Umbrel.

To get the library back while hosted, the origin has to be secure. The usual route is
HTTPS with a real certificate — `tailscale serve` in front of the container issues one for
the tailnet name, which would make `https://<host>.ts.net` a secure context. The Tailscale
CLI is not on the Umbrel host shell, so that is a setup step, not something the deploy
script can do. The alternative is to serve the maps *from* the Umbrel over HTTP and drop
the File System Access API entirely — a different design, and a decision about putting the
map library on the box.

## Known constraint: the folder picker

The map library uses the File System Access API, which is Chromium-only.

On a managed Chrome install — including the DM's own machine — policy can disable
`showDirectoryPicker` and `showOpenFilePicker` while leaving directory handles working.
Chaos Maps detects this and says so: **drag the folder onto the preview instead**, which goes
through `getAsFileSystemHandle()`, is not a picker call, and sets up the library just the
same. If you want the picker back, check `chrome://policy` for file-selection-dialog
settings.
