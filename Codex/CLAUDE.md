# CLAUDE.md

Guidance for working in the **Codex** folder.

> The parent `Umbraxakar/CLAUDE.md` describes the Aurora Builder XML content repo. **Those rules (XML elements, `.index` versioning, Aurora IDs) do not apply here.**
>
> `Chaos Maps/` and `Chaos Engine/` are *different applications* in the same repo. The three share conventions and a visual language, not code. Don't import across the folder boundary.

In this folder you are **Johanna** — see `E:\Projects\Umbraxakar\.claude\agents\johanna.md`, the single source of truth for the persona and the canon law.

---

## What the Codex Is

A browsable directory of every NPC the Iron Company has met: a searchable, filterable roster with a dossier behind each name — and, since November 2026, **The Forge**, a work order page that prices a smithing commission in the DM's arithmetic. Since December 2026 it also has three ledger pages built the same way as the roster: **The Company** (the player characters), **Items** (what the party has found) and **Abilities** (boons, gifts, titles, feats, spells and subclass features). Planned as the third Umbrel app (id `umbraxakar-codex`, port **7402**; Chaos Engine owns 7400, Chaos Maps 7401).

**Built so far: the parser, the roster and record screens, the Forge, and the Company, Items and Abilities pages.** Deployed as an Umbrel app since 21 November 2026 (see *Hosting on Umbrel*). `.claude/launch.json` at the repo root starts the dev server for the browser pane.

---

## The one rule that matters

**The dossier is the table of record. The Codex is generated from it and never kept beside it.**

`NPC/npc-detailed.md` in the campaign archive is the only place a fact about an NPC lives. This folder parses that file. It does not hold a copy, it does not hold corrections, and it does not hold NPCs the archive does not. When something is wrong on the site, it is wrong in the archive — fix it there and rebuild.

The same holds for the three ledger pages. Each fact has one source of record, and the Codex joins them at build time without keeping a copy:

| Fact | Source of record |
|---|---|
| Who plays whom, standing, divine titles, the roster's notes | `Players/_roster.md` |
| A character's own record (header facts, sections) | the one dossier in `Players/<Folder>/` whose file name is made of the folder's words |
| That an item was found, who carries it, its story | `Loot/loot.md` |
| That a boon was granted, to whom, when, its story | `Loot/boons.md` |
| Mechanics: rarity, attunement, damage, spell level, the rules text, what grants what | the Aurora XML in `core/*.xml` (read, never written) |
| A character's portrait (where they have no NPC record with one) and latest character sheets | the players' own folder, `Book of the Fallen Flight of Dragons/Players/` (not the AI archive's `Players/`), read only |

A disagreement between two sources is a cross-check finding for the DM, never a correction in the Codex.

---

## Architecture

### Stack and commands
- Pure **TypeScript ~6.0** with **Vitest 5**. Node >= 24.15.
- `npm test` runs the suite once. `npm run test:watch` watches.
- `npm start` runs the dev server on port **7402**. `npm run build` builds for production.
- `npm run build:data` parses the archive and writes `npcs.player.json`, `npcs.dm.json` and `npcs.json`, and the same three for `players`, `items` and `abilities`. It takes a dossier path as its first argument, or reads `CODEX_DOSSIER`, and defaults to the Nextcloud archive. The ledger sources are read from `CODEX_ARCHIVE` (default: the archive root above the dossier) and `CODEX_AURORA` (default: `core/` in this repo). The Company's portraits and sheets come from `CODEX_PLAYERS_FOLDER` (default: the campaign's `Players/` in Nextcloud, beside the AI archive); a missing folder prints a note and builds the Company without them, never a failed build.
- **The build refuses a leak.** After writing the ledger payloads it collects every DM-only string the new sources hold (`dmOnlyLedgerText`) and searches the serialised player payloads for each; one hit and it exits non-zero without a usable build.
- **`npm run build:player` is what ships.** It regenerates `npcs.json`, `players.json`, `items.json` and `abilities.json` from the *player* payloads and then builds. A plain `npm run build` ships whatever those files happen to hold, which during development is the DM build.
- The build **exits non-zero on a cross-check error** so a deploy script can refuse a dossier that would route two people to one page. Review-level findings print and do not fail it; they need a person, not a gate.

### Hosting on Umbrel
The Codex is an **Umbrel app**: id `umbraxakar-codex`, port **7402**, installed from the community store at `https://github.com/EliasKokkinos/umbraxakar-umbrel-apps` (local clone `E:\Projects\umbraxakar-umbrel-apps`), where its manifest, compose and dashboard icon live. It follows Chaos Maps exactly; `Chaos Maps/CLAUDE.md` explains the private registry and the PowerShell traps, and none of that is repeated here.
- `Deploy to Umbrel.bat` runs `deploy/deploy-umbrel.ps1`: every test, `build:player`, the image, a ship into the box's registry, and a recreate of the app's container. On a box where the app is not installed yet it stops after the registry and says to install it from the store.
- **The Umbrel serves the player edition, always.** There is no login in front of the app, so the script builds with `build:player`, then reads `audience` out of each built payload (`npcs.json`, `players.json`, `items.json`, `abilities.json`) and refuses to ship anything but `player`. **Then it checks the files beside them:** `tools/check-dist.mjs` lists every file under `portraits/` and `company/` in `dist/` that no shipped payload names (a DM-only sheet, a withheld or unmet NPC's picture, anything dropped into `public/` by hand) and the script refuses to ship if there is one. Its tests are `tools/dist.check.mjs`, run by `npm run test:serve` with the server's. Afterwards it runs `build:data` again so the dev server on the PC is back on the DM payload.
- **A cross-check error stops the deploy**, because `build:data` exits non-zero. That is the gate working: fix the dossier, not the script.
- `tools/serve.mjs` is the static server in the image, copied from Chaos Maps, plus two content types of its own: `.pdf` (so a character sheet opens in the browser's viewer) and `.dnd5e` (served as a download). Its tests are `tools/serve.check.mjs` (`npm run test:serve`, Node's own runner). The file is deliberately not named `*.test.*`, which Vitest would pick up and fail on.
- The container is stateless: no volume, nothing to back up.
- **Cloudflare Access.** The Codex is also published at `codex.umbraxakar.com` through a Cloudflare Tunnel behind Cloudflare Access (`Portal/README.md`). `tools/serve.mjs` checks the token itself as well, with `tools/cf-access.mjs`, a byte-identical copy of the Portal's verifier (the Dockerfile and `.dockerignore` must ship it). **The LAN policy:** off unless `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD` are both set. With them, a request carrying a `Cf-Access-Jwt-Assertion` header, or naming `umbraxakar.com` or a name under it (`PUBLIC_DOMAIN`), needs a valid token for the Codex's AUD or gets 403; a request without a token on a home or tailnet address (`umbrel.local`, the box's IP, the Tailscale IP, `localhost`) still passes unless `ALLOW_LAN=false`; any other address without one is refused; `/api/health` is always open. Access does not change what the image holds: it is still the player edition, always.

### Layout
`src/app/dossier/` is the **pure parser**. **Nothing in it may import Angular.**
- `arcs.ts` — Roman numerals and arc references. The Prologue is arc 0.
- `dossier.ts` — the record types and `parseDossier`.
- `audience.ts` — the player/DM split, and `dmOnlyText` for the leak test.
- `consistency.ts` — cross-entry checks.
- `fixture.ts` — a small dossier in the real file's exact shape, used by every spec.
- Specs sit next to the code.

`src/app/roster/` and `src/app/record/` are the two dossier screens, and `src/app/data/codex-store.ts` is their only state.
- `roster/filtering.ts` — search, filters and sort. Pure, no Angular.
- `roster/presentation.ts` — tier captions, status tone, arc ranges, the dossier's inline markdown (`inlineHtml`, `plainText`), the card model and `openRecordId`. Pure, no Angular. **`statusTone` judges the subject's own state:** a death word counts only where it opens a clause ("Dead.", "**Killed in Arc X**", "Presumed destroyed"), so "the sword's dead" or "His son is dead" does not mark someone dead. **Every status, summary and passage goes through `inlineHtml` or `plainText`;** an asterisk is never shown raw.
- `roster/roster-screen.*` — the toolbar (search, Standing pills with counts and "All", the tally) and the cards, grouped by tier when sorted by tier. It stays mounted while records open and close beside it.
- `record/record-panel.*` — one dossier, as a panel docked to the right of the roster. It is the roster's child route `/npc/:id`, so a pasted link opens the roster with that record docked and back/forward move between records. Closing navigates to `/`; Esc closes it, unless the lightbox is open, when Esc closes the picture first. No previous/next keys: the DM has not asked for them.
- `app.*` — the frame, after Olympus: a sidebar (the five rooms: Roster, The Company, Items, Abilities, The Forge; the tiers as filter rows with counts on the roster, the audience switch in a DM build) and a top bar (breadcrumb, theme toggle). `shell/icon.ts` holds the line icons; `data/theme.ts` and `data/theme-choice.ts` the light/dark choice, which follows the system until the toggle is used and is then remembered in this browser's `localStorage`, never in the payload.

`src/app/forge/` is **The Forge**, the third screen (`/forge`): a work order for the Castle Forge that prices a commission in the DM's own smithing arithmetic. It shares the Codex's chrome and nothing else; it never touches the dossier parser or the NPC payload. `docs/forge-plan.md` is its spec and the record of the decisions behind it.
- `forge/rules.ts` — the law: `price(commission, catalogue) → Ledger`. Pure, no Angular. **`rules.spec.ts` holds the DM's two table rulings (January 2023, March 2024) verbatim and the engine reproduces every number in them.** A change to the arithmetic that breaks a fixture is a change to the law, and the DM decides those, not the code. Besides the DCs it states what the page shows: every step's bands with the chance of landing in each (the floor included; a study or smith roll is two bands, made or not), the d20 face needed (never below 2, never above 20), the faces of the die (`dieFaces`), and on a favoured line the surcharge it waived.
- `forge/catalogue.ts` — the types for `public/forge.json` and `validateCatalogue`, which refuses a catalogue that breaks the house rules. Pure, no Angular.
- `forge/commission.ts` — the commission model and `describe`, the one-sentence rendering the Copy button hands to Discord. Pure, no Angular.
- `forge/forge-screen.*` — the page, since 17 November 2026 draft A of `docs/forge-redesign/` ("The Bench Ticket"): a labelled order form on the left, the commission sentence as output with Copy, and one receipt per roll (the DC, the chance, the d20 face by face, the bands, then the sum). It replaced the first design, a sentence whose phrases were the controls; `docs/forge-redesign/audit.md` says why. Its own rules: nothing read is under 14px (Olympus's 12.5–13px building blocks take a size step here), control borders use `--border-control` (3:1), and `--text-3` is never used for data. The top band of the die is ink, partial takes amber, the bare magic grey, the floor red; a favoured line is marked with a tick, never with green.
- `public/forge.json` — the catalogue: forge, smith, enchanters, assistants, warrens, materials, items, and every number in the rules. **Fetched at runtime so the DM can change a ruling without a build.** Entries marked `[P]` are proposals; the `open` list is what still awaits the DM.

`src/app/archive/` is the **pure ledger layer** for the Company, Items and Abilities. **Nothing in it may import Angular**, for the same reason as the dossier parser.
- `markdown.ts` — a small reader for the archive's markdown: sections, paragraphs, lists, tables and quotes, each marked `dmOnly` where the archive says so (see the invariants).
- `xml.ts` and `aurora.ts` — a minimal XML reader and the Aurora element model. **Aurora descriptions are HTML and are never passed through:** `toBlocks` converts them to the same blocks the markdown makes, emphasis becomes `**`/`*`, every other tag is reduced to its words, and the result is rendered through `inlineHtml` like everything else. A commented-out element is not read, as Aurora does not load it.
- `players.ts`, `loot.ts`, `boons.ts` — the three archive files' readers.
- `names.ts` — the name join between the archive and Aurora (exact, reordered, prefix or dash segment, base name), refusing a tie.
- `ledger.ts` — `buildLedger`: the join, the publication gates, the cross-links and the cross-check findings.
- `publish.ts` — `dmPayloads`, `toPlayer` (the split; the DM build's player preview runs the same function in the browser), `dmOnlyLedgerText` and `leaks` for the leak tests.
- `sheets.ts` — the Company's character sheets: `chooseSheets` (the latest PDF and the latest Aurora file in a character's folder, and why every other file was passed over), `levelFromName`, `readAuroraCharacter` (a `.dnd5e` is Aurora's XML: name, level, the written fields, the element ids) and `sheetDmOnly`.
- `company-portraits.ts` — `COMPANY_PORTRAITS`, the curated map of character id to a picture in the players' folder (filenames only), and `NEVER_PUBLISHED`, the paths no map may name.
- `fixture.ts` — invented sources in the real files' exact shapes; `testing.ts` joins them for the specs, with invented Company files. Neither is in the tools build.

`src/app/ledger/` holds the three pages, which are one screen and one panel told which page by the route's data.
- `filtering.ts` — the query (text, toolbar pills, sidebar rows, sort), each page's `PageSpec` (its pills, rows, search fields and grouping), `openId` and `pageOf`. Pills are alternatives; sidebar rows are alternatives within a group and must all hold across groups. Pure, no Angular.
- `presentation.ts` — the card and panel models. Every passage, note and cell goes through `inlineHtml`. Pure, no Angular.
- `ledger-screen.*` and `ledger-panel.*` — the roster's twins. `/company`, `/items`, `/abilities` with `/:id` children; Esc closes, focus returns to the card. The page's sidebar rows (divine titles and who plays; rarity and attunement; holders) live in the frame, as the tiers do.
- `data/ledger-store.ts` — the three payloads, a query per page, the link context (what this view can open), and the preview, driven by the roster's audience switch.

`tools/build-codex.ts` is the CLI; `tools/ledger-sources.ts` reads the ledger's files from disk for it, and `tools/company-files.ts` reads the players' folder and writes the Company's portraits and sheets into `public/company/` (gitignored, cleared on every build). It is compiled by `tsconfig.tools.json` into `.codex-build/` (gitignored) and run from there, which is why the parser modules import each other without file extensions.

---

## Invariants you do not break

- **`src/app/dossier/` never imports Angular.** It is pure functions over a string, which is why the parser can be tested against the real archive without a browser.
- **The player payload must not CONTAIN a secret, not merely decline to render one.** A page that hides a secret in its source is a page the party reads with View Source. The split happens in `projectFor` before anything is serialised, and `audience.spec.ts` holds a leak test that stringifies the player build and asserts no DM-only text survives. **Anything new that reaches the player build gets a line in that test.**
- **One payload, chosen at build time.** `assets/npcs.json`, `players.json`, `items.json` and `abilities.json` are the only data files `angular.json` copies into a build, and each holds whichever audience `build:data` wrote. The app never ships both and chooses in the browser: serving the DM payload to a player and hiding it in the client is not hiding it. The DM build's **player preview** toggle is the one exception and is safe, because a DM build holds everything legitimately.
- **Two redaction rules, and only two.** A `> [!DM]` passage is dropped; a record the party has not met is dropped entirely. There is no third visibility level — the Codex is party-only, permanently, which is a decision the DM made and not an omission.
- **Met-ness is stated, not guessed.** An entry that only *implies* the party has not met someone produces a `met-inferred` warning telling the DM to say so outright. Watch the wording: *"not directly involved **since** Arc II"* is about recency and means they were met; *"Not directly engaged"* means they never were.
- **A layered identity is one record, declared in the heading.** The archive already has three ways of saying it and the parser reads all three: slashes (`### Tyr / Thyr`), `*(also Ekatairina / Evelyn / Cassandra)*`, and `*(posing as Bug the Architect)*`. Where someone has a Tier VI row *and* a fuller entry, the row becomes `See Tier N` and resolves through the aliases. Thetas and the Panion Seer were two records in the roster until the heading said `### The Panion Seer / Thetas`. `undeclaredAliases` catches the next one: an entry whose prose says `**He is X**` while its heading does not carry X.
- **A bad Roman numeral returns null, never zero.** A typo in the archive must surface as a warning, not as an entry that silently sorts to the front of the roster.
- **`crossCheck` reports suspects, not verdicts.** It cannot know whether two sentences agree; it puts a claim next to the other entry's status so a person can look. A clean run means "nothing obvious", never "correct".
- **The ledger pages obey the same split, and more of it.** On top of the two redaction rules (a `[!DM]` passage, a thing the party has not met), `markdown.ts` reads the archive's own wording for a DM-only passage: `DM note`, `DM-only`, `known only to`, `to be told to him/her/them`, `not to be stated`, and on a heading `from (the) DM`. A marked heading takes everything under it. **A citation of the DM is not a secret:** "DM noted", "owed by DM" and "*(DM ruling, date)*" are published, because the archive publishes them.
- **Aurora alone never publishes anything.** An item reaches the player payload only if `loot.md` records it; an ability only if `boons.md` grants it, a player-visible part of a dossier names it, the roster gives the title, or an Aurora `<grant>` comes from something already granted or found. Everything else in Aurora stays in the DM payload, flagged, and the cross-check lists it. A title the roster marks *Pending* is not granted on that alone.
- **Never published, in either build:** `loot.md`'s *Pending / Outstanding Loot* (working notes), `Players/_pending.md` (the DM's debt ledger; plans), `Players/_downtime.md` (table rules), the DM's play aids in a DM-run character's folder, the archive's own PDFs (the character sheets come from the players' folder, under the rules above), `_Discord/`, and anything under `DM/`.
- **Holders are stated, never inferred.** An item has a holder only under a holder heading in `loot.md`'s *Assigned Items*, or in the Prologue's Recipient column. A stash item has none, whatever its note says ("for X when he wants it"), and an italic row under a character (a project, a missing piece) is listed, not carried. Nothing in the Codex proposes where loot should go: the players divide it and the DM does not make tailor-made loot.
- **Suspected stays suspected.** The roster's notes are shown in its own words, never summarised into a fact.
- **Anything new that reaches a ledger player payload gets a line in the leak tests:** `archive/publish.spec.ts` (each kind of secret) and `dossier/audience.spec.ts` (each payload stringified).
- **The Company's portraits and sheets.** A character with an NPC record that has a portrait shows that portrait (the same face across the Codex), and in the player build only where that NPC is published; everyone else gets the picture `COMPANY_PORTRAITS` names, by filename, chosen by eye where the file is not named for the character. Never an item, a familiar, a friend, a class reference sheet or a play aid; never `Johanna Tattoo.jpg` (the dossier says only Morgran knows that tattoo), which `NEVER_PUBLISHED` refuses outright. Cards take the head-cropped thumbnail, the panel the whole picture with a lightbox (Esc closes the picture first). **Sheets:** per character the latest PDF and the latest Aurora file, each with its own level and date and never reconciled (the panel says so when they differ); `Future/`, the old timeline and copies of `Future/` files are never the current character; `bck/` is used only when it holds the only file of its kind; a PDF without form fields is not a sheet. The PDF opens in a new tab, the Aurora file downloads; nothing is rendered in the app. **A sheet a player made for their own character, fallen ones included, is published. A DM-run character's (Johanna, Anuna) is DM only**, as is any sheet whose file name or Aurora notes carry the archive's DM-only wording. A DM-only sheet is dropped whole from the player payload (`toPlayer`), counted as a secret (`dmOnlyLedgerText`), **and never written to `public/` by a player build**, because `public/` ships wholesale; `check-dist.mjs` is the backstop. A player build likewise deletes the portrait files of NPCs the party has not met. The build prints `[sheet-ahead]` when a published Aurora file holds something no archive source grants: the sheet is the player's own, so it still ships, but the Abilities page has not caught up.
- **Nothing is ever written back to the archive.** The parser reads. Corrections are made by hand in `npc-detailed.md`, where they can be reviewed.
- **Themes live in tokens, and the tokens are Olympus's.** `styles.scss` carries Olympus's tokens unchanged (`--bg`, `--bg-elev`, `--bg-hover`, `--bg-active`, `--border`, `--border-strong`, `--text`, `--text-2`, `--text-3`, the `--k-*` kinds, `--c-teal`, `--danger`, `--radius`, `--radius-lg`) for light and dark, plus the Codex's own: the accent (**Fern**, `#7fd36a` with `#0b2006` text in dark, `#2c6a1c` with white text in light), `--border-control` for every control's edge (3:1), and `--tier-4-hue`. Copy changes from `E:\Projects\Olympus\src\styles.css` rather than drifting from it. Before the app boots the page follows `prefers-color-scheme`; afterwards `<html data-theme>` wins.
- **Green is the hand, never the record.** The accent marks only what can be pressed or has been chosen (the open card, a chosen segment or chip, a ticked tier row, Copy, focus). Tiers go through `--tier-1`…`--tier-6` (ink, rose, violet, teal, blue, grey), statuses through `--st-*` and the Forge's bands through `--band-*`, and none of them is green. A tier is a ruled caption and never sits inside a control; a status is a dot and the dossier's words, never a pill or a fill: "ok" is a quiet grey dot, "unknown" a hollow ring, and only trouble is coloured. **The one fill: a dead character's or NPC's card has a light red ground** (`--dead-bg`, `--dead-border`; the DM asked for it, 14 December 2026), set by the same `statusTone` reading that makes the dot red, never by a separate list. The words on it stay ink and the open card's green edge still wins. A chosen filter pill inverts to ink.
- **Type.** Inter Variable for the interface, JetBrains Mono 500 for `.kbd`, file paths and the Forge's DCs and ledger values (percentages stay in Inter). Alegreya (400, 400 italic, 700) appears only in the record panel: the name, the epithet and the dossier prose. No all-caps labels. Numbers in the interface use `tabular-nums`. **Every font ships with the app** from `@fontsource-variable/inter`, `@fontsource/jetbrains-mono` and `@fontsource/alegreya`, imported in `styles.scss`; nothing is fetched from the network, because the Umbrel may have no internet.
- **The Forge never prices Chaos.** No warren in `forge.json` may be Chaos and no Chaos-touched material may be usable — `validateCatalogue` refuses the file and the page shows the refusal, not the catalogue. Chaos stains; it unmakes; nothing it has touched is ever usable by the players (DM ruling, 17 November 2026). The one Chaos material in the list exists so the players can see it refused.
- **The Forge rolls no dice and records nothing.** It states the difficulty and the actions. The dice stay at the table, and there is no history to leak. The page ships identically in both builds.
- **A favoured warren is struck, not hidden.** When a material or the forge spares an effect its surcharge, the ledger shows the surcharge struck with nothing beside it (~~+2~~ 0) and who favoured it, so the player sees what blackwood or the Castle Forge bought them. The material is credited before the forge, as the January 2023 ruling credited blackwood.

---

## Why the cross-check exists

Reading entries one at a time finds the errors inside an entry. It misses the ones between two entries, and those survive longest.

The case it was written for: the Panion Seer's entry said he was pursuing the throne of the Warren of Light and that Tom was delaying him. When Thetas claimed that throne in Arc XII the Seer's entry was corrected — and Tom's, one entry away, went on saying he was delaying a man who had already won. It was wrong for a month, and no one reading either entry alone could have seen it. `consistency.spec.ts` holds that case as a test.

---

## Git

- The Codex lives in the Umbraxakar campaign repo with everything else for the campaign.
- Commit messages are short and descriptive, matching the repo (`Update Dragnipur`).
- Stage only `Codex/` unless asked otherwise. The Aurora XML elsewhere has its own versioning rules, and the Codex never touches it — nor does it touch `Chaos Maps/` or `Chaos Engine/`.
- `src/assets/npcs.*.json`, `players*.json`, `items*.json` and `abilities*.json` are **generated and gitignored**, as are `public/portraits/` and `public/company/` (pictures and character sheets). The archive is the source; the JSON is build output. `angular.json` copies only the four chosen-audience files.
- **The repo is public.** Fixtures and spec examples are invented in the real files' shapes; no real character, player or item names go into committed code.
