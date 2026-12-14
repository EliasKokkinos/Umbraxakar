/**
 * Character sheets: which of the files in a player's folder is their latest sheet, and who
 * may see it.
 *
 * Two kinds, each chosen separately: the PDF a player prints from Aurora Builder, and the
 * Aurora Builder character file itself (`.dnd5e`, which is XML). The folder is the players'
 * own (`CODEX_PLAYERS_FOLDER`), years deep: old sheets in `Sheets/`, the ruined future's in
 * `Future/`, backups in `bck/`, and documents that are not sheets at all.
 *
 * **The latest** is decided like this, and every file passed over is reported with why:
 *   1. Not a sheet: a PDF without form fields (a backstory, an item handout) is not one.
 *      The tool decides that from the bytes; here it is the `isSheet` flag.
 *   2. Not the current timeline: anything under `Future/`, a name saying "Old Timeline",
 *      and a file that is a copy of one in `Future/` (same extension, same size).
 *   3. Not a backup: `bck/` is used only when it holds the only candidate of that kind.
 *   4. Of what is left, the highest level wins, the newer breaking a tie; an unlevelled
 *      file wins only if it is newer than that best levelled one.
 *
 * The level comes from the file name (`Lvl17`, `_10_lvl`, `darwin 16 A`, `darwin11`),
 * never from a date in it, a `(12)` copy counter, or a number that is part of the
 * character's name. An Aurora file states its own level, and that is used instead.
 *
 * Pure, no Angular, no file system.
 */

import { isMarked } from './markdown';

export type SheetKind = 'pdf' | 'aurora';

/** One file in a character's folder, as the tool found it. */
export interface SheetFile {
  /** Relative to the players' folder, forward slashes. */
  path: string;
  kind: SheetKind;
  /** ISO date of the last modification. */
  modified: string;
  size: number;
  /** A PDF with form fields. Always true for an Aurora file. */
  isSheet: boolean;
  /** For an Aurora file: what it says about itself. */
  aurora?: AuroraCharacter;
}

export interface SheetChoice {
  file: SheetFile;
  level?: number;
  levelFrom?: 'name' | 'file';
  /** Chosen from `bck/` because nothing else of its kind was there. */
  fromBackup: boolean;
}

export interface Passed {
  path: string;
  reason: string;
}

export interface SheetSelection {
  chosen: SheetChoice[];
  passedOver: Passed[];
}

export function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

function segments(path: string): string[] {
  return path.split('/').slice(0, -1).map((s) => s.toLowerCase());
}

/** The level a file name states, if it states one. */
export function levelFromName(name: string, nameWords: readonly string[] = []): number | undefined {
  const own = new Set(nameWords.map((w) => w.toLowerCase()));
  const stem = name
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/\d{4}-\d{2}-\d{2}/g, ' ')
    .replace(/\(\s*\d+\s*\)/g, ' ');
  for (const token of stem.split(/[\s_\-()]+/).filter(Boolean)) {
    if (own.has(token)) continue;
    const m = token.match(/^(?:lvl|level)?(\d{1,2})$/) ?? token.match(/^[a-z]+?(\d{1,2})$/) ?? token.match(/^(\d{1,2})[a-z]+$/);
    if (!m) continue;
    const n = Number(m[1]);
    if (n >= 1 && n <= 20) return n;
  }
  return undefined;
}

/** Why a file belongs to the ruined future rather than the current character, if it does. */
export function futureReason(file: SheetFile, all: readonly SheetFile[]): string | undefined {
  if (segments(file.path).includes('future')) return 'from the Future/ timeline';
  if (/old[\s_-]*timeline/i.test(fileName(file.path))) return 'named for the old timeline';
  const ext = (p: string) => p.slice(p.lastIndexOf('.')).toLowerCase();
  const copy = all.find((f) => f !== file && segments(f.path).includes('future') && f.size === file.size && ext(f.path) === ext(file.path));
  return copy ? `a copy of ${copy.path}` : undefined;
}

export function isBackup(path: string): boolean {
  return segments(path).some((s) => s === 'bck' || s === 'backup' || s === 'backups');
}

/** The latest sheet of each kind in one character's folder, and everything passed over. */
export function chooseSheets(files: readonly SheetFile[], nameWords: readonly string[] = []): SheetSelection {
  const chosen: SheetChoice[] = [];
  const passedOver: Passed[] = [];
  const pass = (f: SheetFile, reason: string) => passedOver.push({ path: f.path, reason });

  for (const kind of ['pdf', 'aurora'] as const) {
    const current: SheetFile[] = [];
    for (const f of files.filter((x) => x.kind === kind)) {
      if (!f.isSheet) {
        pass(f, 'not a character sheet (a PDF without form fields)');
        continue;
      }
      const future = futureReason(f, files);
      if (future) pass(f, future);
      else current.push(f);
    }
    const main = current.filter((f) => !isBackup(f.path));
    const pool = main.length ? main : current;
    if (main.length) for (const f of current.filter((x) => isBackup(x.path))) pass(f, 'a backup in bck/');
    if (!pool.length) continue;

    const levelled = pool
      .map((file) => ({ file, ...levelOf(file, nameWords) }))
      .sort((a, b) => (b.level ?? 0) - (a.level ?? 0) || b.file.modified.localeCompare(a.file.modified));
    const bestLevelled = levelled.find((x) => x.level !== undefined);
    const newestUnlevelled = levelled.filter((x) => x.level === undefined).sort((a, b) => b.file.modified.localeCompare(a.file.modified))[0];
    const winner =
      bestLevelled && newestUnlevelled
        ? newestUnlevelled.file.modified > bestLevelled.file.modified
          ? newestUnlevelled
          : bestLevelled
        : (bestLevelled ?? newestUnlevelled)!;

    chosen.push({
      file: winner.file,
      ...(winner.level !== undefined ? { level: winner.level, levelFrom: winner.levelFrom } : {}),
      fromBackup: isBackup(winner.file.path),
    });
    for (const other of levelled) {
      if (other === winner) continue;
      const lower = winner.level !== undefined && other.level !== undefined && other.level < winner.level;
      pass(other.file, lower ? `a lower level (${other.level})` : 'older');
    }
  }
  return { chosen, passedOver };
}

function levelOf(file: SheetFile, nameWords: readonly string[]): { level?: number; levelFrom?: 'name' | 'file' } {
  if (file.aurora?.level !== undefined) return { level: file.aurora.level, levelFrom: 'file' };
  const level = levelFromName(fileName(file.path), nameWords);
  return level !== undefined ? { level, levelFrom: 'name' } : {};
}

// ---- the Aurora character file ----

export interface AuroraCharacter {
  name?: string;
  level?: number;
  /** The free-text fields a player writes in: backstory, notes, allies, quests and the like. */
  notes: string[];
  /** Every element id the character was built from. */
  elementIds: string[];
}

const NOTE_TAGS = ['backstory', 'note', 'allies', 'additional', 'quest', 'treasure', 'additional-features', 'background-traits', 'background-ideals', 'background-bonds', 'background-flaws', 'background-trinket'];

/** Reads what an Aurora `.dnd5e` file says about its character. Regex, not a parser: the file is large and only these fields matter. */
export function readAuroraCharacter(xml: string): AuroraCharacter {
  const text = xml.replace(/^﻿/, '');
  const display = text.match(/<display-properties\b[\s\S]*?<\/display-properties>/)?.[0] ?? '';
  const name = clean(display.match(/<name>([\s\S]*?)<\/name>/)?.[1] ?? '');
  const levelText = display.match(/<level>\s*(\d+)\s*<\/level>/)?.[1];
  const notes: string[] = [];
  for (const tag of NOTE_TAGS) {
    for (const m of text.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g'))) {
      const value = clean(m[1]);
      if (value && !/^[_\-.\s]*$/.test(value)) notes.push(value);
    }
  }
  const elementIds = [...new Set([...text.matchAll(/\bid="(ID_[A-Z0-9_]+)"/g)].map((m) => m[1]))];
  return { ...(name ? { name } : {}), ...(levelText ? { level: Number(levelText) } : {}), notes, elementIds };
}

function clean(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---- who sees it ----

/**
 * Why a sheet stays in the DM build, or undefined if the party may have it.
 *
 * A sheet a player made for their own character, fallen ones included, is the party's own
 * document. A DM-run character's is the DM's: it would say what the archive keeps from the
 * players. Beyond that, the archive's own DM-only wording in the file name or in the
 * Aurora file's notes keeps a sheet back.
 */
export function sheetDmOnly(runBy: 'player' | 'dm', file: SheetFile): string | undefined {
  if (runBy === 'dm') return 'the Dungeon Master runs this character';
  if (isMarked(fileName(file.path))) return 'its file name is marked for the Dungeon Master';
  const marked = file.aurora?.notes.find((n) => isMarked(n));
  if (marked) return 'its Aurora notes carry a passage marked for the Dungeon Master';
  return undefined;
}

/** A published sheet, as the payload carries it. */
export interface SheetRef {
  kind: SheetKind;
  /** The served path, `sheets/<character>/<file>`. */
  href: string;
  /** The name it downloads as: the player's own file name. */
  fileName: string;
  level?: number;
  /** YYYY-MM-DD. */
  modified: string;
  size: number;
  /** Present only in the DM payload: why the players do not get it. */
  dmOnly?: string;
}

/** The served name of a sheet: the original name, made safe for a URL. */
export function servedName(name: string): string {
  const dot = name.lastIndexOf('.');
  const stem = (dot > 0 ? name.slice(0, dot) : name)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${stem || 'sheet'}${dot > 0 ? name.slice(dot).toLowerCase() : ''}`;
}
