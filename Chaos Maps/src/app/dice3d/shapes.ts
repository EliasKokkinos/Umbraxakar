/**
 * The polyhedral dice as plain geometry: vertices, faces, which number each face carries, and
 * how to read the number that came up.
 *
 * No three.js and no physics here, so the part that decides what a die shows is tested in
 * Node. The renderer builds meshes and collision shapes from these numbers.
 *
 * **How a die lands on the number the app rolled.** The result is decided first, by the dice
 * engine with the browser's fair random source; the 3D throw is only the show. The throw is
 * simulated to rest, the face that ended on top is read, and that face is given the rolled
 * number by swapping two labels (`labelsFor`). The die is then drawn with those labels and the
 * recorded throw played back, so it tumbles honestly and lands on the right number. On a d4 the
 * number is read off the top vertex instead, as a real d4 is.
 */

export type Vec3 = readonly [number, number, number];

export interface DieShape {
  sides: number;
  vertices: Vec3[];
  /** Each face as vertex indices, wound counter-clockwise seen from outside. */
  faces: number[][];
  /** What a reading of face (or, on a d4, vertex) index `i` means, before any swap. */
  values: number[];
  /** A d4 is read off the vertex that points up; every other die off the face. */
  readBy: 'face' | 'vertex';
  /** How a value is printed: a d10 shows 0 for 10, a tens die 00–90. */
  print: (value: number) => string;
}

export type DieKind = 4 | 6 | 8 | 10 | 12 | 20 | 'tens';

const PHI = (1 + Math.sqrt(5)) / 2;

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function scale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}
export function normalize(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
export function centroid(points: Vec3[]): Vec3 {
  const s = points.reduce<[number, number, number]>((acc, p) => [acc[0] + p[0], acc[1] + p[1], acc[2] + p[2]], [0, 0, 0]);
  return [s[0] / points.length, s[1] / points.length, s[2] / points.length];
}

/** The outward unit normal of a face. */
export function faceNormal(shape: Pick<DieShape, 'vertices'>, face: number[]): Vec3 {
  const [a, b, c] = face.map((i) => shape.vertices[i]);
  return normalize(cross(sub(b, a), sub(c, a)));
}

/** Wind every face counter-clockwise from outside, so normals point out (the solid is centred). */
function orient(vertices: Vec3[], faces: number[][]): number[][] {
  return faces.map((f) => {
    const n = faceNormal({ vertices }, f);
    const c = centroid(f.map((i) => vertices[i]));
    return dot(n, c) < 0 ? [...f].reverse() : f;
  });
}

/** Scale so the farthest vertex sits at `radius`. */
function sized(vertices: Vec3[], radius: number): Vec3[] {
  const r = Math.max(...vertices.map((v) => Math.hypot(...v)));
  return vertices.map((v) => scale(v, radius / r));
}

const ICOSA_VERTICES: Vec3[] = [
  [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
  [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
  [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
];
const ICOSA_FACES = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
];

/** The dodecahedron as the icosahedron's dual: a face per icosahedron vertex. */
function dodecahedron(): { vertices: Vec3[]; faces: number[][] } {
  const vertices = ICOSA_FACES.map((f) => normalize(centroid(f.map((i) => ICOSA_VERTICES[i]))));
  const faces = ICOSA_VERTICES.map((axisRaw, k) => {
    const axis = normalize(axisRaw);
    const around = ICOSA_FACES.map((f, i) => ({ f, i })).filter(({ f }) => f.includes(k)).map(({ i }) => i);
    // Order the five around the axis by angle.
    const ref = normalize(sub(vertices[around[0]], scale(axis, dot(vertices[around[0]], axis))));
    const side = cross(axis, ref);
    return around
      .map((i) => {
        const p = sub(vertices[i], scale(axis, dot(vertices[i], axis)));
        return { i, a: Math.atan2(dot(p, side), dot(p, ref)) };
      })
      .sort((x, y) => x.a - y.a)
      .map((x) => x.i);
  });
  return { vertices, faces };
}

/**
 * The pentagonal trapezohedron. Its kites are flat only when the ring sits at
 * `±h·(1 − cos 36°)/(1 + cos 36°)`, which is what this uses.
 */
function trapezohedron(): { vertices: Vec3[]; faces: number[][] } {
  const h = 1;
  const c = Math.cos(Math.PI / 5);
  const b = (h * (1 - c)) / (1 + c);
  const vertices: Vec3[] = [];
  for (let k = 0; k < 10; k++) {
    const a = (k * Math.PI) / 5;
    vertices.push([Math.cos(a), Math.sin(a), k % 2 === 0 ? b : -b]);
  }
  const top = vertices.push([0, 0, h]) - 1;
  const bottom = vertices.push([0, 0, -h]) - 1;
  const faces: number[][] = [];
  for (let k = 0; k < 5; k++) {
    const u = 2 * k;
    faces.push([top, u, u + 1, (u + 2) % 10]);
    faces.push([bottom, u + 1, (u + 2) % 10, (u + 3) % 10]);
  }
  return { vertices, faces };
}

const plain = (v: number) => String(v);

function build(sides: number, raw: { vertices: Vec3[]; faces: number[][] }, radius: number, values: number[], readBy: 'face' | 'vertex', print = plain): DieShape {
  const vertices = sized(raw.vertices, radius);
  return { sides, vertices, faces: orient(vertices, raw.faces), values, readBy, print };
}

const range = (n: number, from = 1) => Array.from({ length: n }, (_, i) => i + from);

const cache = new Map<DieKind, DieShape>();

/** The shape of a die, built once. */
export function shapeOf(kind: DieKind): DieShape {
  let s = cache.get(kind);
  if (s) return s;
  switch (kind) {
    case 4:
      s = build(4, { vertices: [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]], faces: [[1, 2, 3], [0, 3, 2], [0, 1, 3], [0, 2, 1]] }, 1.05, range(4), 'vertex');
      break;
    case 6:
      s = build(6, {
        vertices: [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]],
        faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]],
      }, 0.92, [1, 6, 2, 5, 3, 4], 'face');
      break;
    case 8:
      s = build(8, {
        vertices: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
        faces: [[0, 2, 4], [0, 4, 3], [0, 3, 5], [0, 5, 2], [1, 2, 5], [1, 5, 3], [1, 3, 4], [1, 4, 2]],
      }, 0.95, range(8), 'face');
      break;
    case 10:
      s = build(10, trapezohedron(), 0.92, range(10), 'face', (v) => String(v % 10));
      break;
    case 'tens':
      s = build(100, trapezohedron(), 0.92, range(10, 0).map((t) => t * 10), 'face', (v) => String(v).padStart(2, '0'));
      break;
    case 12:
      s = build(12, dodecahedron(), 0.95, range(12), 'face');
      break;
    case 20:
      s = build(20, { vertices: ICOSA_VERTICES, faces: ICOSA_FACES }, 1.0, range(20), 'face');
      break;
  }
  cache.set(kind, s!);
  return s!;
}

/** The dice a roll of `sides` is shown with; a d100 is a tens die and a d10. Null: no 3D die. */
export function kindsFor(sides: number, value: number): { kind: DieKind; value: number }[] | null {
  if (sides === 100) {
    const v = value % 100;
    return [
      { kind: 'tens', value: Math.floor(v / 10) * 10 },
      { kind: 10, value: v % 10 === 0 ? 10 : v % 10 },
    ];
  }
  if ([4, 6, 8, 10, 12, 20].includes(sides)) return [{ kind: sides as DieKind, value }];
  return null;
}

/** Rotate a vector by a unit quaternion (x, y, z, w). */
export function rotate(v: Vec3, q: readonly [number, number, number, number]): Vec3 {
  const [x, y, z, w] = q;
  const ix = w * v[0] + y * v[2] - z * v[1];
  const iy = w * v[1] + z * v[0] - x * v[2];
  const iz = w * v[2] + x * v[1] - y * v[0];
  const iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}

/** Which face (or, on a d4, vertex) points most nearly up (+y) after a rotation. */
export function upIndex(shape: DieShape, q: readonly [number, number, number, number]): number {
  const up: Vec3 = [0, 1, 0];
  let best = 0;
  let bestDot = -Infinity;
  const items = shape.readBy === 'vertex' ? shape.vertices.map((v) => normalize(v)) : shape.faces.map((f) => faceNormal(shape, f));
  items.forEach((n, i) => {
    const d = dot(rotate(n, q), up);
    if (d > bestDot) {
      bestDot = d;
      best = i;
    }
  });
  return best;
}

/**
 * The labels to draw so that `up` reads `value`: the stock labels with two swapped. A value the
 * die does not carry leaves the labels as they are.
 */
export function labelsFor(shape: DieShape, up: number, value: number): number[] {
  const labels = shape.values.slice();
  const at = labels.indexOf(value);
  if (at < 0 || at === up) return labels;
  [labels[at], labels[up]] = [labels[up], labels[at]];
  return labels;
}
