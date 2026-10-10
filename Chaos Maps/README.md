# Chaos Maps

A battlemap presenter for the *Book of the Fallen* table. Load a still image or an animated
map video, show it on the TV, and lay a grid over it.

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

- **`/control`** on the laptop — library, grid controls, calibration.
- **`/present`** on the TV — the map and the grid, nothing else.

Open the TV window from the button in the control screen's top bar. The two stay in step
over `BroadcastChannel`; the control window is the only writer.

**The port matters.** The map library and every grid preset live in IndexedDB, which is
scoped to the origin. Serving on anything other than 4300 presents an empty app with no
library and no presets. The Chaos Engine owns 4200 for the same reason.

```
npm test                    # watch mode
npm test -- --watch=false   # a single run
npm run build               # production build
```

## Using it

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

**Black out the TV** while you set up the next scene.

## Hosting on Umbrel

Sessions are played off the always-on Umbrel box, so the development PC can be off. The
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
file onto the preview. The app detects this and says so rather than failing at the point of
use.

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
