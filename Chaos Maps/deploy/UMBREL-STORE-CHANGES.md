# Umbrel store changes for Chaos Maps sessions

Chaos Maps can now keep sessions, grid presets, the cast and handouts on the Umbrel. Then every
browser and every address for the box (umbrel.local, the Tailscale IP, the dashboard tile) sees
the same data. The app turns this on only when the container has a `DATA_DIR`. Without one it
behaves exactly as it does today and keeps everything in the browser.

**Nothing in the store repo has been changed.** These are the exact edits it needs, in
`umbraxakar-umbrel-apps/umbraxakar-chaos-maps/`. They follow the pattern the Chaos Engine
already uses.

## 1. `docker-compose.yml`

Replace the `server` service's closing comment (from "Stateless on purpose" to the end of the
service) with:

```yaml
    environment:
      - DATA_DIR=/data
    volumes:
      # Sessions, grid presets, the cast, handouts and their images, and the DM key.
      # Map files are never stored here; they stay on the DM's own disk.
      - ${APP_DATA_DIR}/data:/data
```

The whole service then reads:

```yaml
  server:
    image: localhost:5000/chaos-maps:latest
    restart: on-failure
    environment:
      - DATA_DIR=/data
    volumes:
      - ${APP_DATA_DIR}/data:/data
```

## 2. The DM key

The data API refuses every request without the DM key: reading sessions, notes and portraits,
writing them, and uploading images. The TV window never needs the key. The app asks for it once
per browser and remembers it there.

**Recommended: let the app make its own key.** Do not set `DM_KEY`. On first start the server
writes a random key to `/data/dm-key`, which is this file on the box:

```
~/umbrel/app-data/umbraxakar-chaos-maps/data/dm-key
```

Read it once with `ssh umbrel@umbrel.local 'cat ~/umbrel/app-data/umbraxakar-chaos-maps/data/dm-key'`. Keep the quotes: without them the PC's own shell expands `~` before ssh sends it
and enter it in the app. It survives updates, because it lives in the volume.

**Never put a literal `DM_KEY` in this compose file.** The store repo is public on GitHub.

*Optional, untested here:* umbrelOS can derive a per-app password and show it in the app's
dashboard dialog. To use it, add `DM_KEY: ${APP_PASSWORD}` to the server's environment and
`deterministicPassword: true` to `umbrel-app.yml`. Check on the box that `APP_PASSWORD` really
reaches the container before relying on it. If the env var is empty, the server falls back to
the generated file anyway.

## 3. `umbrel-app.yml`

Bump `version` to `"1.1.0"`. Add release notes, and replace the description paragraph that
begins "Two screens:" so the dashboard describes what the app now does:

```yaml
version: "1.1.0"
releaseNotes: >-
  Sessions: prepare a running order of scenes before game night and resume it at the
  table. Handouts and portrait spotlights. Prepare out of sight and send with Enter;
  hold and blackout; quarter turns; framing sent to the TV. Sessions, presets, cast and
  handouts are now kept on the Umbrel behind a DM key.
```

```yaml
  Two screens: /control on a laptop has the library, sessions and every control,
  /present on the TV shows only what the DM sends. They stay in step over
  BroadcastChannel, so open both on this same address. Sessions, grids, the cast
  and handouts are kept on this Umbrel, behind a DM key that is generated into the
  app's data folder on first start.
```

Keep the existing note about plain http and the folder library. It still holds.

## 4. Deploying

`Deploy to Umbrel.bat` already exports `APP_DATA_DIR` before it recreates the container, so the
volume lands in the right folder. Two steps, in order:

1. Push the store change, then **update** the app from the Umbrel's app store. umbreld only
   regenerates `docker-compose.umbreld.yml` on install and on update, and the new volume and
   environment come from there.
2. Run `Deploy to Umbrel.bat` as usual.

The container runs as the `node` user (uid 1000), which matches the `umbrel` user. **The store
app must ship `data/.gitkeep`** so umbreld creates `data/` owned by `umbrel`. Without it Docker
creates the bind-mount folder as root, the app cannot write `dm-key`, and the container
restart-loops with `EACCES`. That happened on the first 1.1.0 install and was fixed by removing
the empty root-owned folder and recreating it as `umbrel`.

## 5. Moving today's grids across

Each browser's existing grids stay in that browser until they are copied over:

- On the sessions screen, **Copy this browser's grids to the Umbrel** fills in every grid the
  Umbrel does not have yet. It never overwrites one.
- Restoring a `.chaosmaps.json` export does the same, as a side effect.

Run one of them once in each browser that has grids worth keeping, at each address it was used
on: `umbrel.local:7401` and the Tailscale IP are separate silos.

## Backup

`~/umbrel/app-data/umbraxakar-chaos-maps/data/` is small: JSON files plus `media/`, the
handout and portrait images, named by their SHA-256. It is backed up with the rest of the
Umbrel's app data. **Export everything** on the sessions screen writes the same content to one
`.chaosmaps.json` file.
