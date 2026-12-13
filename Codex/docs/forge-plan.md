# The Forge — plan for the crafting page in the Codex

*Johanna, 17 November 2026. Items marked **[P]** are proposals awaiting the DM's word; items marked **[D]** are decisions only the DM can make.*

> **Built, 17 November 2026.** The DM chose the synthesis in §4 — the 2023 formula as the engine, the 2024 study step and effect slots folded in, and the 2024 bands three apart below the formula's sum for the enchant roll. `src/app/forge/` holds it; `rules.spec.ts` reproduces both rulings. Decisions 2–7 in §8 remain open and are listed in `public/forge.json` under `open`; the page ships with the proposals marked. The `[D]` and `[P]` tags below stand as written so the record of what was decided and what was assumed survives.

---

## 1. What exists

**The old calculator.** In 2024 an Angular 13 app lived under `Front-end/` in this repo (removed 1 March 2026 in "Remove front end application"; a working copy survives at `E:\Projects\Other\Umbraxakar\Front-end`). Its crafting page was a form of dropdowns — forge, blacksmith and assistant, enchanter and assistant, item, quality, two materials, a forging technique, two enchantments each pairing a warren with an attribute — and a panel that printed the form as JSON. **It never calculated a difficulty.** Its data model (`cost`, `value`, `daysToCraft`, each with a modifier) was built for a different system, the 5e "ItemCrafting" PDF's cost-and-days method, and never wired to one.

**The real rules.** The DM has set smithing DCs at the table twice, in Morgran's channel. Both are reproduced here because they are the whole of the system as played.

*10 January 2023 — the formula* (Nikos's unnamed longsword, two checks, DC 18 and DC 26):

> Step 1, transform to Longsword: Base 10; Magic +2 weapon change 2² = 4; Metal infusing 4. **DC 18 Smithing.**
> Step 2, requires a mage (Darwin, average skill, does not raise or lower the difficulty): Base 10; Enchant to +3: 2³ = 8 (enchant and effect is always a bundled operation); add 3rd magical effect 2³ = 8 (metal is favourable to the type of effect selected, does not raise difficulty). **DC 26 Smithing.**

And in the same thread: a Magic +3 shield needs three rolls; combat-stance enchantments can be based on any warren; blackwood is favourable to Kurald Galain; "specific forges make the roll easier for specific warrens" (August 2022).

*30 March 2024 — the tiers* (the Dark Avenger, for Onos):

> Enchanter: 22+ to non-destructively study the source weapon (Sam). One smithing action.
> Smith: 25, +1 per magic level, to craft in the Kurald Galain forge; +2 difficulty in the Island forge. 28 (+2) to unlock all three effects. One smithing action.
> Enchanter: 21–30 to apply effects — up to 24 one effect, 27 two, 30+ all three. One smithing action.
> Four smithing actions available in the downtime.

Everything else in the loot and player files — the Leech deconstructed into necromantic alloy, the Punisher into three basic magic ingots, Edur blackwood into the Fang and the shield — is the same system in use.

**The Codex.** Angular 22, zoneless, signals, Vitest; a records-room design in slate and bone with brass for anything you can act on; serif for the record's own words, sans for what the application says about it; no all-caps; lining numerals in every column. Two screens today, roster and record, and one store. Pure logic never imports Angular. Player and DM payloads are chosen at build time and the player build must not *contain* a secret.

---

## 2. What the Forge is

A third screen in the Codex: **The Forge**, at `/forge`, reached from the masthead beside the roster. It is a **work order**: the player (or the DM) describes a commission — what, from what, with which enchantments, by whom — and the page shows every roll it will take, in the DM's arithmetic, with the sum visible at every step. It is the calculator the 2024 app meant to be, built on the rules the table actually uses, with the castle forge and the current roster as its fixed points.

It does not roll dice and it does not record outcomes. It states the difficulty and the actions. The dice stay at the table.

---

## 3. Where the campaign is — the data, re-set to Arc XII

### Forge
One forge: **the Castle Forge**, Einhart Island. Blessed by Draconus in October 2023 with three warrens: **Draconus's own, Kurald Galain, and Starvald Demelain**. Kept by Sam Yellin since Draconus left (Arc XI). Nothing Chaos-touched enters it, ever.

The old "Hephaestus Island" forge is dropped as the default. **[D]** Keep it as a selectable alternative at +2 difficulty, as the 2024 ruling priced it, or remove it from the page altogether.

### Smith
Default **Morgran Lightforge**. Level 15 Forge Cleric. He is the only smith the Company has.

### Enchanter
Default **Samuel Yellin**. Master enchanter, Dwarf, Draconus's forge keeper. The enchanter's skill moves the difficulty: Sam lowers it; "a mage of average skill" (Darwin, 2023) leaves it alone. **[D]** How much Sam lowers it by. The 2023 note implies a scale; no number was ever stated.

### Assistants
The old lists named Darwin, Imogen, Neldor and Onos. Re-set to the roster of record: **Darwin (as Melvin), Imogen, Neldor / Andarist, Onos T'oolan, Col 911, Johanna.** **[D]** Whether an assistant changes the DC at all, or only the number of smithing actions available.

### Warrens an enchantment may draw on
The old list, with one removal and the archive's spellings. **Chaos is struck**, permanently.

Kurald Galain (Darkness) · Thyr (Light) · Thyrllan (Elder Light) · Starvald Demelain (Dragon) · Kurald Emurlahn (Elder Shadow) · Meanas (Shadow) · Telas (Elder Fire) · Tellann (Fire) · Mockra (Mind) · Ruse (Sea) · Tennes (Land) · D'riss (Stone) · Serc (Sky) · Denul (Healing) · Hood (Death) · Omtose Phellack (Ice) · Oppon (Luck) · *Draconus's Warren* (new, the forge's own).

The three forge warrens are **favoured** at the castle forge: an enchantment drawn from one of them does not raise the difficulty, per the August 2022 ruling. **[P]** Omtose Phellack joins the favoured list while Dragnipur, now tethered to a shard of it, is at the castle. A proposal; it reads well, and it costs nothing if the DM says no.

### Materials
Metals, from the old list, with the campaign's own added and valued:

| Material | Standing | Favours |
|---|---|---|
| Iron, Bronze, Copper, Steel, Silver, Gold, Tungsten, Cobalt | common | — |
| Superior Steel, Orichalcum, Adamantine | fine | — |
| Andii Steel, Edur Steel, Liosan Steel, Umbraxakar Steel | people's steel | Kurald Galain, Kurald Emurlahn, Thyr, Tellann respectively **[P]** |
| Shadowsteel | rare | Meanas |
| Primordial Steel | legendary | Starvald Demelain **[P]** |
| **Necromantic alloy** (2 ingots, from the Leech — used) | spent | Hood |
| **Basic magic ingots** (3, from the Punisher) | held | any |
| **Otataral** (two daggers, delivered to Johanna) | not for the forge | disables magic; a weapon of it kills Thetas |
| **Chaos-beast metal** | **unusable** | stains the forge |

Woods: Softwood, Wood, Hardwood, Blackwood (favours Kurald Galain, per 2023), Bloodwood, **Edur Blackwood** (held; used for the Fang and the shield). Leathers and bone as before; Dragonskin and Dragonbone favour Starvald Demelain **[P]**.

**[D]** Atium and Lerasium. Both are now on Edar or coming. Whether either is a forge material is a campaign decision, not a data entry. The page should have a place for them and leave it empty until you say.

### Items
Weapons (simple and martial, melee and ranged) and armour (light, medium, heavy, shields) as in the old enums, plus **rework of an existing item** as a first-class choice: "transform to Longsword" was the first step of the first DC ever set, and the Dark Avenger was a rework of the Leech. The page must handle "change what this already is" as well as "make this from nothing".

### Quality
Magic +1, +2, +3, as before. The number of effects a weapon may carry is tied to its magic level: the 2023 ruling bundles "enchant to +N" with "add the Nth effect".

---

## 4. The engine — one formula, two sources **[D]**

The two rulings do not contradict each other but they are not the same arithmetic. The engine should implement one and reproduce the other as a worked example, and the DM has to say which is the law.

**Option A — the 2023 formula, generalised.** Every step is `10 + Σ components`, where a component is `2^N` for a magic level or an effect, `4` for a metal infusion, `+2` for an unfavoured forge, and the enchanter's modifier. Smith steps and enchanter steps are separate rolls. This reproduces DC 18 and DC 26 exactly, and it is transparent: every number on the page has a reason beside it.

**Option B — the 2024 tiers.** Smith `25 + magic level`, enchanter bands at 24 / 27 / 30 for one / two / three effects, +2 at the Island forge, a study roll of 22 to learn from a source item. This reproduces the Dark Avenger exactly and is what the players saw most recently. It is a table, not a formula, and it does not obviously produce DC 18 for a +2 longsword.

**Recommendation: A as the engine, B as the first test.** If the generalised formula cannot reproduce the Dark Avenger's 25 / 28 / 24–30 within a point or two, that is a finding for the DM, not something the code should paper over. The spec file holds both rulings verbatim as fixtures, the way the Chaos Engine holds `resolution-model.md`'s worked examples.

**Smithing actions.** Each step costs one downtime smithing action. The page totals them. **[D]** How many actions a downtime grants (four, in March 2024).

---

## 5. The page — design

> **Superseded for the page, 17 November 2026.** The DM judged the sentence-as-controls design below unreadable at the table. `docs/forge-redesign/audit.md` measures why: the DCs set at 20 px and off screen in a three-roll commission, the odds in 12.8 px grey, half the width unused. Of the three drafts, the DM chose **draft A, "The Bench Ticket"** (`docs/forge-redesign/draft-a.html`), which is now the live page. The order is a labelled form, the sentence is the output beside Copy, and each roll has its own receipt: the DC, the chance, the d20 face by face, every band with its own chance, then the sum. The engine gained what that page shows; no DC changed. The text below is kept as the record of the first design.

The Codex is a records room. The Forge is the one room in it where something is made rather than filed, and the design should say so without leaving the house: same slate and bone, same Alegreya pair, same hairline rules and lining numerals, brass only on what you can act on. What changes is the metaphor: not a register page but a **work order pinned to a bench**.

**Two columns, one sheet.** On the left, the commission, written as a form that reads as prose: *"Morgran will rework the Leech into a Longsword of Magic +3, in the Castle Forge, from necromantic alloy and Edur blackwood, with Samuel Yellin enchanting and Darwin assisting. Three effects: …"* Each underlined phrase is a control. Changing one re-sets the sentence. This is the DM's and the players' language — Morgran's player writes his downtime requests exactly like this — and it replaces nine labelled dropdowns with one readable paragraph.

On the right, **the ledger**: every roll the commission requires, in order, each as a ruled line with its components stacked and summed the way the DM wrote them in 2023.

```
Step 1 · Smith · Morgran                                  one action
  Base ......................................... 10
  Rework to Longsword, Magic +2 ........... 2² =  4
  Metal infusing ................................ 4
                                              ———
  Smithing                                  DC 18
```

Favoured things show as a struck line — *"Kurald Galain, favoured by blackwood … +0"* — so the player sees what the material bought them. Unfavoured forge: a plain *+2*. The total actions sit at the foot of the ledger with a double rule above them, the way the roster's masthead closes.

**Two readings of the same page.** The TV is not a concern here; this is laptop and phone. On a phone the columns stack: the sentence first, the ledger below, and the ledger's totals pinned in a thin bar at the bottom so the DC is visible while the commission is edited.

**Things that are not on the page.** No dice. No history. No portraits of the smith and enchanter — this is a bench, not a dossier; Morgran's and Sam's names link to their records instead. No "submit": the page is the answer.

**Things the house rules require.** Keyboard path through every control; focus in brass; lining figures in the ledger; `prefers-reduced-motion` respected on the one animation that exists (a line re-summing when a component changes); WCAG AA in both themes.

---

## 6. Architecture

```
src/app/forge/
  rules.ts            pure: the DC engine. (commission, rules) → ledger. No Angular.
  rules.spec.ts       fixtures: the 2023 longsword (18, 26); the 2024 Dark Avenger (22, 25/28, 24/27/30)
  catalogue.ts        pure: forge, smith, enchanter, assistants, warrens, materials, items, favours
  catalogue.spec.ts   no Chaos anywhere; every favour names a real warren; every material has a standing
  commission.ts       pure: the commission model and its sentence rendering
  forge-screen.*      the page
data/forge.json       the catalogue as data, so the DM edits numbers without a build
```

- `rules.ts` and `catalogue.ts` **never import Angular**, as `dossier/` never does.
- Nothing from the Forge touches the dossier parser or the NPC payload. Smith and enchanter are *names that link to records*, not records.
- **Player build.** The Forge ships in both builds. **[D]** whether DM-only annotations exist on it at all (e.g. a note on what Sam actually knows how to enchant). If they do, they go through `projectFor` and get a line in the leak test like everything else. Simpler: the Forge has no secrets, and says so in its spec.
- The route sits beside `npc/:id`; the masthead gains one link.

---

## 7. Order of work

1. **Rules first.** `rules.ts` with both rulings as spec fixtures. This is where the DM's decision in §4 lands, and nothing else can be right until it is.
2. **Catalogue.** `forge.json` re-set to Arc XII per §3, with every **[P]** marked in a `notes` field until confirmed.
3. **The sentence.** `commission.ts` rendering a commission to prose and back.
4. **The page.** Form-as-sentence, ledger, phone layout, keyboard path.
5. **Masthead link, route, `CLAUDE.md` section for the Forge, and the player-build note.**
6. **Playtest on Morgran's player.** He has written more downtime requests than anyone; if the sentence does not read the way he writes, the design is wrong.

---

## 8. Decisions needed before step 1

1. ~~**Which arithmetic is the law** — the 2023 formula or the 2024 tiers (§4).~~ **Decided 17 November 2026: the synthesis.** Smith and study steps by the formula; the enchant step's top band is the formula's sum, with bands at −3 per effect down to "the magic holds, no effect takes", and "nothing takes" below that. Both rulings reproduce; the one visible disagreement is the Dark Avenger's third effect (Oppon, unfavoured), which the law prices at 32 where the ruling said 30, and the page shows it rather than hides it.
2. **The Island forge** — keep at +2, or gone (§3).
3. **Sam's modifier** — how much a master enchanter lowers an enchant step.
4. **Assistants** — whether they move the DC or only the action count.
5. **Smithing actions per downtime.**
6. **Atium and Lerasium** — forge materials or not.
7. **DM annotations on the Forge** — none, or some through the leak test.

Everything marked **[P]** in §3 can wait; the page is correct without it and only reads less well.
