/**
 * What a loaded map is, and how it crosses from the control window to the TV.
 *
 * A map is never copied, converted or uploaded. The app holds a `File` — from a drop or
 * from the library folder — and each window makes its own object URL for it. A `File` is
 * structured-cloneable and a clone shares the same underlying bytes, so handing a 180 MB
 * UHD video to the other window over `BroadcastChannel` costs nothing.
 */

export type MapKind = 'image' | 'video';

export interface MapMeta {
  /** The filename, shown in the control window and used to read grid hints. */
  name: string;
  /** Path below the library root, for maps found in nested folders. */
  path: string;
  size: number;
  kind: MapKind;
}

const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp'];
/** `.m4v` is an MP4 container and plays natively — nothing here is ever transcoded. */
const VIDEO_EXT = ['mp4', 'm4v', 'webm', 'ogv'];

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

/** The kind of map this file is, or null if it is not a map at all. */
export function kindFor(name: string, mime = ''): MapKind | null {
  const ext = extensionOf(name);
  if (IMAGE_EXT.includes(ext)) return 'image';
  if (VIDEO_EXT.includes(ext)) return 'video';
  // Fall back to the reported type for a file with no useful extension.
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  return null;
}

export function isMapFile(name: string, mime = ''): boolean {
  return kindFor(name, mime) !== null;
}

/**
 * The identity a grid preset is stored against.
 *
 * Name plus byte length, not a content hash: hashing a 180 MB video to look up a preset
 * would stall the table for seconds. Two different maps colliding on both would be
 * remarkable, and re-exporting a map changes its length, which correctly invalidates a
 * preset that no longer fits the art.
 */
export function mapKey(meta: Pick<MapMeta, 'name' | 'size'>): string {
  return `${meta.name.toLowerCase()}:${meta.size}`;
}

export function metaFor(file: File, path = ''): MapMeta | null {
  const kind = kindFor(file.name, file.type);
  if (!kind) return null;
  return { name: file.name, path: path || file.name, size: file.size, kind };
}

/** A map plus the object URL this window should render it from. */
export interface MapSource {
  meta: MapMeta;
  file: File;
  url: string;
}

export function openSource(meta: MapMeta, file: File): MapSource {
  return { meta, file, url: URL.createObjectURL(file) };
}

/** Object URLs pin the file in memory until revoked, so every swap releases the old one. */
export function closeSource(source: MapSource | null): void {
  if (source) URL.revokeObjectURL(source.url);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['kB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}
