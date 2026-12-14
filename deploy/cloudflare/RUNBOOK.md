# Putting the Umbraxakar sites on umbraxakar.com

Cloudflare Tunnel carries traffic from the internet to the Umbrel without opening a port on the
router. Cloudflare Access checks who someone is, and which sites they may open, **before** a request
reaches the box. A site someone is not allowed is unreachable for them, not merely hidden.

> **Done on 13 December 2026, steps 1 to 7.** What exists now, the AUD tags, how players sign in
> and what is left are in [`access-apps.md`](access-apps.md). This file stays as the recipe for
> rebuilding it. The dashboard paths below are the ones the dashboard actually had then.

These steps happen in the Cloudflare and Umbrel dashboards, which only the DM can sign in to.
**Do them in this order.** Every hostname is behind Access before the tunnel is given a single
route, so nothing is ever reachable unprotected, not even for a minute.

| Hostname | App | Umbrel port |
|---|---|---|
| `umbraxakar.com` | Portal (the landing page, new) | 7404 |
| `maps.umbraxakar.com` | Chaos Maps | 7401 |
| `engine.umbraxakar.com` | Chaos Engine | 7400 |
| `codex.umbraxakar.com` | Codex | 7402 |
| `olympus.umbraxakar.com` | Olympus | 7403 |

---

## 1. Zero Trust organisation

1. In the Cloudflare dashboard, open **Zero Trust**.
2. Choose a **team name**. It becomes `<team>.cloudflareaccess.com`, the sign-in page players
   see. `umbraxakar` is a good choice if it is free.
3. Choose the **Free** plan (up to 50 users). Cloudflare may ask for a payment method even on
   the free plan.

**Write down:** the team domain, `<team>.cloudflareaccess.com`.

## 2. How people sign in

**Zero Trust → Integrations → Identity providers.**

- **One-time PIN** is on by default. Someone types their email address and receives a code.
  Nobody needs a password or an account anywhere. This is enough to start.
- Optional: add **Google** as well, so players with Gmail sign in with one click.

## 3. Groups

**Zero Trust → Access controls → Policies → Rule groups → Add a group.**

| Group | Include rule |
|---|---|
| `DM` | Emails: your own address |
| `Players` | Emails: `nobody@example.com` (a group needs a rule; this placeholder matches no one) |

Every policy below refers to these groups, never to raw addresses. Giving or removing access
later is then a matter of editing a group.

Then **Policies → Reusable policies → Add a policy**: `DM only`, Action Allow, Include
**Access rule groups** → `DM`, session 1 week. Every app below uses this one policy.

## 4. Access applications: before any route exists

**Zero Trust → Access controls → Applications → Add an application → Self-hosted and
private.** For each row below, set the subdomain and domain (`*` as the subdomain for the
catch-all, empty for the Portal), choose **Add existing policy → DM only**, set the name, and
create it.

| Application name | Domain | Notes |
|---|---|---|
| Umbraxakar: catch-all | `*.umbraxakar.com` | Protects any subdomain added later and forgotten. Keep it DM-only forever. |
| Portal | `umbraxakar.com` | |
| Chaos Maps | `maps.umbraxakar.com` | |
| Chaos Engine | `engine.umbraxakar.com` | |
| Codex | `codex.umbraxakar.com` | |
| Olympus | `olympus.umbraxakar.com` | |

A specific hostname takes priority over the wildcard, so each app follows its own policy, and
anything else under `umbraxakar.com` falls through to DM-only.

**Write down:** each application's **Application Audience (AUD) Tag**: open the app →
**Additional settings** → the **AUD tag** filter button (all except the catch-all). Each app checks that its requests carry its own AUD tag.

## 5. The tunnel

1. **Networking → Tunnels → Create Tunnel** (Tunnels moved out of Zero Trust). Name it `umbrel`.
2. Cloudflare shows an install command containing a long **token**. Choose **Docker** as the
   operating system: the command then ends in `--token <token>`. Copy only the token.
3. On the Umbrel dashboard, install **Cloudflare Tunnel** from the App Store (the official store
   app, by Radiokot), open it and paste the token there.
   **The token is a secret.** It goes into the Umbrel app only, never into chat, a file in the
   repo or the public store repo.
4. Back in Cloudflare the page reports **Tunnel connected successfully** and **Continue** comes
   alive; the tunnel list shows it **Healthy**. Do not add routes yet if step 4 is not finished.

## 6. Routes (public hostnames)

**Networking → Tunnels → `umbrel` → Routes → Add route → Published application**, one per app.
Leave the Portal out until it is deployed. Leave the additional settings at their defaults
(the Host header passes through unchanged, which the apps' token check relies on).

| Subdomain | Domain | Service |
|---|---|---|
| `maps` | `umbraxakar.com` | `http://10.21.0.1:7401` |
| `engine` | `umbraxakar.com` | `http://10.21.0.1:7400` |
| `codex` | `umbraxakar.com` | `http://10.21.0.1:7402` |
| `olympus` | `umbraxakar.com` | `http://umbraxakar-olympus_server_1:7403` (see below) |
| *(empty)* | `umbraxakar.com` | `http://10.21.0.1:7404`, once the Portal is deployed |

`10.21.0.1` is the Umbrel itself, as seen from `umbrel_main_network` (subnet `10.21.0.0/16`),
the Docker network the Cloudflare Tunnel app's connector container sits on. Every app's
published port answers there, and the address does not depend on the router, so no DHCP
reservation is needed and the router's admin login never comes into it. Checked on
13 December 2026 with `wget` from inside `cloudflared_connector_1`: all four ports answered on
both `10.21.0.1` and the LAN address `192.168.0.9`. The tunnel runs in a container, where
`umbrel.local` does not resolve. If an umbrelOS update ever renumbers that network, check it
with `docker network inspect umbrel_main_network` and the gateway it reports.

**Olympus is the exception: its route skips port 7403.** Olympus keeps Umbrel's own login in
front of it, and that login answers a visitor who is not signed in with a redirect to
`<the host they typed>:2000/app-auth`. On the LAN that is `umbrel.local:2000`, Umbrel's sign-in
page. Through the tunnel it is `olympus.umbraxakar.com:2000`, which does not exist, so the site
fails to load right after the Cloudflare sign-in. The route goes straight to the Olympus
container instead, which the connector reaches by name on `umbrel_main_network`: Cloudflare
Access is the login there, and Olympus checks the token itself. On the LAN and the tailnet,
`:7403` still goes through Umbrel's login. Found and changed on 14 December 2026.

## 7. Check it

1. Open a private window and go to `https://maps.umbraxakar.com`.
2. Cloudflare's sign-in page appears. Enter your email, then the code you receive. Chaos Maps
   opens over HTTPS, and the folder library now works, because HTTPS is a secure context.
3. In another private window, try an email address that is not in `DM`. Cloudflare must refuse it
   before the app ever loads.

## 8. The values the apps and the Portal need

All collected on 13 December 2026 except the API token; they are in `access-apps.md`.

Nothing below is a secret except the API token, which goes into a file on the Umbrel, never into
chat.

| Value | Where it is | What it is for |
|---|---|---|
| Team domain | Step 1 | Every app verifies the sign-in against it |
| AUD tag per app | Step 4, each app's Additional settings | Each app checks its requests carry its own tag |
| Account ID | Dashboard home, right-hand column | The Portal reads the Access policies |
| API token | See below | The Portal reads which apps each user may open |

**The Portal's API token:** go to **My Profile → API Tokens → Create Token → Custom**, scoped to
this account, **read-only**. The exact permissions are in the Portal's `README.md` once it is
built. Write the token straight into the Portal's data folder on the Umbrel (the README gives
the exact command), so it never passes through chat or the repo.

---

## Later: letting players in

Players sign in with an emailed code: no Cloudflare account, no password.

1. Once: create a reusable policy `Players` (Allow, Include rule group `Players`), and add it
   with **Add existing policy** to each app players may use, beside `DM only`.
2. Each player: add their email to the **Players** rule group.

The full steps, and how to take someone out again, are in `access-apps.md`.

The Portal reads those same policies, so the player's landing page shows exactly those apps and
nothing else appears in its HTML. There is no second list to keep in step.

## Decisions still open

- **The home network.** `umbrel.local:7401` and the other addresses keep working without a
  sign-in on the LAN and over Tailscale. Each app can be told to refuse those too
  (`ALLOW_LAN=false`), once its `CF_ACCESS_*` values are wired in.
- **Olympus has two logins, one per way in.** Its Umbrel app keeps umbrelOS's own login proxy
  (`PROXY_AUTH_ADD` is not set to `false` the way it is for the other three apps), so the LAN and
  the tailnet need the Umbrel password. That login cannot work through the tunnel (section 6), so
  the public hostname skips it and uses Cloudflare Access alone, with Olympus checking the token.
- **A TV with its own browser.** Chaos Maps' TV window is a second window of the laptop's browser,
  so it shares the sign-in. A smart TV running its own browser would have to sign in by itself.
