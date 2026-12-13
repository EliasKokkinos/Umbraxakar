# Portal

The front door at **https://umbraxakar.com**. It greets whoever signed in through Cloudflare
Access and shows a tile for each app that person may open: the Chaos Engine, Chaos Maps, the
Codex, Olympus, or only some of them. A sign-out link ends the session.

```
umbraxakar.com          Portal          :7404   (this app)
engine.umbraxakar.com   Chaos Engine    :7400
maps.umbraxakar.com     Chaos Maps      :7401
codex.umbraxakar.com    Codex           :7402
olympus.umbraxakar.com  Olympus         :7403
```

A Cloudflare Tunnel (the "Cloudflare Tunnel" Umbrel app) carries each hostname to its app on
the Umbrel. Cloudflare Access stands in front of every hostname, so a person who is not allowed
an app is stopped at Cloudflare and never reaches the box.

## Nothing about an app you may not open

An app a user may not open is not hidden in the page. **It is not in the page at all.**

- The page is rendered on the server, per request, for one user. The renderer is handed only the
  tiles that user may open, and has no way to name any other.
- There is no client-side app list. The only script is the theme toggle (`public/theme.js`).
  The stylesheet, the script and the favicon name no app; a test reads them to make sure.
- The page is sent `Cache-Control: private, no-store`, so no cache keeps one user's page for another.
- A request without a valid Access token gets a plain `403 Forbidden` and nothing else, on every
  path, the stylesheet included. Only `/api/health` is open, and it says only whether the Portal
  is up and configured.

`server/app.test.mjs` proves it: a player's page and every asset are searched for the names,
hosts, descriptions and icons of the apps that player may not open.

## Who may open what: Cloudflare decides

There is one source of truth, and it is Cloudflare's own Access configuration. The Portal keeps
no list of users. It reads, through the Cloudflare API, the Access applications, their policies
and the Access groups, and works out for the signed-in email what Access itself would decide:

- The app's **Allow** and **Block** policies are taken in order of precedence; the first that
  applies decides. None applying means no.
- A policy applies when one of its **include** rules matches, every **require** rule matches,
  and no **exclude** rule does.
- Understood rule types: `email`, `email_domain`, `everyone`, and `group` (the group's own
  include, require and exclude rules are evaluated in turn).
- **It fails closed.** Any other rule type (country, IP range, email list, login method, and so
  on) is "cannot tell". An Allow policy that cannot be told grants nothing; a Block policy that
  cannot be told blocks; an exclude rule that cannot be told excludes. A hostname with no
  self-hosted Access application in front of it is never offered.
- **Bypass** and **Service Auth** policies never grant a tile.
- Every self-hosted Access application whose domain covers a hostname's root must allow the user.
- The answer is cached for a minute. If Cloudflare cannot be asked, the page shows no tiles and a
  short message, never a stale list.

So to give a player an app, change the Access policy in the Cloudflare dashboard. The Portal
follows within a minute, and Cloudflare enforces the same rule at the door.

The tiles' names, descriptions and icons come from a small catalog in `server/config.mjs`, keyed
by hostname. It is used only to render tiles for allowed apps. `config.json` may replace it.

## Running it locally

No dependencies, no build: Node 24 and the files in this folder.

```
npm test          # node --test, every server test
npm run dev       # dev preview on http://127.0.0.1:7404/
```

The dev preview fakes both the signed-in user and Cloudflare (`server/dev.mjs`): the DM sees
every tile, `?as=player@example.com` shows a player's view, `?as=stranger@example.org` shows
nobody's. It is on only when `PORTAL_DEV=1` is set explicitly (`npm run dev` sets it), and the
server refuses to start in dev mode on any address but loopback. The image binds `0.0.0.0`, so it
can never run there.

## Configuring it

Two files in the app's data folder on the Umbrel,
`~/umbrel/app-data/umbraxakar-portal/data/`. **Neither ever goes in compose or the store repo:
the store repo is public.** The container runs as uid 1000, the `umbrel` user, so files written
over ssh as `umbrel` are readable by it.

**`cf-api-token`**: the Cloudflare API token, on its own. Copy it to the clipboard on the PC and,
from PowerShell:

```powershell
Get-Clipboard | ssh umbrel@umbrel.local 'cat > ~/umbrel/app-data/umbraxakar-portal/data/cf-api-token && chmod 600 ~/umbrel/app-data/umbraxakar-portal/data/cf-api-token'
```

Keep the single quotes. Without them the PC's own shell expands `~` before ssh sends the command.
Going through the clipboard keeps the token out of the shell history.

The token needs two **read** permissions on the account, and nothing else:

| Scope | Permission | Access |
|---|---|---|
| Account | Access: Apps and Policies | Read |
| Account | Access: Organizations, Identity Providers, and Groups | Read |

**`config.json`**: write it on the PC, then send it the same way:

```json
{
  "accountId": "0123456789abcdef0123456789abcdef",
  "teamDomain": "your-team.cloudflareaccess.com",
  "aud": "the Portal application's AUD tag"
}
```

```powershell
Get-Content -Raw config.json | ssh umbrel@umbrel.local 'cat > ~/umbrel/app-data/umbraxakar-portal/data/config.json'
```

Optional keys: `publicDomain` (default `umbraxakar.com`, used to build the default catalog) and
`apps`, which replaces the catalog:

```json
"apps": [
  { "host": "maps.umbraxakar.com", "name": "Chaos Maps", "description": "Battlemaps for the table.", "icon": "map", "path": "/control" }
]
```

`icon` is one of `engine`, `map`, `codex`, `olympus`, `app`. `path` is where the tile links to.

The files are read again every 30 seconds: no restart is needed. To see what the Portal thinks
of them:

```
ssh umbrel@umbrel.local 'docker logs --tail 20 umbraxakar-portal_server_1'
```

For local development each value can come from the environment instead: `CF_API_TOKEN`,
`CF_ACCOUNT_ID`, `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`, `PUBLIC_DOMAIN`. A file always wins
over the environment.

## On the home network

Opened directly (`http://umbrel.local:7404`, or its dashboard tile) the Portal answers 403 to
every page. That is deliberate: it serves only requests that carry a Cloudflare Access token,
and only Cloudflare adds one. The other apps keep working on the LAN as before; see each app's
"Cloudflare Access" notes.

## Deploying

The first install goes through the umbraxakar community app store: `deploy/STORE-CHANGES.md`
lists what to add there, and `deploy/umbrel-store/umbraxakar-portal/` is the store folder, ready
to copy. After that, every update is a double-click on `Deploy to Umbrel.bat`: it runs the
tests, builds the image, loads it into the Umbrel's private registry and recreates the
container, exactly as the other apps do.

## Layout

| Path | What it is |
|---|---|
| `server/main.mjs` | Starts the server; turns on the dev preview only when asked, only on loopback. |
| `server/app.mjs` | The routes: health, the page, the assets. Every route but health needs a valid token. |
| `server/cf-access.mjs` | Verifies the Access token (RS256, `aud`, `iss`, `exp`, `nbf`; keys cached, refetched on an unknown `kid`). **Copied per app**: the same file is in every app's server. |
| `server/cloudflare-api.mjs` | Reads Access apps, policies and groups from the Cloudflare API; caches for a minute. |
| `server/policy.mjs` | Decides, from that, which apps an email may open. Pure, three-valued, fails closed. |
| `server/config.mjs` | Reads `config.json` and `cf-api-token`; the tile catalog. |
| `server/render.mjs` | The page. Escapes everything. |
| `server/dev.mjs` | The dev preview's fake user and fake Cloudflare. |
| `public/` | The stylesheet, the theme toggle, the favicon and the Inter font (OFL, licence alongside). |
| `deploy/` | The deploy script, the store folder draft and the store changes. |
