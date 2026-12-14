# Umbrel store changes for Cloudflare Access

**Nothing in the store repo (`umbraxakar-umbrel-apps`) has been changed.** These are the edits it
needs. The values marked `<...>` come from the Cloudflare dashboard once the Access applications
exist. They are not secrets (an AUD tag only names an application, and the team domain is
public), so they may go in compose. **The Cloudflare API token is a secret and never goes in
compose**: it lives in the Portal's data folder (README.md, "Configuring it").

## 1. Add the Portal

Copy `deploy/umbrel-store/umbraxakar-portal/` into the store repo as `umbraxakar-portal/`:

```
umbraxakar-portal/
  umbrel-app.yml
  docker-compose.yml
  icon.svg
  data/.gitkeep
```

**`data/.gitkeep` must be committed.** With it umbreld creates `data/` owned by `umbrel`
(uid 1000, the container's `node` user). Without it Docker creates the bind-mount folder as
root and the Portal cannot read its configuration. Chaos Maps learned this the hard way.

Then, in order:

1. Run `Portal/Deploy to Umbrel.bat`. The install pulls `localhost:5000/portal:latest` from the
   box's registry, so the image must be there first. On this first run the script pushes the
   image, sees the app is not installed, and stops there.
2. Push the store change and install **Portal** from the umbraxakar community store.
3. Write `config.json` and `cf-api-token` (README.md, "Configuring it"). The Portal reads them
   within 30 seconds; no restart.

Every later update is `Deploy to Umbrel.bat` alone.

## 2. The Access check in the other four apps

Each app's server now checks Cloudflare Access tokens itself, as a second line behind Cloudflare.
It is **off until both variables are set**. With them set, a request for the public domain
needs a valid token for that app; on the LAN and the tailnet a request without a token still
passes (`ALLOW_LAN` defaults to true).

Deploy the new images first (each app's `Deploy to Umbrel.bat`). The check stays off until the
compose change below, so the order is safe.

Add to the `server` service of each app's `docker-compose.yml`. Each app gets **its own AUD tag**:

### `umbraxakar-chaos-engine/docker-compose.yml`

```yaml
    environment:
      - DATA_DIR=/data
      - CF_ACCESS_TEAM_DOMAIN=<team>.cloudflareaccess.com
      - CF_ACCESS_AUD=<AUD tag of the engine.umbraxakar.com Access application>
```

### `umbraxakar-chaos-maps/docker-compose.yml`

```yaml
    environment:
      - DATA_DIR=/data
      - CF_ACCESS_TEAM_DOMAIN=<team>.cloudflareaccess.com
      - CF_ACCESS_AUD=<AUD tag of the maps.umbraxakar.com Access application>
```

### `umbraxakar-codex/docker-compose.yml`

The Codex has no `environment` today. Add one after `restart: on-failure`; the "Stateless on
purpose" comment stays true, since these are settings, not data:

```yaml
    environment:
      - CF_ACCESS_TEAM_DOMAIN=<team>.cloudflareaccess.com
      - CF_ACCESS_AUD=<AUD tag of the codex.umbraxakar.com Access application>
```

### `umbraxakar-olympus/docker-compose.yml`

Olympus has no `environment` today:

```yaml
    environment:
      - CF_ACCESS_TEAM_DOMAIN=<team>.cloudflareaccess.com
      - CF_ACCESS_AUD=<AUD tag of the olympus.umbraxakar.com Access application>
```

**Done for Olympus on 14 December 2026 (store version 1.0.1).** Olympus keeps Umbrel's login
in its `app_proxy` for the LAN and the tailnet. That login cannot sit behind the tunnel: it
redirects to `<host>:2000`, which does not exist on `olympus.umbraxakar.com`. So the tunnel's
`olympus` route points at `http://umbraxakar-olympus_server_1:7403`, the container itself, and
Access is the only login on the public hostname (`deploy/cloudflare/RUNBOOK.md`, section 6).

### Optional, per app

```yaml
      - PUBLIC_DOMAIN=umbraxakar.com   # the default; set only if the domain changes
      - ALLOW_LAN=false                # every request needs a token, LAN included
```

Then bump each app's `umbrel-app.yml` `version` (patch) with a release note such as "Checks
Cloudflare Access tokens on the public domain", push, and **update** each app from the Umbrel
app store: umbreld regenerates its compose file only on install and on update.

## 3. Check it on the box

With the check on, a request that names the public domain without a token must be refused, and
the LAN must still work:

```
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: maps.umbraxakar.com' http://umbrel.local:7401/control   # 403
curl -s -o /dev/null -w '%{http_code}\n' http://umbrel.local:7401/control                                   # 200
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: maps.umbraxakar.com' http://umbrel.local:7401/api/health # 200
```

The first line also proves that Umbrel's `app_proxy` passes the `Host` header through. If it
answers 200, the proxy rewrote `Host`; the apps also check `X-Forwarded-Host`, and every request
through Cloudflare carries a token regardless, but report it.

The tunnel must not override the `Host` header (leave "HTTP Host Header" empty in the tunnel's
public hostname settings), so the apps see the public hostname.
