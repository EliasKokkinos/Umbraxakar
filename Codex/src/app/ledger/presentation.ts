/**
 * What a card and a panel show for a character, an item or an ability.
 *
 * Every piece of archive or Aurora text goes through `inlineHtml` (escaped first) or
 * `plainText`, exactly as the NPC roster's does; nothing here ever passes markup through.
 *
 * **Holders are shown only as the record states them.** An item's card says who carries it
 * only when the ledger has a holder, which it has only where `loot.md` names one; a stash
 * item says "In the party stash" and nothing about whom it would suit.
 *
 * Pure, no Angular.
 */

import type { AuroraView } from '../archive/aurora';
import type { AbilityEntry, ItemEntry, PlayerEntry, Ref } from '../archive/ledger';
import type { SheetRef } from '../archive/sheets';
import type { Block } from '../archive/markdown';
import { inlineHtml, plainText, statusTone, type Tone } from '../roster/presentation';
import { monogram } from '../roster/filtering';
import { PARTY, placeLabel, type Page } from './filtering';

export interface Link {
  text: string;
  route: string[];
  note?: string;
}

export interface FootItem {
  text: string;
  html?: string;
  tone?: Tone;
}

export interface LedgerCard {
  id: string;
  route: string[];
  title: string;
  subtitle?: string;
  summary: string;
  /** The Company only: a portrait or a monogram. */
  art?: { src?: string; full?: string; monogram: string };
  /** The Company only: the character is dead, by the same reading as the roster's status. */
  dead?: boolean;
  /** Plain words: the kind, a rarity. Never a control, never coloured. */
  caption?: string;
  foot: FootItem[];
  /** In the DM view, a record the players do not get. */
  dmOnly?: string;
}

export type RenderBlock =
  | { kind: 'p'; html: string; lead?: string; dmOnly: boolean }
  | { kind: 'quote'; html: string; dmOnly: boolean }
  | { kind: 'list'; ordered: boolean; items: { html: string; depth: number }[]; dmOnly: boolean }
  | { kind: 'table'; head: string[]; rows: string[][]; dmOnly: boolean };

export interface DetailSection {
  key: string;
  heading?: string;
  level: number;
  /** Aurora's text is mechanics, set in the interface face; the archive's is prose. */
  mechanics?: boolean;
  dmOnly: boolean;
  blocks: RenderBlock[];
  facts?: { label: string; value: string }[];
}

export interface Detail {
  crumb: string;
  title: string;
  subtitle?: string;
  art?: { src?: string; full?: string; monogram: string };
  facts: { label: string; value?: string; html?: string; links?: Link[]; tone?: Tone }[];
  links: { label: string; links: Link[] }[];
  sections: DetailSection[];
  dmOnly?: string;
  /** The Company only: the latest character sheets. */
  sheets?: SheetLink[];
  /** When the PDF and the Aurora file were saved at different levels, a sentence saying so. */
  sheetNote?: string;
  withheld: number;
  sources: string[];
}

export interface SheetLink {
  kind: 'pdf' | 'aurora';
  label: string;
  href: string;
  /** Set on the Aurora file, so the browser saves it under the player's own name. */
  download?: string;
  /** Level, date and size, in words. */
  meta: string;
  /** The DM view only: why the players do not get it. */
  dmOnly?: string;
}

/** Whether a link target exists in the view being shown. */
export interface LinkContext {
  has: (page: Page | 'npc', id: string) => boolean;
}

export function renderBlocks(blocks: readonly Block[]): RenderBlock[] {
  return blocks.map((b): RenderBlock => {
    const dmOnly = !!b.dmOnly;
    switch (b.kind) {
      case 'p': {
        const lead = b.text.match(/^\*\*([^*:]+):\*\*\s*/);
        const rest = lead ? b.text.slice(lead[0].length) : b.text;
        return { kind: 'p', html: inlineHtml(rest.replace(/\n/g, ' ')), ...(lead ? { lead: lead[1] } : {}), dmOnly };
      }
      case 'quote':
        return { kind: 'quote', html: inlineHtml(b.text.replace(/\n/g, ' ')), dmOnly };
      case 'list':
        return { kind: 'list', ordered: b.ordered, items: b.items.map((i) => ({ html: inlineHtml(i.text), depth: Math.min(i.depth, 3) })), dmOnly };
      case 'table':
        return { kind: 'table', head: b.head.map(inlineHtml), rows: b.rows.map((r) => r.map(inlineHtml)), dmOnly };
    }
  });
}

function firstSentence(text: string): string {
  const flat = plainText(text);
  const m = flat.match(/^(.{20,}?[.!?])(\s|$)/);
  return m ? m[1] : flat;
}

function firstProse(blocks: readonly Block[]): string {
  for (const b of blocks) {
    if (b.dmOnly) continue;
    if (b.kind === 'p' && plainText(b.text).length > 12) return firstSentence(b.text);
    if (b.kind === 'list' && b.items.length) return plainText(b.items[0].text);
  }
  return '';
}

const link = (page: Page | 'npc', ref: Ref, note?: string): Link => ({
  text: ref.name,
  route: page === 'npc' ? ['/npc', ref.id] : [`/${page}`, ref.id],
  ...(note ? { note } : {}),
});

function auroraSection(view: AuroraView, heading = 'Mechanics, from Aurora'): DetailSection[] {
  const out: DetailSection[] = [
    { key: `aurora-${view.id}`, heading, level: 2, mechanics: true, dmOnly: false, blocks: renderBlocks(view.blocks), facts: view.facts },
  ];
  for (const [i, part] of (view.parts ?? []).entries()) {
    out.push({ key: `aurora-${view.id}-${i}`, heading: `${part.kind}: ${part.name}`, level: 3, mechanics: true, dmOnly: false, blocks: renderBlocks(part.blocks) });
  }
  return out;
}

// ---- the Company ----

export function playerStatus(p: PlayerEntry): FootItem {
  return { text: plainText(p.status), html: inlineHtml(p.status), tone: p.active ? 'ok' : statusTone(p.status) };
}

export function titleLine(p: PlayerEntry): string {
  const held = p.titles.map((t) => (t.state === 'pending' ? `${t.title} (pending)` : t.title));
  if (!held.length) return '';
  return p.god ? `${held.join(', ')} of ${p.god}` : held.join(', ');
}

export function playerCard(p: PlayerEntry): LedgerCard {
  const current = p.sections.find((s) => /current status/i.test(s.heading));
  const summary = firstProse(current?.blocks ?? []) || firstProse(p.sections.flatMap((s) => s.blocks)) || plainText(p.rosterNotes[0] ?? p.note ?? '');
  const titles = titleLine(p);
  const status = playerStatus(p);
  return {
    id: p.id,
    route: ['/company', p.id],
    title: p.name,
    subtitle: p.fullName ?? p.raceClass,
    summary,
    art: { ...(p.portrait ? { src: p.portrait.thumb } : {}), monogram: monogram(p.name) },
    ...(status.tone === 'bad' ? { dead: true } : {}),
    foot: [status, ...(titles ? [{ text: titles }] : []), { text: p.runBy === 'dm' ? 'Run by the Dungeon Master' : `Played by ${p.player}` }],
  };
}

export function playerDetail(p: PlayerEntry, ctx: LinkContext): Detail {
  const facts: Detail['facts'] = [
    { label: p.runBy === 'dm' ? 'Run by' : 'Played by', value: p.player },
    ...(p.raceClass ? [{ label: 'Race and class', value: p.raceClass }] : []),
    { label: 'Standing', html: inlineHtml(p.status), tone: p.active ? ('ok' as Tone) : statusTone(p.status) },
    ...(p.titles.length ? [{ label: 'Divine titles', value: titleLine(p) }] : []),
    ...(p.note ? [{ label: 'On the roster', value: plainText(p.note).replace(/^\((.*)\)$/, '$1') }] : []),
    ...p.meta
      .filter((m) => !/^(player|race\s*\/\s*class)$/i.test(m.label))
      .map((m) => ({ label: m.label, html: inlineHtml(m.value) })),
  ];
  const links: Detail['links'] = [];
  if (p.npc && ctx.has('npc', p.npc.id)) links.push({ label: 'In the roster', links: [link('npc', p.npc)] });
  const items = p.items.filter((r) => ctx.has('items', r.id));
  if (items.length) links.push({ label: 'Carries, per the loot ledger', links: items.map((r) => link('items', r)) });
  const abilities = p.abilities.filter((r) => ctx.has('abilities', r.id));
  if (abilities.length) links.push({ label: 'Boons, gifts and abilities', links: abilities.map((r) => link('abilities', r)) });
  const people = p.people.filter((r) => ctx.has('npc', r.id));
  if (people.length) links.push({ label: 'People named in the record', links: people.map((r) => link('npc', r)) });

  const sections: DetailSection[] = [];
  if (p.rosterNotes.length) {
    sections.push({ key: 'roster-notes', heading: 'From the roster', level: 2, dmOnly: false, blocks: p.rosterNotes.map((text) => ({ kind: 'p', html: inlineHtml(text), dmOnly: false })) });
  }
  if (p.preamble.length) sections.push({ key: 'preamble', level: 2, dmOnly: false, blocks: renderBlocks(p.preamble) });
  p.sections.forEach((s, i) => sections.push({ key: `s${i}`, heading: plainText(s.heading), level: s.level, dmOnly: !!s.dmOnly, blocks: renderBlocks(s.blocks) }));

  return {
    crumb: 'The Company',
    title: p.name,
    ...(p.fullName ? { subtitle: p.fullName } : {}),
    art: { ...(p.portrait ? { src: p.portrait.full, full: p.portrait.full } : {}), monogram: monogram(p.name) },
    facts,
    sheets: sheetLinks(p.sheets),
    ...(sheetLevelNote(p.sheets) ? { sheetNote: sheetLevelNote(p.sheets) } : {}),
    links,
    sections,
    withheld: p.withheld,
    sources: ['Players/_roster.md', ...(p.file ? [p.file] : [])],
  };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** `2026-12-12` → `12 December 2026`. */
export function longDate(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : iso;
}

export function megabytes(bytes: number): string {
  const mb = bytes / 1_048_576;
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} kB`;
}

/** The sheets as links: the PDF first, then the Aurora file. Each states its own level; they are never reconciled. */
export function sheetLinks(sheets: readonly SheetRef[]): SheetLink[] {
  return [...sheets]
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'pdf' ? -1 : 1))
    .map((sheet) => ({
      kind: sheet.kind,
      label: sheet.kind === 'pdf' ? 'Character sheet (PDF)' : 'Aurora Builder character file',
      href: sheet.href,
      ...(sheet.kind === 'aurora' ? { download: sheet.fileName } : {}),
      meta: [sheet.level !== undefined ? `Level ${sheet.level}` : 'Level not stated', `saved ${longDate(sheet.modified)}`, megabytes(sheet.size)].join(' · '),
      ...(sheet.dmOnly ? { dmOnly: sheet.dmOnly } : {}),
    }));
}

/** A sentence when the PDF and the Aurora file were saved at different levels, so nobody takes one for the other. */
export function sheetLevelNote(sheets: readonly SheetRef[]): string | undefined {
  const pdf = sheets.find((s) => s.kind === 'pdf');
  const aurora = sheets.find((s) => s.kind === 'aurora');
  if (pdf?.level === undefined || aurora?.level === undefined || pdf.level === aurora.level) return undefined;
  return `The PDF is at level ${pdf.level} and the Aurora file at level ${aurora.level}: they were saved at different times.`;
}

// ---- Items ----

export function whereText(i: ItemEntry): string {
  if (i.place === 'carried' && i.holder) return `Carried by ${i.holder.name}`;
  if (i.place === 'prologue' && i.holder) return `Given to ${i.holder.name} in the Prologue`;
  return placeLabel(i.place);
}

export function itemCaption(i: ItemEntry): string {
  return [i.kind, i.rarity].filter(Boolean).join(' · ');
}

export function itemCard(i: ItemEntry, holderName?: string): LedgerCard {
  const where = holderName && i.place === 'carried' ? `Carried by ${holderName}` : whereText(i);
  const summary = (i.notes ? firstSentence(i.notes) : '') || (i.aurora?.sheet ? firstSentence(i.aurora.sheet) : '') || firstProse(i.aurora?.blocks ?? []);
  return {
    id: i.id,
    route: ['/items', i.id],
    title: i.name,
    ...(i.fullName !== i.name ? { subtitle: i.fullName.slice(i.name.length).trim().replace(/^\((.*)\)$/, '$1') } : {}),
    summary,
    caption: itemCaption(i),
    foot: [{ text: where }, ...(i.attunement ? [{ text: 'Requires attunement' }] : []), ...(i.qty ? [{ text: `${i.qty} held` }] : [])],
    ...(i.found ? {} : { dmOnly: 'Not in the loot ledger' }),
  };
}

export function itemDetail(i: ItemEntry, ctx: LinkContext, holderName?: string): Detail {
  const holder =
    i.holder && i.holder.id && ctx.has('company', i.holder.id)
      ? { label: i.place === 'prologue' ? 'Given to' : 'Carried by', links: [link('company', { id: i.holder.id, name: holderName ?? i.holder.name })] }
      : i.holder
        ? { label: i.place === 'prologue' ? 'Given to' : 'Carried by', value: i.holder.name }
        : { label: 'Where', value: placeLabel(i.place) };
  const facts: Detail['facts'] = [
    { label: 'Kind', value: i.kind },
    { label: 'Rarity', value: i.rarity ?? 'Not recorded' },
    { label: 'Attunement', value: i.attunement === null ? 'Not recorded' : i.attunement ? 'Required' : 'Not required' },
    holder,
    ...(i.qty ? [{ label: 'Quantity', value: i.qty }] : []),
    ...(i.section ? [{ label: 'In the ledger', value: i.section }] : []),
  ];
  const links: Detail['links'] = [];
  const grants = i.grants.filter((r) => ctx.has('abilities', r.id));
  if (grants.length) links.push({ label: 'Grants', links: grants.map((r) => link('abilities', r)) });
  const people = i.people.filter((r) => ctx.has('npc', r.id));
  if (people.length) links.push({ label: 'People named', links: people.map((r) => link('npc', r)) });

  const sections: DetailSection[] = [];
  if (i.notes) {
    sections.push({
      key: 'notes',
      heading: i.place === 'retired' ? 'What became of it' : 'From the loot ledger',
      level: 2,
      dmOnly: !!i.notesDmOnly,
      blocks: [{ kind: 'p', html: inlineHtml(i.notes), dmOnly: !!i.notesDmOnly }],
    });
  }
  if (i.aurora) sections.push(...auroraSection(i.aurora));

  return {
    crumb: 'Items',
    title: i.name,
    ...(i.fullName !== i.name ? { subtitle: i.fullName } : {}),
    facts,
    links,
    sections,
    ...(i.found ? {} : { dmOnly: 'Aurora carries this item and the loot ledger does not, so the players do not see it.' }),
    withheld: i.withheld,
    sources: [...(i.section ? [`Loot/loot.md › ${i.section}`] : []), ...(i.aurora ? [`${i.aurora.file} › ${i.aurora.id}`] : [])],
  };
}

// ---- Abilities ----

const ORDINAL = ['cantrip', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

export function abilityCaption(a: AbilityEntry): string {
  if (a.kind === 'Spell' && a.level !== undefined) return a.level === 0 ? 'Cantrip' : `Spell · ${ORDINAL[a.level] ?? a.level} level`;
  if (a.kind === 'Subclass feature' && a.level !== undefined) return `Subclass feature · level ${a.level}`;
  return a.kind;
}

export function holdersText(a: AbilityEntry): string {
  if (!a.holders.length) return 'Held by no one in the archive';
  const names = a.holders.map((h) => (h.pending ? `${h.name} (pending)` : h.name));
  return names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', ');
}

export function abilityCard(a: AbilityEntry): LedgerCard {
  const summary =
    firstProse(a.blocks) ||
    (a.parts.length ? a.parts.map((p) => p.name).join(', ') : '') ||
    (a.aurora?.sheet ? firstSentence(a.aurora.sheet) : '') ||
    firstProse(a.aurora?.blocks ?? []);
  return {
    id: a.id,
    route: ['/abilities', a.id],
    title: a.name,
    ...(a.when ? { subtitle: a.when } : {}),
    summary,
    caption: abilityCaption(a),
    foot: [{ text: holdersText(a) }],
    ...(a.granted ? {} : { dmOnly: 'Not granted in the archive' }),
  };
}

export function abilityDetail(a: AbilityEntry, ctx: LinkContext): Detail {
  const holderLinks = a.holders.map((h) =>
    h.id && ctx.has('company', h.id) ? link('company', { id: h.id, name: h.name }, h.pending ? 'pending' : undefined) : { text: h.pending ? `${h.name} (pending)` : h.name, route: [] as string[] },
  );
  const facts: Detail['facts'] = [
    { label: 'Kind', value: abilityCaption(a) },
    a.holders.length ? { label: a.holders.some((h) => h.name === PARTY) ? 'Granted to' : 'Held by', links: holderLinks } : { label: 'Held by', value: 'No one, in the archive' },
    // A title gift's parenthesis is how often it is used; a boon's is when it was granted.
    ...(a.when ? [{ label: a.scope === 'title' ? 'Uses' : 'When', value: a.when }] : []),
    ...(a.partOf && ctx.has('abilities', a.partOf.id) ? [{ label: 'Part of', links: [link('abilities', a.partOf)] }] : []),
  ];
  const links: Detail['links'] = [];
  const by = a.grantedBy.filter((g) => ctx.has(g.page, g.id));
  if (by.length) links.push({ label: 'Granted by', links: by.map((g) => link(g.page, g)) });
  const features = a.features.filter((r) => ctx.has('abilities', r.id));
  if (features.length) links.push({ label: 'Features', links: features.map((r) => link('abilities', r)) });
  const people = a.people.filter((r) => ctx.has('npc', r.id));
  if (people.length) links.push({ label: 'People named', links: people.map((r) => link('npc', r)) });

  const sections: DetailSection[] = [];
  if (a.blocks.length) sections.push({ key: 'story', heading: a.scope === 'aurora' ? undefined : 'From the boons ledger', level: 2, dmOnly: false, blocks: renderBlocks(a.blocks) });
  for (const [i, part] of a.parts.entries()) {
    if (part.aurora) sections.push(...auroraSection(part.aurora, `${part.name}, from Aurora`).map((s) => ({ ...s, key: `${s.key}-${i}` })));
  }
  if (a.aurora) sections.push(...auroraSection(a.aurora));

  return {
    crumb: 'Abilities',
    title: a.name,
    ...(a.when ? { subtitle: a.when } : {}),
    facts,
    links,
    sections,
    ...(a.granted ? {} : { dmOnly: 'Nothing in the archive grants this, so the players do not see it.' }),
    withheld: a.withheld,
    sources: [...(a.scope !== 'aurora' ? ['Loot/boons.md'] : []), ...(a.aurora ? [`${a.aurora.file} › ${a.aurora.id}`] : [])],
  };
}
