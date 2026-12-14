/**
 * Reading a 5e stat block into a `Monster`, so a boss is ready to roll from a paste.
 *
 * It reads the three shapes the DM actually has:
 * - the campaign archive's markdown (`Enemies/…/*.md`): tables for the header, `### Actions`
 *   headings, `**Name.**` entries, flavour in `>` quotes;
 * - a 2014 stat block copied as plain text from a PDF or D&D Beyond: `Armor Class 15`,
 *   `STR DEX CON…` over `8 (−1) 14 (+2)…`, `Scimitar. Melee Weapon Attack: +4 to hit…`;
 * - a 2024 stat block: `AC 15 Initiative +2 (12)`, `Str 8 −1 −1`, `Attack Roll: +4`,
 *   `Dexterity Saving Throw: DC 13 … Success: Half damage.`
 *
 * It is a reader, not an oracle. Whatever it cannot place it leaves as text, and it says what
 * it could not find in `warnings`, so the DM checks the result in the editor before a fight
 * rather than at it. Flavour in a quote is never read for dice: the archive's Frost Blade note
 * mentions 2d10 cold damage *to an Allomancer*, which is not the blade's damage.
 *
 * Pure, no Angular.
 */

import { parseFormula } from './notation';
import {
  ABILITIES,
  Ability,
  ActionSection,
  DamagePart,
  Monster,
  MonsterAction,
  MultiRef,
  SaveSpec,
  Skill,
  modifier,
} from './monster';

export interface StatBlockResult {
  monster: Omit<Monster, 'id' | 'updatedAt'>;
  /** What the DM should check: a field not found, an action with nothing to roll. */
  warnings: string[];
}

const DAMAGE_TYPES = new Set([
  'acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder',
]);

const ABILITY_BY_NAME: Readonly<Record<string, Ability>> = {
  str: 'str', strength: 'str',
  dex: 'dex', dexterity: 'dex',
  con: 'con', constitution: 'con',
  int: 'int', intelligence: 'int',
  wis: 'wis', wisdom: 'wis',
  cha: 'cha', charisma: 'cha',
};

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  a: 1, an: 1, one: 1, once: 1, two: 2, twice: 2, three: 3, thrice: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

const SECTION_HEADINGS: ReadonlyArray<[RegExp, ActionSection]> = [
  [/^(special )?traits?$/i, 'trait'],
  [/^actions?$/i, 'action'],
  [/^bonus actions?$/i, 'bonus'],
  [/^reactions?$/i, 'reaction'],
  [/^(legendary|mythic) actions?$/i, 'legendary'],
  [/^lair actions?$/i, 'lair'],
  [/^(innate )?spell ?casting$/i, 'spell'],
];

/** Headings after which the text is the DM's guidance, kept as notes. */
const NOTE_HEADINGS = /^(encounter notes|tactics|combat notes|running (the|this) (encounter|fight))$/i;

const HEADER_LABEL =
  /^(armor class|ac|hit points|hp|speed|str|dex|con|int|wis|cha|saving throws|skills|damage (vulnerabilities|resistances|immunities)|condition immunities|immunities|resistances|vulnerabilities|gear|senses|languages|challenge|cr|proficiency bonus|initiative|mod|save)\b/i;

const DICE = String.raw`\d*\s*d\s*\d+(?:\s*[+\-−–]\s*\d+)?`;
const SIGNED = String.raw`[+\-−–]\s*\d+`;

interface Line {
  /** The line with its markdown taken out. */
  text: string;
  /** The line as written, for spotting a `**Name.**` entry. */
  raw: string;
  heading: { level: number; text: string } | null;
}

/** Read a stat block. Never throws; an unreadable paste gives an empty monster and warnings. */
export function parseStatBlock(input: string): StatBlockResult {
  const lines = toLines(input);
  const warnings: string[] = [];

  const acAt = lines.findIndex((l) => /^(armor class|ac)\b[\s:]*\d/i.test(l.text));
  const start = acAt < 0 ? 0 : Math.max(0, findMetaAbove(lines, acAt));
  const name = findName(lines, start);
  const meta = acAt > 0 && start < acAt && isMeta(lines[start].text) ? lines[start].text : '';

  // The header runs from the meta line to the last header field before the first section.
  const firstSection = lines.findIndex((l, i) => i > start && sectionOf(l) !== null);
  const headerScanEnd = firstSection < 0 ? lines.length : firstSection;
  let headerEnd = start;
  for (let i = start; i < headerScanEnd; i++) if (isHeaderLine(lines[i].text)) headerEnd = i;
  const header = lines.slice(start, headerEnd + 1).map((l) => l.text);
  const headerText = header.join('\n');

  const field = (re: RegExp) => {
    for (const l of header) {
      const m = re.exec(l);
      if (m) return m[1].trim();
    }
    return '';
  };

  let ac = field(/^(?:armor class|ac)[\s:]+(.+)$/i);
  ac = ac.replace(/\s*initiative\b.*$/i, '').trim();
  const hp = field(/^(?:hit points|hp)[\s:]+(.+)$/i);
  const speed = field(/^speed[\s:]+(.+)$/i);
  const cr = (field(/^(?:challenge|cr)[\s:]+(.+)$/i).match(/^[\d/]+/) ?? [''])[0];

  const { abilities, saves: tableSaves, found: foundAbilities } = readAbilities(headerText);
  const saves = { ...tableSaves, ...readBonusList(field(/^saving throws[\s:]+(.+)$/i)) };
  const skills: Skill[] = Object.entries(readNamedBonuses(field(/^skills[\s:]+(.+)$/i))).map(([n, bonus]) => ({ name: n, bonus }));
  const init = /initiative[\s:]*([+\-−–]\s*\d+)/i.exec(headerText);
  const initiative = init ? toInt(init[1]) : modifier(abilities.dex);

  if (!name) warnings.push('No name was found; give the monster one.');
  if (!ac) warnings.push('No Armor Class was found.');
  if (!hp) warnings.push('No Hit Points were found.');
  if (!foundAbilities) warnings.push('The ability scores were not found; they are all 10.');

  // ---- the entries ----
  const boldEntries = lines.some((l, i) => i > headerEnd && /^\*{2,3}[^*]+\*{2,3}/.test(l.raw));
  const actions: MonsterAction[] = [];
  let section: ActionSection | null = 'trait';
  let current: MonsterAction | null = null;
  const notes: string[] = [];
  let inNotes = false;
  let nextId = 1;

  const begin = (nameText: string, rest: string, sec: ActionSection) => {
    const { name: clean, recharge, uses } = splitName(nameText);
    current = { id: `a${nextId++}`, name: clean, section: sec, text: rest.trim(), attack: null, damage: [], save: null, recharge, uses, multi: [] };
    actions.push(current);
  };

  for (let i = headerEnd + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.heading) {
      const sec = sectionOf(line);
      current = null;
      if (sec) {
        section = sec;
        inNotes = false;
      } else if (NOTE_HEADINGS.test(line.heading.text)) {
        section = null;
        inNotes = true;
      } else {
        // An unknown heading (### Regional Effects, ## Spell Repertoire): what follows it is
        // neither an action nor a note, until a heading this reader knows.
        section = null;
        inNotes = false;
      }
      continue;
    }
    if (inNotes) {
      notes.push(line.text);
      continue;
    }
    if (!section) continue;
    const plainSection = sectionOfText(line.text);
    if (plainSection) {
      section = plainSection;
      current = null;
      continue;
    }

    const spells = spellLine(line.text);
    if (spells) {
      for (const s of spells) {
        actions.push({ id: `a${nextId++}`, name: s.name, section: 'spell', text: `${s.frequency}.`, attack: null, damage: [{ formula: s.formula, type: '' }], save: null, recharge: '', uses: s.frequency, multi: [] });
      }
      continue;
    }

    const entry = boldEntries ? boldEntry(line.raw) : plainEntry(line.text);
    if (entry) {
      begin(entry.name, entry.rest, section);
    } else if (current) {
      const c: MonsterAction = current;
      c.text = c.text ? `${c.text}\n${line.text}` : line.text;
    }
  }

  // ---- the dice in each entry ----
  for (const a of actions) {
    if (a.section === 'spell' && a.damage.length) continue;
    a.attack = readAttack(a.text);
    a.damage = readDamage(a.text);
    a.save = readSave(a.text);
  }
  const attackable = actions.filter((a) => a.section === 'action' && !/^multiattack/i.test(a.name));
  for (const a of actions) {
    if (!/^multiattack/i.test(a.name)) continue;
    a.multi = readMulti(a.text, attackable);
    if (!a.multi.length) warnings.push(`The Multiattack could not be matched to the attacks; set it in the editor.`);
  }
  if (!actions.some((a) => a.attack !== null || a.damage.length || a.save)) warnings.push('No attack, damage or saving throw was found to roll.');

  return {
    monster: {
      name: name.slice(0, 120),
      meta: meta.slice(0, 200),
      ac: ac.slice(0, 200),
      hp: hp.slice(0, 200),
      speed: speed.slice(0, 200),
      abilities,
      saves,
      skills,
      initiative,
      cr,
      notes: notes.join('\n').trim().slice(0, 20_000),
      actions: actions.map((a) => ({ ...a, text: a.text.slice(0, 4000) })).slice(0, 80),
    },
    warnings,
  };
}

// ---- lines ----

function toLines(input: string): Line[] {
  const out: Line[] = [];
  for (const rawLine of input.replace(/\r\n?/g, '\n').split('\n')) {
    let raw = rawLine.trim();
    if (!raw || /^([-*_]\s*){3,}$/.test(raw)) continue;
    if (raw.startsWith('>')) continue; // flavour, never read for dice
    const h = /^(#{1,6})\s+(.*)$/.exec(raw);
    if (h) {
      out.push({ text: strip(h[2]), raw, heading: { level: h[1].length, text: strip(h[2]) } });
      continue;
    }
    if (raw.startsWith('|')) {
      const cells = raw.split('|').slice(1, -1).map((c) => c.trim());
      if (cells.every((c) => /^:?-*:?$/.test(c))) continue;
      if (cells.every((c) => !c)) continue;
      const filled = cells.filter((c) => c);
      if (/^frequency$/i.test(strip(filled[0] ?? ''))) continue;
      raw = cells.length === 2 && cells[0] ? `${cells[0]}: ${cells[1]}` : filled.join(' ');
    }
    raw = raw.replace(/^[-•]\s+/, '');
    out.push({ text: strip(raw), raw, heading: null });
  }
  return out;
}

/** Markdown emphasis, footnote daggers and stray table colons taken out. */
function strip(s: string): string {
  return s
    .replace(/\*{1,3}([^*]+?)\*{1,3}/g, '$1')
    .replace(/(^|[\s(])_([^_]+)_(?=$|[\s).,;:])/g, '$1$2')
    .replace(/[*†‡]/g, '')
    .replace(/\s+:/g, ':')
    .replace(/::/g, ':')
    .replace(/\s+/g, ' ')
    .trim();
}

const SIZES = /^(tiny|small|medium|large|huge|gargantuan)\b/i;

function isMeta(text: string): boolean {
  return SIZES.test(text);
}

function findMetaAbove(lines: Line[], acAt: number): number {
  for (let i = acAt - 1; i >= Math.max(0, acAt - 4); i--) if (isMeta(lines[i].text)) return i;
  return acAt;
}

function findName(lines: Line[], start: number): string {
  // The archive's shape: "## Stat Block" then "**Name**".
  const block = lines.findIndex((l) => l.heading && /^stat ?block$/i.test(l.heading.text));
  if (block >= 0) {
    for (let i = block + 1; i < Math.min(lines.length, block + 4); i++) {
      if (/^\*{2,3}[^*]+\*{2,3}$/.test(lines[i].raw)) return lines[i].text;
    }
  }
  // The line before the size and type, as every stat block prints it.
  if (start > 0 && isMeta(lines[start].text) && !lines[start - 1].heading?.text.match(/^(lore|description)$/i)) {
    const above = lines[start - 1];
    if (above.text.length <= 120 && !/[.!?]$/.test(above.text)) return above.text;
  }
  const heading = lines.find((l) => l.heading && !sectionOf(l));
  if (heading) return heading.text;
  return lines[0]?.text.length <= 120 ? lines[0].text : '';
}

function isHeaderLine(text: string): boolean {
  if (HEADER_LABEL.test(text)) return true;
  return /^\d{1,2}\s*\(\s*[+\-−–]?\s*\d+\s*\)/.test(text) || /^(str|dex|con|int|wis|cha)(\s+(str|dex|con|int|wis|cha))+$/i.test(text);
}

function sectionOf(line: Line): ActionSection | null {
  return line.heading ? sectionOfText(line.heading.text) : null;
}

function sectionOfText(text: string): ActionSection | null {
  const t = text.replace(/:$/, '').trim();
  for (const [re, sec] of SECTION_HEADINGS) if (re.test(t)) return sec;
  return null;
}

// ---- the header ----

function toInt(s: string): number {
  return Number(s.replace(/[−–]/g, '-').replace(/\s+/g, ''));
}

function readAbilities(text: string): { abilities: Record<Ability, number>; saves: Partial<Record<Ability, number>>; found: boolean } {
  const abilities: Record<Ability, number> = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const saves: Partial<Record<Ability, number>> = {};

  // 2024: "Str 8 −1 −1", score, modifier, save.
  const inline = new RegExp(String.raw`\b(str|dex|con|int|wis|cha)\s+(\d{1,2})\s+(${SIGNED})\s+(${SIGNED})`, 'gi');
  let found = 0;
  for (const m of text.matchAll(inline)) {
    const a = ABILITY_BY_NAME[m[1].toLowerCase()];
    abilities[a] = Number(m[2]);
    const save = toInt(m[4]);
    if (save !== modifier(abilities[a])) saves[a] = save;
    found++;
  }
  if (found >= 6) return { abilities, saves, found: true };

  // 2014: the six scores in order, after "STR".
  const at = text.search(/\bSTR\b/i);
  if (at < 0) return { abilities, saves, found: false };
  const scores = [...text.slice(at).matchAll(new RegExp(String.raw`(\d{1,2})\s*\(\s*(${SIGNED})\s*\)`, 'g'))].slice(0, 6);
  if (scores.length < 6) return { abilities, saves, found: false };
  ABILITIES.forEach((a, i) => (abilities[a] = Number(scores[i][1])));
  return { abilities, saves, found: true };
}

/** "STR +14, DEX +15" or "Strength +14". */
function readBonusList(text: string): Partial<Record<Ability, number>> {
  const out: Partial<Record<Ability, number>> = {};
  for (const [n, bonus] of Object.entries(readNamedBonuses(text))) {
    const a = ABILITY_BY_NAME[n.toLowerCase()];
    if (a) out[a] = bonus;
  }
  return out;
}

function readNamedBonuses(text: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of text.matchAll(new RegExp(String.raw`([A-Za-z][A-Za-z' ]*?)\s*(${SIGNED})`, 'g'))) {
    out[m[1].trim().replace(/^,\s*/, '')] = toInt(m[2]);
  }
  return out;
}

// ---- entries ----

function boldEntry(raw: string): { name: string; rest: string } | null {
  const m = /^\*{2,3}(.+?)\*{2,3}\s*(.*)$/.exec(raw);
  if (!m) return null;
  const name = strip(m[1]).replace(/[.:]\s*$/, '').trim();
  if (!name || name.length > 80) return null;
  return { name, rest: strip(m[2]) };
}

const PLAIN_ENTRY = /^([A-Z][A-Za-z0-9'’ ,\-–/]{0,48}?(?:\s*\([^)]{1,40}\))?)\.\s+(.+)$/;

function plainEntry(text: string): { name: string; rest: string } | null {
  const m = PLAIN_ENTRY.exec(text);
  if (!m) return null;
  // "Hit: 5 (1d6 + 2)" or a sentence is not a name.
  if (/^(hit|miss|failure|success|failed save|successful save|trigger|response)$/i.test(m[1])) return null;
  return { name: m[1].trim(), rest: m[2] };
}

/** "Glacial Prison (Recharge 5–6)" → the name, the recharge and the uses. */
function splitName(name: string): { name: string; recharge: string; uses: string } {
  let recharge = '';
  const uses: string[] = [];
  const clean = name
    .replace(/\(([^)]*)\)/g, (_, inner: string) => {
      const r = /^recharge\s*(.*)$/i.exec(inner.trim());
      if (r) recharge = r[1].trim().replace(/-/g, '–');
      else uses.push(inner.trim());
      return '';
    })
    .replace(/\s+/g, ' ')
    .trim();
  return { name: clean || name, recharge, uses: uses.join(', ') };
}

const SPELL_LINE = /^(at will|cantrips?(?: \(at will\))?|\d+\/day(?: each)?|\d+(?:st|nd|rd|th)[- ]level(?: \([^)]*\))?)\s*:\s*(.+)$/i;

function spellLine(text: string): { name: string; formula: string; frequency: string }[] | null {
  const m = SPELL_LINE.exec(text);
  if (!m) return null;
  const frequency = m[1].replace(/^at will$/i, 'At will');
  const out: { name: string; formula: string; frequency: string }[] = [];
  for (const item of m[2].split(',')) {
    const s = new RegExp(String.raw`^\s*(.+?)\s*\(\s*(${DICE})\s*\)`).exec(item);
    if (!s) continue;
    const formula = normaliseDice(s[2]);
    if (!parseFormula(formula).ok) continue;
    out.push({ name: s[1].charAt(0).toUpperCase() + s[1].slice(1), formula, frequency });
  }
  return out;
}

// ---- the dice in an entry ----

function normaliseDice(s: string): string {
  return s
    .replace(/\s+/g, '')
    .replace(/[−–]/g, '-')
    .replace(/([+-])/g, ' $1 ')
    .trim();
}

function readAttack(text: string): number | null {
  const m = new RegExp(String.raw`(${SIGNED})\s+to hit`, 'i').exec(text) ?? new RegExp(String.raw`attack roll:\s*(${SIGNED})`, 'i').exec(text);
  return m ? toInt(m[1]) : null;
}

function readDamage(text: string): DamagePart[] {
  const out: DamagePart[] = [];
  const seen = new Set<number>();
  const push = (dice: string, type: string | undefined, at: number) => {
    const formula = normaliseDice(dice);
    if (!parseFormula(formula).ok) return;
    seen.add(at);
    const t = (type ?? '').trim().toLowerCase();
    out.push({ formula, type: DAMAGE_TYPES.has(t) ? t : '' });
  };
  // "27 (4d12 + 12) slashing damage", "(5d8) cold damage"
  const bracketed = new RegExp(String.raw`(?:\d+\s*)?\(\s*(${DICE})\s*\)\s*(?:([A-Za-z]+)\s+)?damage`, 'gi');
  for (const m of text.matchAll(bracketed)) push(m[1], m[2], m.index ?? 0);
  // "takes 2d6 fire damage", only where it was not already read in brackets.
  const bare = new RegExp(String.raw`(?<![\d(])(${DICE})\s+(?:([A-Za-z]+)\s+)?damage`, 'gi');
  for (const m of text.matchAll(bare)) {
    const at = m.index ?? 0;
    if ([...seen].some((s) => Math.abs(s - at) < 12)) continue;
    push(m[1], m[2], at);
  }
  return out.slice(0, 8);
}

function readSave(text: string): SaveSpec | null {
  const names = 'strength|dexterity|constitution|intelligence|wisdom|charisma';
  const m14 = new RegExp(String.raw`DC\s*(\d+)\s+(${names})\s+saving throw`, 'i').exec(text);
  const m24 = new RegExp(String.raw`(${names})\s+saving throw:\s*DC\s*(\d+)`, 'i').exec(text);
  const dc = m14 ? Number(m14[1]) : m24 ? Number(m24[2]) : null;
  const ability = m14 ? m14[2] : m24 ? m24[1] : null;
  if (dc === null || !ability) return null;
  const half = /half (as much )?(the )?damage|halves the damage|success:\s*half/i.test(text);
  return { dc, ability: ABILITY_BY_NAME[ability.toLowerCase()], half };
}

/**
 * Which attacks a Multiattack makes. Only the first alternative is read ("makes three Frost
 * Blade attacks, or makes two … and casts a spell" is three Frost Blades), and each attack is
 * counted by the number word just before it.
 */
function readMulti(text: string, attacks: readonly MonsterAction[]): MultiRef[] {
  const clause = text.split(/,?\s+or\s+/i)[0].toLowerCase();
  const out: MultiRef[] = [];
  for (const a of attacks) {
    const base = a.name.toLowerCase();
    const forms = [...new Set([base, `${base}s`, base.replace(/s$/, ''), base.split(' ').slice(-1)[0]])].filter((f) => f.length >= 3);
    let best: { at: number; len: number } | null = null;
    for (const f of forms) {
      const re = new RegExp(String.raw`\b${escapeRe(f)}(e?s)?\b`, 'i');
      const m = re.exec(clause);
      if (m && (!best || f.length > best.len)) best = { at: m.index, len: f.length };
    }
    if (!best) continue;
    const before = clause.slice(0, best.at).trim().split(/\s+/).slice(-4);
    let count = 0;
    for (let i = before.length - 1; i >= 0; i--) {
      const w = before[i].replace(/[^a-z0-9]/g, '');
      if (NUMBER_WORDS[w] !== undefined) {
        count = NUMBER_WORDS[w];
        break;
      }
      if (/^\d+$/.test(w)) {
        count = Number(w);
        break;
      }
    }
    out.push({ action: a.id, count: count || 1 });
    if (!count) (out[out.length - 1] as MultiRef & { guessed?: boolean }).guessed = true;
  }
  // "makes two attacks with its scimitar": the total, when one attack was named without a count.
  const total = /makes (\w+) (?:\w+ )?attacks?/.exec(clause);
  if (total && out.length === 1 && (out[0] as MultiRef & { guessed?: boolean }).guessed) {
    const n = NUMBER_WORDS[total[1]] ?? Number(total[1]);
    if (Number.isFinite(n) && n > 0) out[0].count = n;
  }
  return out.map(({ action, count }) => ({ action, count: Math.min(10, count) }));
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

