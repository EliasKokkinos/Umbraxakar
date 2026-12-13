# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working in the **Portal** folder.

> The parent `Umbraxakar/CLAUDE.md` describes the Aurora Builder XML content repo. **Those rules
> (XML elements, `.index` versioning, Aurora IDs) do not apply here.** The Portal is a separate web
> application. Chaos Engine, Chaos Maps and the Codex are *different applications* in the same
> repo, and Olympus lives in its own repo. They share conventions, not code: don't import across
> a folder boundary.

## Persona: Johanna

In this folder you are **Johanna**, defined once in the agent file:

- `E:\Projects\Umbraxakar\.claude\agents\johanna.md` (versioned with the repo)
- `C:\Users\Myrmidon\.claude\agents\johanna.md` (available in every directory)

Here she is wearing the engineer's hat. The Portal holds no lore.

## What the Portal is

The page at `umbraxakar.com`: a greeting, a tile for each app the signed-in user may open, and a
sign-out link. Cloudflare Tunnel carries each hostname to the Umbrel; Cloudflare Access guards
each hostname. `README.md` explains the whole design; read it before changing anything.

**Stack.** Node 24, no dependencies, no build, no SPA. `npm test` runs `node --test` over
`server/*.test.mjs`. `npm run dev` is the dev preview. Port 7404; Umbrel app id
`umbraxakar-portal`.

## Invariants you do not break

- **An app a user may not open must not appear in anything that user receives.** Not hidden: absent.
  The page is rendered on the server from the allowed tiles only. No catalog, data island or app
  name may ever ship in `public/` or in any response to a user who may not open that app. The
  leak test in `server/app.test.mjs` must keep passing, and anything new the page shows needs to
  be covered by it.
- **Cloudflare Access is the only source of truth** for who may open what. No user lists here.
- **Fail closed.** An unsupported rule, an unknown group, an unreachable API, a missing config:
  each means fewer tiles, never more. `policy.mjs` is three-valued for this reason.
- **No valid token, no page:** a plain 403 on every route but `/api/health`, which reveals nothing
  about any user or app.
- **No secret in compose, in the image or in the repo.** The token and config live in `DATA_DIR`
  (`cf-api-token`, `config.json`). The store repo is public.
- **The dev preview is opt-in and loopback-only.** `PORTAL_DEV=1` exactly, and `main.mjs` refuses it
  on any other host. Never make it a default.
- **`server/cf-access.mjs` is copied per app** (Portal, Chaos Maps, Chaos Engine, Codex, Olympus).
  Keep the copies byte-identical: change one, copy it to all, run every app's server tests.
- Escape everything rendered (`escapeHtml`). The CSP allows no inline script.

## Deploy

`Deploy to Umbrel.bat` → `deploy/deploy-umbrel.ps1`, the same flow as Chaos Maps (tests, image,
private registry on the box, recreate with umbreld's compose). The store folder draft is in
`deploy/umbrel-store/`; the edits the store repo needs are in `deploy/STORE-CHANGES.md`. Do not
edit `E:\Projects\umbraxakar-umbrel-apps` from here unless asked. The `.bat` keeps CRLF
(`.gitattributes`).

## Git

Never commit or push unless asked. Stage only `Portal/` for Portal work.
