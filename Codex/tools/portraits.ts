/**
 * Cutting the campaign's portraits down to thumbnails the roster can load all at once.
 *
 * The archive's art is full-size: some of it runs to two megabytes, and the roster shows
 * ninety cards. Served as they are, opening the Codex would pull down tens of megabytes
 * of artwork to draw at sixty pixels square. So the build copies them out instead, square
 * and small, and the app never reaches into the archive at runtime.
 *
 * **Several people have more than one picture**, and for the layered identities that is
 * the point: Meanas before and after she took the throne, Draconus as his worshippers
 * know him and as his smiths do, Elysse in her own shape and in her dragon's. Those go in
 * `PORTRAIT_GALLERIES`, primary first, and each one is written out as `<id>-2`, `<id>-3`
 * and so on beside the primary.
 *
 * Two sources, in order:
 *
 *   1. **`NPC/portraits/` beside the dossier** — the folder the DM edits. Drop a file in,
 *      named after the person, and it wins. `Lady Envy.jpg` replaces her primary;
 *      `Lady Envy 2.jpg` becomes the second picture in her gallery.
 *   2. The curated `PORTRAITS` and `PORTRAIT_GALLERIES` maps, pointing into the archive.
 *
 * `public/portraits/` is neither. It is build output, cleared and rewritten every time,
 * so anything edited there is gone on the next build.
 *
 * **The thumbnail is cropped to the head, by geometry, not by saliency.** sharp's
 * `attention` strategy was tried first and is wrong for this corpus: it finds the busiest
 * region, and on a full-body fantasy illustration that is the armour, the robes or the
 * legs. A roster of torsos is no use to a DM trying to recognise a face.
 *
 * So: on a tall image, take a square near the top whose side is a fraction of the height
 * — about head-and-shoulders for a standing figure — and on a square or landscape one,
 * take the largest square, nudged up a little. Crude, and it beats saliency on every
 * image in this archive.
 */

import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import sharp from 'sharp';
import {
  PORTRAITS,
  PORTRAIT_DM_ONLY,
  PORTRAIT_GALLERIES,
  PORTRAIT_ROTATIONS,
} from '../src/app/dossier/portraits';

/** The roster thumbnail: square, and no bigger than a card needs on a 2x display. */
const THUMB = 400;
const THUMB_QUALITY = 82;

/**
 * The dossier image: the whole picture, not a square of it, because a detail page has
 * room to show the art as it was drawn. Capped on the long edge — one of these loads at
 * a time, so it can afford to be large, but the archive's two-megabyte originals cannot.
 */
const FULL_EDGE = 1000;
const FULL_QUALITY = 80;

/** Taller than this and the art is a standing figure, not a head-and-shoulders portrait. */
const TALL_RATIO = 1.25;
/** On tall art, the head and shoulders occupy roughly this much of the height. */
const HEAD_HEIGHT = 0.38;
/** How far down the spare height to start, so a crop is not flush against the frame. */
const HEAD_INSET = 0.06;

const IMAGE_TYPES = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.tiff', '.gif']);

/** The square to cut from an image of these dimensions, aimed at the subject's head. */
export function headSquare(width: number, height: number): {
  left: number;
  top: number;
  side: number;
} {
  const tall = height / width >= TALL_RATIO;
  const side = tall ? Math.round(Math.min(width, height * HEAD_HEIGHT)) : Math.min(width, height);
  const spare = height - side;
  return {
    side,
    left: Math.round((width - side) / 2),
    top: Math.round(Math.min(Math.max(0, spare * HEAD_INSET), Math.max(0, spare))),
  };
}

/** One picture of someone, as published. */
export interface PublishedImage {
  thumb: string;
  full: string;
  /** Present and true only for a picture the players must not see. */
  dmOnly?: boolean;
}

export interface PortraitResult {
  /** Record id to published thumbnail path, for the roster cards. */
  paths: Record<string, string>;
  /** Record id to published full-image path, for the dossier page. */
  fullPaths: Record<string, string>;
  /** Record id to every picture of them, primary first. */
  galleries: Record<string, PublishedImage[]>;
  written: number;
  /** How many came from the editable folder rather than the curated maps. */
  fromOverrides: number;
  /** Curated sources no longer on disk. */
  missing: string[];
  /** Sources carrying an EXIF rotation that was ignored. Worth a look. */
  rotated: string[];
  /** Pictures turned on purpose, by PORTRAIT_ROTATIONS. */
  turned: string[];
  /** Files in the editable folder that match nobody. Almost always a typo. */
  unmatched: string[];
  /** DM-only pictures not written at all, because this is a player build. */
  withheld: string[];
  bytes: number;
}

/** Normalised alias to record id, for matching a filename to a person. */
export type NameIndex = Record<string, string>;

const normalise = (s: string) => s.replace(/[^a-z0-9]/gi, '').toLowerCase();

/** `<id>`, `<id>-2`, `<id>-3` … — the published stem of the nth picture of someone. */
export function imageStem(id: string, index: number): string {
  return index === 0 ? id : `${id}-${index + 1}`;
}

/** Builds the lookup a filename in the editable folder is matched against. */
export function nameIndex(records: readonly { id: string; aliases: string[] }[]): NameIndex {
  const index: NameIndex = {};
  const add = (key: string, id: string) => {
    const k = normalise(key);
    if (k && !(k in index)) index[k] = id;
  };

  for (const record of records) {
    // The id itself always works, so `the-panion-seer-thetas.jpg` is a valid filename.
    add(record.id, record.id);
    for (const alias of record.aliases) {
      add(alias, record.id);
      add(alias.replace(/^The\s+/i, ''), record.id);
    }
  }
  return index;
}

/**
 * Splits a filename stem into the person and which of their pictures it is.
 * `Lady Envy` → index 0. `Lady Envy 2`, `Lady Envy-2`, `Lady Envy (2)`, `Lady Envy2` → index 1.
 *
 * Deliberately narrow, because names in this roster end in digits. **`Col 911.jpg` is
 * Col's portrait, not Col's eleventh**, so a single digit is required, the remainder must
 * not itself end in a digit, and numbering starts at 2 — `Varick 1` is a name.
 */
export function readStem(stem: string): { name: string; index: number } {
  const m = stem.match(/^(.*?)\s*(?:\(\s*(\d)\s*\)|[\s._-](\d)|(\d))$/);
  const digit = m?.[2] ?? m?.[3] ?? m?.[4];
  const name = m?.[1].trim() ?? '';

  if (digit && name && !/\d$/.test(name) && Number(digit) >= 2) {
    return { name, index: Number(digit) - 1 };
  }
  return { name: stem.trim(), index: 0 };
}

/**
 * Reads the editable folder, returning record id to a sparse list of absolute paths by
 * picture index. A file whose name matches nobody is returned separately rather than
 * ignored: a misspelled filename that silently does nothing is worse than being told.
 */
export function readOverrides(
  dir: string,
  index: NameIndex,
): { found: Record<string, string[]>; unmatched: string[] } {
  const found: Record<string, string[]> = {};
  const unmatched: string[] = [];
  if (!existsSync(dir)) return { found, unmatched };

  for (const file of readdirSync(dir).sort()) {
    const extension = extname(file).toLowerCase();
    if (!IMAGE_TYPES.has(extension)) continue;

    const { name, index: n } = readStem(file.slice(0, -extension.length));
    const id = index[normalise(name)];
    if (!id) {
      unmatched.push(file);
      continue;
    }
    (found[id] ??= [])[n] = join(dir, file);
  }
  return { found, unmatched };
}

/** Every picture of one person, curated map first, then overridden per index. */
function sourcesFor(id: string, archiveRoot: string, overrides: string[] | undefined): string[] {
  const curated = [PORTRAITS[id], ...(PORTRAIT_GALLERIES[id] ?? [])]
    .filter((p): p is string => Boolean(p))
    .map((p) => resolve(archiveRoot, p));

  if (!overrides) return curated;

  const merged = [...curated];
  overrides.forEach((path, i) => {
    if (path) merged[i] = path;
  });
  // A sparse override (`Name 3.jpg` with no `Name 2.jpg`) must not leave a hole.
  return merged.filter(Boolean);
}

/**
 * Writes one picture twice: the head-cropped square thumbnail and the whole picture,
 * capped. The pixels are taken as they are (see the note on EXIF orientation below).
 * Also used for the Company's portraits, so both read alike.
 */
export async function writeThumbAndFull(pixels: Buffer | string, thumbTarget: string, fullTarget: string): Promise<number> {
  const base = sharp(pixels);
  // The crop has to be measured against these pixels rather than against the source's
  // `metadata()`, which is the wrong way round for anything turned.
  const { width = 0, height = 0 } = await base.metadata();
  const crop = headSquare(width, height);

  await base
    .clone()
    .extract({ left: crop.left, top: crop.top, width: crop.side, height: crop.side })
    .resize(THUMB, THUMB, { fit: 'cover' })
    .jpeg({ quality: THUMB_QUALITY, mozjpeg: true })
    .toFile(thumbTarget);

  await base
    .clone()
    // `withoutEnlargement` so a small original is served at its own size rather than
    // blown up into a soft mess.
    .resize(FULL_EDGE, FULL_EDGE, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: FULL_QUALITY, mozjpeg: true })
    .toFile(fullTarget);

  return statSync(thumbTarget).size + statSync(fullTarget).size;
}

/**
 * Writes every picture into `outDir` as `<id>.jpg`, `<id>-2.jpg` …
 * A source that has gone missing is reported rather than thrown: the archive is a living
 * folder, and one moved picture should not stop a build.
 */
export async function buildPortraits(
  archiveRoot: string,
  overrideDir: string,
  outDir: string,
  index: NameIndex,
  /**
   * False for a player build, which must not merely omit a DM-only picture from the JSON
   * but must never write the file — `public/portraits/` is served by filename.
   */
  includeDmOnly = true,
): Promise<PortraitResult> {
  // Cleared first, so a picture removed from the maps or the folder stops being served.
  if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const fullDir = join(outDir, 'full');
  mkdirSync(fullDir, { recursive: true });

  const { found: overrides, unmatched } = readOverrides(overrideDir, index);

  const ids = [...new Set([...Object.keys(PORTRAITS), ...Object.keys(overrides)])];

  const paths: Record<string, string> = {};
  const fullPaths: Record<string, string> = {};
  const galleries: Record<string, PublishedImage[]> = {};
  const missing: string[] = [];
  const rotated: string[] = [];
  const turned: string[] = [];
  const withheld: string[] = [];
  let fromOverrides = 0;
  let bytes = 0;

  for (const id of ids) {
    const sources = sourcesFor(id, archiveRoot, overrides[id]);
    const published: PublishedImage[] = [];

    for (let i = 0; i < sources.length; i++) {
      const source = sources[i];
      if (!existsSync(source)) {
        missing.push(`${imageStem(id, i)} → ${source}`);
        continue;
      }

      const stem = imageStem(id, i);
      const dmOnly = PORTRAIT_DM_ONLY.has(stem);
      if (dmOnly && !includeDmOnly) {
        withheld.push(stem);
        continue;
      }
      const image = sharp(source);

      // EXIF orientation is deliberately NOT applied. Sixteen files in this archive carry
      // a rotation tag whose turn is already baked into their pixels; honouring it lays a
      // standing figure on her side. Turning is explicit instead, through
      // PORTRAIT_ROTATIONS, keyed by the published stem so a gallery picture can be
      // turned without touching the primary.
      const { orientation } = await image.metadata();
      const turn = PORTRAIT_ROTATIONS[stem];
      if (turn) {
        turned.push(`${stem} (turned ${turn}°)`);
      } else if (orientation !== undefined && orientation !== 1) {
        rotated.push(`${stem} (EXIF orientation ${orientation}, ignored)`);
      }

      // Decode (and turn) once, into a buffer both outputs branch from. The crop has to
      // be measured against these pixels rather than against `metadata()`, which reports
      // the source's own dimensions — the wrong way round for anything turned.
      const pixels = turn ? await image.rotate(turn).toBuffer() : await image.toBuffer();
      const thumbTarget = join(outDir, `${stem}.jpg`);
      const fullTarget = join(fullDir, `${stem}.jpg`);
      await writeThumbAndFull(pixels, thumbTarget, fullTarget);

      published.push({
        thumb: `portraits/${stem}.jpg`,
        full: `portraits/full/${stem}.jpg`,
        ...(dmOnly ? { dmOnly: true } : {}),
      });
      bytes += statSync(thumbTarget).size + statSync(fullTarget).size;
      if (overrides[id]?.[i]) fromOverrides++;
    }

    if (!published.length) continue;
    paths[id] = published[0].thumb;
    fullPaths[id] = published[0].full;
    galleries[id] = published;
  }

  return {
    paths,
    fullPaths,
    galleries,
    written: Object.values(galleries).reduce((n, g) => n + g.length, 0),
    fromOverrides,
    missing,
    rotated,
    turned,
    unmatched,
    withheld,
    bytes,
  };
}

/** Published paths of anything already in `outDir`, for a build that skips the resize. */
export function existingPortraits(outDir: string): {
  paths: Record<string, string>;
  fullPaths: Record<string, string>;
  galleries: Record<string, PublishedImage[]>;
} {
  const paths: Record<string, string> = {};
  const fullPaths: Record<string, string> = {};
  const galleries: Record<string, PublishedImage[]> = {};
  if (!existsSync(outDir)) return { paths, fullPaths, galleries };

  for (const file of readdirSync(outDir).sort()) {
    if (!file.endsWith('.jpg')) continue;
    const stem = file.slice(0, -4);
    const m = stem.match(/^(.*)-(\d{1,2})$/);
    const id = m ? m[1] : stem;
    const i = m ? Number(m[2]) - 1 : 0;
    (galleries[id] ??= [])[i] = {
      thumb: `portraits/${stem}.jpg`,
      full: `portraits/full/${stem}.jpg`,
    };
  }

  for (const [id, gallery] of Object.entries(galleries)) {
    const dense = gallery.filter(Boolean);
    galleries[id] = dense;
    if (dense.length) {
      paths[id] = dense[0].thumb;
      fullPaths[id] = dense[0].full;
    }
  }
  return { paths, fullPaths, galleries };
}
