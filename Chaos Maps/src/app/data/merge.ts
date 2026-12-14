/**
 * A three-way merge of stored documents, for when two writers changed one document: the app
 * on the laptop and the bridge (`tools/bridge`), or two laptops.
 *
 * `base` is what both started from, `mine` and `theirs` the two edits. Whatever only one
 * side changed is taken from that side. Lists of `{ id }` items (sessions, monsters, cast,
 * scenes, actions) merge item by item, so an added monster and an edited session note both
 * survive; plain objects merge key by key. Where both sides changed the same value, `mine`
 * wins. An item one side deleted and the other left alone stays deleted.
 *
 * Pure, no Angular: the bridge uses it too.
 */
export function mergeDocs(base: unknown, mine: unknown, theirs: unknown): unknown {
  if (same(mine, base)) return theirs;
  if (same(theirs, base) || same(mine, theirs)) return mine;

  if (isIdList(mine) && isIdList(theirs)) {
    const b = byId(isIdList(base) ? base : []);
    const m = byId(mine);
    const t = byId(theirs);
    const order = [...t.keys(), ...[...m.keys()].filter((id) => !t.has(id))];
    const out: unknown[] = [];
    for (const id of order) {
      const merged = mergeDocs(b.get(id), m.get(id), t.get(id));
      if (merged !== undefined) out.push(merged);
    }
    return out;
  }

  if (isPlain(mine) && isPlain(theirs)) {
    const b = isPlain(base) ? base : {};
    const keys = [...Object.keys(theirs), ...Object.keys(mine).filter((k) => !(k in theirs))];
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      const merged = mergeDocs(b[key], mine[key], theirs[key]);
      if (merged !== undefined) out[key] = merged;
    }
    return out;
  }

  return mine;
}

/** Structural equality over JSON values. Key order does not matter. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
  }
  if (isPlain(a) && isPlain(b)) {
    const ka = Object.keys(a).filter((k) => a[k] !== undefined);
    const kb = Object.keys(b).filter((k) => b[k] !== undefined);
    return ka.length === kb.length && ka.every((k) => same(a[k], b[k]));
  }
  return false;
}

function isPlain(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIdList(value: unknown): value is { id: string }[] {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  for (const item of value) {
    if (!isPlain(item) || typeof item['id'] !== 'string' || ids.has(item['id'])) return false;
    ids.add(item['id']);
  }
  return true;
}

function byId(list: readonly { id: string }[]): Map<string, unknown> {
  return new Map(list.map((item) => [item.id, item]));
}
