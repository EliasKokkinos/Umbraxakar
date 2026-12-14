import { describe, expect, it } from 'vitest';
import { DieKind, centroid, dot, faceNormal, kindsFor, labelsFor, shapeOf, upIndex } from './shapes';
import { simulate, trayFor } from './simulate';

const KINDS: DieKind[] = [4, 6, 8, 10, 12, 20, 'tens'];

/** A small seeded generator, so a failing throw can be replayed. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('the dice shapes', () => {
  it('have the faces a die of their kind has', () => {
    const faces = KINDS.map((k) => shapeOf(k).faces.length);
    expect(faces).toEqual([4, 6, 8, 10, 12, 20, 10]);
  });

  it('wind every face outwards, and every face is flat', () => {
    for (const k of KINDS) {
      const s = shapeOf(k);
      for (const f of s.faces) {
        const n = faceNormal(s, f);
        const c = centroid(f.map((i) => s.vertices[i]));
        expect(dot(n, c), `d${k}`).toBeGreaterThan(0);
        for (const i of f) expect(Math.abs(dot(n, [s.vertices[i][0] - c[0], s.vertices[i][1] - c[1], s.vertices[i][2] - c[2]])), `d${k} flat`).toBeLessThan(1e-9);
      }
    }
  });

  it('carry every value once', () => {
    expect([...shapeOf(20).values].sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(shapeOf(6).values).toEqual([1, 6, 2, 5, 3, 4]);
    expect(shapeOf('tens').values).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90]);
  });

  it('print a d10 as 0 to 9 and a tens die as 00 to 90', () => {
    expect(shapeOf(10).print(10)).toBe('0');
    expect(shapeOf('tens').print(0)).toBe('00');
    expect(shapeOf('tens').print(70)).toBe('70');
  });

  it('show a d100 as a tens die and a d10', () => {
    expect(kindsFor(100, 47)).toEqual([{ kind: 'tens', value: 40 }, { kind: 10, value: 7 }]);
    expect(kindsFor(100, 100)).toEqual([{ kind: 'tens', value: 0 }, { kind: 10, value: 10 }]);
    expect(kindsFor(100, 30)).toEqual([{ kind: 'tens', value: 30 }, { kind: 10, value: 10 }]);
    expect(kindsFor(3, 2)).toBeNull();
  });

  it('read the face that points up', () => {
    const identity = [0, 0, 0, 1] as const;
    const d6 = shapeOf(6);
    const up = upIndex(d6, identity);
    expect(faceNormal(d6, d6.faces[up])[1]).toBeCloseTo(1);
    const d4 = shapeOf(4);
    expect(d4.vertices[upIndex(d4, identity)][1]).toBeGreaterThan(0);
  });

  it('relabel by one swap so the top reads the value', () => {
    const s = shapeOf(20);
    const labels = labelsFor(s, 3, 17);
    expect(labels[3]).toBe(17);
    expect(labels.filter((l, i) => l !== s.values[i])).toHaveLength(2);
    expect(labelsFor(s, 3, 99)).toEqual(s.values);
  });
});

describe('a simulated throw', () => {
  it('comes to rest inside the tray', () => {
    const tray = trayFor(16 / 9, 6);
    const rec = simulate([20, 6, 8, 10, 12, 4], tray, seeded(7));
    expect(rec.frames).toBeGreaterThan(30);
    expect(rec.frames).toBeLessThanOrEqual(420);
    for (const t of rec.tracks) {
      const o = (rec.frames - 1) * 7;
      expect(Math.abs(t[o])).toBeLessThan(tray.width / 2 + 0.5);
      expect(Math.abs(t[o + 2])).toBeLessThan(tray.depth / 2 + 0.5);
      expect(t[o + 1]).toBeGreaterThan(-0.5);
      expect(t[o + 1]).toBeLessThan(3);
    }
  });

  it('lands every kind of die on the rolled value once relabelled', () => {
    for (const k of KINDS) {
      const s = shapeOf(k);
      for (let seed = 1; seed <= 6; seed++) {
        const rec = simulate([k], trayFor(16 / 9, 1), seeded(seed * 31));
        const o = (rec.frames - 1) * 7;
        const t = rec.tracks[0];
        const q = [t[o + 3], t[o + 4], t[o + 5], t[o + 6]] as const;
        const up = upIndex(s, q);
        expect(up).toBe(rec.ups[0]);
        const want = s.values[(seed * 7) % s.values.length];
        expect(labelsFor(s, up, want)[up], `d${k} seed ${seed}`).toBe(want);
      }
    }
  });
});
