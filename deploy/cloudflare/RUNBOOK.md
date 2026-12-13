# Putting the Umbraxakar sites on umbraxakar.com

Cloudflare Tunnel carries traffic from the internet to the Umbrel without opening a port on the
router. Cloudflare Access checks who someone is, and which sites they may open, **before** a request
reaches the box. A site someone is not allowed is unreachable for them, not merely hidden.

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

**Zero Trust → Settings → Authentication → Login methods.**

- **One-time PIN** is on by default. Someone types their email address and receives a code.
  Nobody needs a password or an account anywhere. This is enough to start.
- Optional: add **Google** as well, so players with Gmail sign in with one click.

## 3. Groups

**Zero Trust → Access → Access groups → Add a group.**

| Group | Include rule |
|---|---|
| `DM` | Emails: your own address |
| `Players` | Emails: leave empty for now |

Every policy below refers to these groups, never to raw addresses. Giving or removing access
later is then a matter of editing a group.

## 4. Access applications: before any route exists

**Zero Trust → Access → Applications → Add an application → Self-hosted.** For each row below,
set the name and domain, add one policy (**Action: Allow**, **Include: Access group `DM`**), and
save. A session duration of 1 week is comfortable for the table.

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

**Write down:** each application's **Application Audience (AUD) Tag** from its Overview tab
(all except the catch-all). Each app checks that its requests carry its own AUD tag.

## 5. The tunnel

1. **Zero Trust → Networks → Tunnels → Create a tunnel → Cloudflared.** Name it `umbrel`.
2. Cloudflare shows an install command containing a long **token**. Copy only the token.
3. On the Umbrel dashboard, install **Cloudflare Tunnel** from the App Store (the official store
   app, by Radiokot), open it and paste the token there.
   **The token is a secret.** It goes into the Umbrel app only, never into chat, a file in the
   repo or the public store repo.
4. Back in Cloudflare the tunnel should show **Healthy**. Do not add routes yet if step 4 is not
   finished.

## 6. Routes (public hostnames)

**On the tunnel → Public Hostname (or "Published application routes") → Add**, one per app.
Leave the Portal out until it is deployed.

| Subdomain | Domain | Service |
|---|---|---|
| `maps` | `umbraxakar.com` | `http://192.168.0.9:7401` |
| `engine` | `umbraxakar.com` | `http://192.168.0.9:7400` |
| `codex` | `umbraxakar.com` | `http://192.168.0.9:7402` |
| `olympus` | `umbraxakar.com` | `http://192.168.0.9:7403` |
| *(empty)* | `umbraxakar.com` | `http://192.168.0.9:7404`, once the Portal is deployed |

`192.168.0.9` is the Umbrel's address on the home network today. **Reserve it in the router's
DHCP settings** so it never changes; otherwise every route breaks the day it does. The tunnel
runs in a container, where `umbrel.local` does not resolve.

## 7. Check it

1. Open a private window and go to `https://maps.umbraxakar.com`.
2. Cloudflare's sign-in page appears. Enter your email, then the code you receive. Chaos Maps
   opens over HTTPS, and the folder library now works, because HTTPS is a secure context.
3. In another private window, try an email address that is not in `DM`. Cloudflare must refuse it
   before the app ever loads.

## 8. Hand these back to Claude

Nothing below is a secret except the API token, which goes into a file on the Umbrel, never into
chat.

| Value | Where it is | What it is for |
|---|---|---|
| Team domain | Step 1 | Every app verifies the sign-in against it |
| AUD tag per app | Step 4, each app's Overview | Each app checks its requests carry its own tag |
| Account ID | Dashboard home, right-hand column | The Portal reads the Access policies |
| API token | See below | The Portal reads which apps each user may open |

**The Portal's API token:** go to **My Profile → API Tokens → Create Token → Custom**, scoped to
this account, **read-only**. The exact permissions are in the Portal's `README.md` once it is
built. Write the token straight into the Portal's data folder on the Umbrel (the README gives
the exact command), so it never passes through chat or the repo.

---

## Later: letting players in

1. Add the player's email to the **Players** group.
2. On each app they may use, edit its policy to **Include: `DM` or `Players`**.

The Portal reads those same policies, so the player's landing page shows exactly those apps and
nothing else appears in its HTML. There is no second list to keep in step.

## Decisions still open

- **The home network.** `umbrel.local:7401` and the other addresses keep working without a
  sign-in on the LAN and over Tailscale. Each app can be told to refuse those too
  (`ALLOW_LAN=false`).
- **Olympus asks for the Umbrel password** on top of Access, because its Umbrel app keeps
  umbrelOS's own login proxy (`PROXY_AUTH_ADD` is not set to `false` the way it is for the other
  three apps). That is fine while only the DM uses it. Turning it off would make Access the only
  gate.
- **A TV with its own browser.** Chaos Maps' TV window is a second window of the laptop's browser,
  so it shares the sign-in. A smart TV running its own browser would have to sign in by itself.
