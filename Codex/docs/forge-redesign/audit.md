# The Forge: an audit of the current page

*Johanna, 17 November 2026. The `/forge` screen as served by the dev server at commit time, measured in a 2000 × 1000 viewport (the DM's size), at 1366 × 768 and at 390 × 844, dark theme unless stated. Numbers come from computed styles and bounding boxes read out of the live page, and contrast ratios are WCAG 2.x relative-luminance ratios of the real token colours. The three drafts that answer this audit are `draft-a.html`, `draft-b.html` and `draft-c.html` beside this file.*

Two states were measured throughout:

- **The default example** (the DM's screenshot): Morgran Lightforge makes a longsword of Magic +1 in the Castle Forge from steel, with Samuel Yellin enchanting and one effect by Draconus's Warren. That gives Smith DC 17 and Enchant DC 12.
- **A full commission**: a rework of the Leech to Magic +3, studying a legendary source first, three effects (the third by Oppon, unfavoured) and Darwin assisting. That gives Study DC 22, Smith DC 25 and Enchant DC 32.

---

## Verdict

The DM is right. The page does the arithmetic correctly, but the screen gets the order of importance backwards. The player came for two things: the difficulties and the chance of meeting them. The page gives the DC 20 px type, smaller than the page title and barely larger than the prose. It sets the odds in 12.8 px grey. It lets a three-roll commission push the last DC off the screen at the DM's own resolution. Meanwhile the page fills half the width it is given and leaves a third of the left column empty. Most of this comes from one convention (the roster's 0.8 rem caption size used for data) and one layout decision (a 1080 px wrap and a two-column sheet whose columns grow independently).

---

## Findings, by severity

### Critical

**1. The answer is not where the eye lands, and often not on screen at all.**

- **Type size.**
  - The DC is set at 20 px (`--t-h3`). The H1 is 31.2 px and the commission sentence is 18 px, so the number the user came for is the third-largest type on the page.
  - The step's own label (`Step 1`), the "one action" cost and the roll line are all 12.8 px.
- **Position at 2000 × 1000.**
  - In the full commission the page is 1727 px tall. The Enchant DC sits at y = 1076, below the fold, while the left column has 471 px of empty space (its content ends at y = 906 and the column runs to 1377).
  - In the default example the action count sits on the fold line (y 941–992).
- **Position at 1366 × 768.** In the default example the second DC sits at y = 757, under the fold edge. In the full commission only the first of the three DCs is visible.
- **Position at 390 × 844.** The first DC is at y = 1287, a screen and a half down. In the full commission the DCs sit at 1577, 1905 and 2399 on a 3127 px page.
- **The phone's pinned bar.** It shows *"Two actions of four"*, not the difficulties. `forge-plan.md` §5 promised the DCs there.
- **Fix:** make the DCs the largest type on the page (56–76 px) and keep them in view at every width: a sticky rail, a sticky table header, or a pinned dock on phones.

**2. The odds are unreadable, ambiguous and in one place wrong.**

- **Size and contrast.** The roll line (`needs 9 · 60%`) and the band percentages are 12.8 px in `--fg-faint` on `--surface-2`, which is 4.78:1. That passes AA by 0.28 and is the least legible text on the page, yet it carries the most decision-relevant numbers.
- **The band percentages are cumulative but say nothing to show it.**
  - The full commission lists 44%, 64%, 80% and 91%, which reads as four chances adding up to 279%.
  - The floor band ("under 23, nothing takes") has no percentage at all.
  - In the default example two consecutive bands both read 95%.
- **`needs 1 · 95%` contradicts itself.**
  - `rules.ts` computes `needs = max(1, dc − bonus)`, but `chance()` (correctly) treats a natural 1 as a failure. The face actually needed is 2.
  - This shows on both rolls of the default example.
- **Advantage is hidden.** When an assistant gives advantage, the only sign is `, with advantage` in the same 12.8 px faint line.
- **Fix:**
  - Show the chance of landing *in* each band, with the floor band included.
  - State the needed face honestly, as `max(2, …)`, or "a natural 20".
  - Set the headline chance at 22–30 px.
  - Say "with advantage" in words where the odds are.

**3. Half the screen is unused.**

- **Width.** `.wrap` caps the content at 1080 px, so the sheet is 1044 px wide, 52% of a 2000 px viewport. In the DM's screenshot the sheet measures 815 px of the image's 2000 (41%). That suggests a window about 2560 CSS px wide shown scaled down; this is an inference from the image, not measured. If so, every 12.8 px label was reaching the DM at about 10 px.
- **Height.**
  - The masthead takes 178 px, 18% of the viewport, before any content starts.
  - The footnote and the open-questions toggle are below the fold in every state.
- **Fix:** let the work area run to about 1800 px. Shrink the masthead to one 60 px row. Lay out by content height rather than by two columns that grow independently.

### Major

**4. The sentence-with-inline-selects doesn't scan, and its controls barely look like controls.**

- **Too many phrases at once.** Nine brass-underlined phrases sit across three lines of 18 px prose at a 559 px measure. To find "the forge" the eye has to read the sentence from the start, because there is no fixed position to look at.
- **The affordances are tiny.**
  - The chevron that marks a phrase as a control is 5.4 × 5.4 px.
  - The underline is a 1 px hairline.
  - The phrase's hit area is 28 px tall.
- **Line-breaking errors.**
  - The phrases are inline-blocks, so the punctuation after them wraps onto its own line: line 2 starts with ", of Magic" at 2000 px, and with ", from" on a phone.
  - "steel" and "and another material" render with no space between them.
- **Opaque wording.**
  - The enchant-only mode is called **"take"**, a verb that means nothing until the rest of the sentence changes.
  - The smith is a dropdown with exactly one option.
- **Dead spaces.** An empty "piece" field renders as a 96 px blank in the middle of the sentence.
- **Fix:** either set the sentence large with one clause per line, so the variable parts line up down the left edge (draft C), or stop using it as the input and make it the output (drafts A and B). Either way, use real button-sized targets (at least 36 px) and visible chevrons (about 0.3 em at 30 px).

**5. The ledger's struck lines hide what they mean.**

- **"Free" is not free.** A favoured warren produces two lines: the effect's cost (*"First effect, Draconus's Warren 2¹ 2"*) and a struck line worth "—" (*"Draconus's Warren, favoured by the Castle Forge"*). A reader who takes "struck" to mean "free" thinks the effect cost nothing. In fact only the +2 unfavoured surcharge was waived, and that amount is printed nowhere.
- **Noise.** *"The Castle Forge, favoured —"* repeats on every step. In the default enchant step, two of the six lines are struck rows worth nothing.
- **Small formulas.** They are set as Unicode superscripts (`2¹`) in 12.8 px faint, so the exponent is about 7 px of glyph.
- **Leaders.** They are 1 px dotted `--line` on `--surface-2`, at 1.48:1.
- **Fix:**
  - Show the waived amount struck and the result beside it (~~+2~~ 0), attached to the effect it belongs to.
  - Write formulas as `2³ =` at body size.
  - Draw the leaders in a stronger rule colour.

**6. The study step's total is labelled "Enchanting".**

- The template reads `step.kind === 'smith' ? 'Smithing' : 'Enchanting'`, so a study roll is captioned as an enchant.
- **Fix:** label it from `step.kind` in all three cases.

**7. Control boundaries fail WCAG 1.4.11 (non-text contrast, 3:1).**

- The effect name field and the warren select are drawn as `--surface-2` boxes with a `--line` border on `--surface`. That is 1.70:1 for the border, and the fill against the panel is closer to 1.2:1.
- The disabled "Add an effect" button is drawn at 50% opacity, which comes out at about 2.7:1. Its reason sits beside it in 12.8 px faint.
- The phrase underlines pass at 6.96:1 (brass on slate), which shows the problem is the tokens chosen for boxes, not the palette.
- **Fix:** add a `--line-strong` token of at least 3:1 for control borders. Show a disabled action with a dashed border and readable text rather than at half opacity.

**8. The warren select truncates its own value.**

- At 230 px wide it shows "Draconus's Warren (The Forger", cut off mid-word, in the example the DM was looking at.
- **Fix:** give the warren its own full-width row, or move the aspect out of the option label.

### Moderate

**9. No feedback when something changes.**

- A change to any control re-prices the page silently. The re-summing animation in `forge-plan.md` §5 was never built.
- The Copy button turns into "Copied" with no live region.
- Nothing marks which DC moved, or by how much.
- **Fix:** briefly highlight the cells and DCs that changed, announce the copy in an `aria-live` region, and show deltas where the choice is made (draft C's pickers).

**10. The sentence's accessible text holds every option.**

- Each phrase is a visible span plus an invisible `<select>`. The paragraph's text content therefore contains all 80-odd option labels (verified by reading `innerText`), so reading mode and text extraction get the whole catalogue.
- A screen reader also hears each value twice: once from the span, and again in the select's accessible name.
- **Fix:** mark the span `aria-hidden`, or use buttons with listbox popups.

**11. The action count sits in the wrong place.**

- *"Two actions of four"* is the closing line of the ledger. In the full commission it is the last thing on a 1727 px page.
- It is a budget, and belongs beside the commission at the top.

### Minor

- "under 23" wraps onto two lines in its 6.5 ch column.
- The default effect name is the literal string "an unnamed effect", not a placeholder, so it is pasted into Discord unless the player clears it.
- "and another material" adds the first non-metal in the catalogue (softwood) rather than asking which one.
- The open-questions list is set at 12.8 px, which makes it the hardest list to read and the one the DM most needs to act on.

---

## Conventions: what to keep and what to break

### Keep

- **The palette and its rule.**
  - Slate, bone and brass, with brass only on what can be acted on. The tokens are good; contrast of the main text is 12.42:1.
  - In the drafts, `--fg-faint` is raised to `#a39e92` dark / `#5d626a` light, so the faint text clears 5:1 on every surface.
- **The two typefaces and their split.** Serif for the player's own words, sans for what the application says. Alegreya at 58–76 px makes a fine numeral face for the DCs.
- **Lining numerals** everywhere. The drafts set them on `body`, because the prose carries numbers too ("Magic +1").
- **No all-caps labels.**
- **The struck line as the sign of a favour.** It is the right idea; it only needs to say what it saved.
- **"The dice stay at the table."** No rolling, no history.

### Break

- **The 0.8 rem (12.8 px) caption size as a workhorse for data.** Set a floor of 14 px for anything read, and 15–16 px for anything that is a number the user acts on. In the drafts only the die-face tick labels go below 14 px (13 px).
- **The 1080 px wrap.** It suits the roster's register. This is a tool page that the DM uses full-screen.
- **The roster's masthead.** A tall, eyebrowed, double-ruled masthead is right for an index page, but 178 px of chrome on a calculator is wrong.
- **The sentence as the only way in.** Drafts A and B drop it as the input. Draft C keeps it, but not at 18 px with hairline affordances.
- **Hairline-only control boundaries.** The page needs a 3:1 control border.
- **`--fg-faint` as a data colour.** It is a metadata colour; data gets `--fg` or `--fg-dim`.

---

## Changes the rules engine would need under any redesign

These touch `rules.ts`, so per `CLAUDE.md` they are the DM's to approve. None of them changes a DC.

1. **`Roll.needs`** should be `max(2, dc − bonus)`, with an "only a natural 20" case. Today it reports 1 where the engine's own `chance()` requires 2.
2. **The chance of landing in each band**, not only of reaching it. The drafts compute it as the difference between neighbouring cumulative chances, with the floor band included.
3. **A struck line should carry the amount it waived** (`rules.unfavoured` for a warren, the forge's difficulty for the forge), so the page can show ~~+2~~ 0.
4. **The study step needs its own total label** (a template fix, not a rules change).

---

## What was not verified

- **The scale of the DM's screenshot.** The ~2560 px window behind it is inferred from the sheet's measured width in the image, not measured.
- **Native `<select>` popups.** Their rendering is the operating system's and was not captured.
- **Real assistive technology.** No screen reader was run. Findings 10 and 4 come from the DOM and the accessibility tree's inputs, not from listening.
- **Touch.** Phone behaviour was checked by emulating the viewport in headless Edge, not on a device.
