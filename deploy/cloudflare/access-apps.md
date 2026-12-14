# Cloudflare: what exists and how to run it

Set up on 13 December 2026. `RUNBOOK.md` beside this file is how it was built
from nothing; this file is what is there now, how players get in, and what is
left to do.

None of the values here is secret. An AUD tag only names which application a
token was issued for; the apps check each token's signature against
Cloudflare's public keys. The two secrets in this setup, the **tunnel token**
and the **Portal's API token**, are never written in this repo.

## Where things stand

| Piece | State |
|---|---|
| Domain `umbraxakar.com` | On Cloudflare |
| Zero Trust team | `umbraxakar.cloudflareaccess.com`, Free plan (up to 50 users) |
| Sign-in | One-time PIN by email, nothing else |
| Access apps | Six, every one **DM only** |
| Tunnel `umbrel` | Connected, running in the Umbrel's Cloudflare Tunnel app |
| Routes | `maps`, `engine`, `codex`, `olympus` |
| Portal on `umbraxakar.com` | Access app exists; the Portal is not deployed and has no route yet |
| Apps checking the token themselves | Olympus only (store version 1.0.1); the other AUD tags are not wired in yet |
| Players | None yet |

**Checked on 13 December 2026.**
- Every route answers an unsigned visitor with a redirect to
  `umbraxakar.cloudflareaccess.com`, carrying that app's own AUD tag.
- A hostname with no route (`nothing-here.umbraxakar.com`) does not resolve.
- The DM signed in from a private window and Chaos Maps loaded and worked
  over `https://maps.umbraxakar.com`.

## Identifiers

- Account ID: `9430a20a44f4a444e10e03ab390e034e`
- Team domain: `umbraxakar.cloudflareaccess.com`. This is the value of
  `CF_ACCESS_TEAM_DOMAIN` in every app.
- Tunnel: `umbrel`, ID `68d42088-33eb-4c90-b087-b05501c4ba77`

## Rule groups

| Group   | Include | Used by |
|---------|---------|---------|
| DM      | Emails: the DM's own address | the "DM only" policy |
| Players | Emails: `nobody@example.com`, a placeholder until players are added | nothing yet |

Policies name groups, never addresses. Giving or taking away access is an edit
to a group.

## Reusable policies

| Policy  | Action | Include | Session |
|---------|--------|---------|---------|
| DM only | Allow  | rule group DM | 1 week |

A "Players" policy (Allow, Include rule group Players) does not exist yet. It
is created the first time a player is let in (see below).

## Access applications

All are self-hosted.

| Application          | Hostname                 | Policies | `CF_ACCESS_AUD` |
|----------------------|--------------------------|----------|-----------------|
| Umbraxakar catch-all | `*.umbraxakar.com`       | DM only, **for good** | (none) |
| Portal               | `umbraxakar.com`         | DM only  | `e254e3bb9e68953a2bc68602102b122946b8add4df6c88f9e62bc8af576fa40f` |
| Chaos Maps           | `maps.umbraxakar.com`    | DM only  | `d171d484683ce659dcd10c506f76b7841f39c75aefab2f938abe115347bd1c30` |
| Chaos Engine         | `engine.umbraxakar.com`  | DM only  | `2badd4acf04901b4f93bf896f58819509e43c3152414b192e8fa736b5016c977` |
| Codex                | `codex.umbraxakar.com`   | DM only  | `91ebf78b2906ef178765486d8ac2eb34f15e01917d2ab72f9f8426beb7d01d22` |
| Olympus              | `olympus.umbraxakar.com` | DM only  | `705146e9e37608f535f3f5918f21c42b6352034a989a4783db9de493f5c2cc55` |

The catch-all needs no AUD tag. It only guards subdomains that have no app of
their own, so that one added later and forgotten is never open.

## Tunnel routes

| Hostname                 | Service                 |
|--------------------------|-------------------------|
| `maps.umbraxakar.com`    | `http://10.21.0.1:7401` |
| `engine.umbraxakar.com`  | `http://10.21.0.1:7400` |
| `codex.umbraxakar.com`   | `http://10.21.0.1:7402` |
| `olympus.umbraxakar.com` | `http://umbraxakar-olympus_server_1:7403` |
| `umbraxakar.com`         | *to add:* `http://10.21.0.1:7404`, once the Portal is deployed |

**Why `10.21.0.1` and not the Umbrel's home-network address.**
- `10.21.0.1` is the Umbrel itself, seen from `umbrel_main_network`
  (`10.21.0.0/16`). That is the Docker network the tunnel's container,
  `cloudflared_connector_1`, sits on.
- The router does not hand out that address, so the routes survive the router
  giving the Umbrel a new LAN address. No DHCP reservation is needed, and the
  router's admin login never comes into it.
- The router is an ARRIS, and its admin password was not to hand.
- `umbrel.local` does not resolve inside the container.
- Checked with `wget` from inside `cloudflared_connector_1`: all four ports
  answered on both `10.21.0.1` and `192.168.0.9`.
- If an umbrelOS update ever renumbers the network, read the new gateway from:

  ```
  ssh umbrel@umbrel.local 'docker network inspect umbrel_main_network -f "{{range .IPAM.Config}}{{.Gateway}}{{end}}"'
  ```

  Then edit the four routes in the Cloudflare dashboard.

## How players sign in

Players need **no Cloudflare account**, no password and nothing to install.

1. They open a site, say `https://codex.umbraxakar.com`.
2. Cloudflare's sign-in page asks for their email address.
3. If that address is in a group the site allows, Cloudflare emails them a
   code. They type it in and the site opens.
4. The sign-in lasts a week. After that they type their address and a new code
   again.

An address that is not on the list gets a refusal from Cloudflare, before
anything reaches the Umbrel. A site a player is not allowed is unreachable for
them, not merely hidden.

If the codes become a nuisance, a "Sign in with Google" button can be added
beside them. The place is Zero Trust → Integrations → Identity providers, and
the Free plan allows it. Players then sign in with their Google account, still
without a Cloudflare one.

## Letting a player in

Undecided so far: which apps players get, and who they are. The likely answer
is Chaos Maps and Codex, but not the Chaos Engine or Olympus.

**The first time:**
1. **Policies → Reusable policies → Add a policy.**
   - Name it `Players`.
   - Action: Allow.
   - Include: Access rule groups → `Players`.
   - Session: 1 week.
2. **Applications →** for each app players should reach, open it and use
   **Add existing policy → Players**. Then save. "DM only" stays where it is
   beside it.

**Each player:**
- **Policies → Rule groups → Players → edit.**
- Add their address to the Emails rule.
- Remove `nobody@example.com` once a real address is in.

**Taking someone out:** remove their address from the group. Their current
sign-in can last up to a week. To end it at once, use **Revoke existing
tokens** on the app's Additional settings → AUD tag. That signs everyone out
of that app, the DM included.

The Portal reads these same policies and groups through Cloudflare's API, so a
player's landing page shows tiles for exactly the apps they may open. Nothing
else appears in its HTML. There is no second list to keep in step.

## Where things are in the dashboard

The dashboard's names have moved on from most guides, including the first
draft of `RUNBOOK.md`:

| What | Where it is now |
|---|---|
| Groups | Zero Trust → Access controls → Policies → **Rule groups** |
| Reusable policies | Zero Trust → Access controls → Policies → **Reusable policies** |
| Access apps | Zero Trust → Access controls → **Applications** |
| An app's AUD tag | open the app → **Additional settings** → AUD tag (filter button) |
| Sign-in methods | Zero Trust → Integrations → **Identity providers** |
| Team name | Zero Trust → Settings |
| Tunnels and routes | **Networking → Tunnels** (moved out of Zero Trust) → `umbrel` → **Routes** |

## What is left

In order:

1. **Wire the AUD tags into the four apps.** Each app's store compose gets
   `CF_ACCESS_TEAM_DOMAIN` and its own `CF_ACCESS_AUD`. Then each app checks
   the Cloudflare token itself and refuses a request on the public domain
   without one.
   - This matters most for the Chaos Engine and Codex, which have no login of
     their own. Until then, Cloudflare Access is their only gate.
   - The values above are not secret and can go into the public store repo.
2. **Deploy the Portal**, write its `config.json` and API token on the Umbrel
   (the Portal's `README.md` has the commands), and add the
   `umbraxakar.com` → `http://10.21.0.1:7404` route.
   - The API token is read-only, with two permissions: "Access: Apps and
     Policies Read" and "Access: Organizations, Identity Providers, and
     Groups Read".
   - The DM creates it and writes it straight to the Umbrel. It never goes
     through chat or the repo.
3. **Let players in**, as above, once the apps and addresses are decided.

Still open, and the DM's call:
- **The home network.** `umbrel.local:740x` and the Tailscale addresses still
  open every app without a Cloudflare sign-in. Each app can be told to refuse
  those too with `ALLOW_LAN=false`. That only takes effect once step 1 is done.
- **Olympus's Umbrel password** guards it on the LAN and the tailnet only. It
  cannot work through the tunnel: Umbrel's login redirects to
  `<host>:2000`, and `olympus.umbraxakar.com:2000` does not exist. So the
  `olympus` route goes straight to the container, past Umbrel's login, and
  Cloudflare Access is the only login on the public hostname. Olympus checks
  the token itself.
- **A smart TV with its own browser** would have to sign in by itself. Chaos
  Maps' TV window, as a second window of the laptop's browser, shares the
  laptop's sign-in.
