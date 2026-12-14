/**
 * A throw of dice, simulated to rest before anything is drawn.
 *
 * cannon-es steps the world at a fixed 60 Hz until every die has settled, recording each die's
 * position and rotation per step. The renderer then plays the recording back. Simulating first
 * is what lets a die land on the number the dice engine already rolled (see `shapes.ts`), and
 * it needs no DOM, so the specs run it in Node.
 *
 * The throw itself (where the dice come from, how hard, how they spin) is presentation, so it
 * uses whatever random source it is given; the result never depends on it.
 */

import * as CANNON from 'cannon-es';
import { DieKind, shapeOf, upIndex } from './shapes';

export interface Tray {
  /** Across the screen, in world units (a die is about 2 across). */
  width: number;
  /** Into the screen. */
  depth: number;
}

export interface Recording {
  frames: number;
  /** Per die: `frames` × [px, py, pz, qx, qy, qz, qw]. */
  tracks: Float32Array[];
  /** Per die: the face (or d4 vertex) that ended up. */
  ups: number[];
}

export const STEP = 1 / 60;
const MAX_FRAMES = 60 * 5;
/**
 * A crowded tray keeps a die or two rocking long after the rest have stopped, and the table is
 * waiting. From these frames on, the felt grabs harder: most dice are at rest by then, and the
 * last ones settle instead of spinning on an edge.
 */
const DAMPING_RAMP: ReadonlyArray<[frame: number, damping: number]> = [
  [100, 0.35],
  [150, 0.7],
  [200, 0.95],
];
const SETTLE_FRAMES = 12;

/** The tray for a screen of this shape, grown for a big handful so the dice have room. */
export function trayFor(aspect: number, count: number): Tray {
  const depth = Math.max(10, Math.sqrt(count) * 3.1);
  return { width: depth * Math.max(0.6, Math.min(3, aspect)), depth };
}

const polyhedra = new Map<DieKind, CANNON.ConvexPolyhedron>();

function collider(kind: DieKind): CANNON.ConvexPolyhedron {
  let p = polyhedra.get(kind);
  if (!p) {
    const s = shapeOf(kind);
    p = new CANNON.ConvexPolyhedron({ vertices: s.vertices.map((v) => new CANNON.Vec3(v[0], v[1], v[2])), faces: s.faces.map((f) => [...f]) });
    polyhedra.set(kind, p);
  }
  return p;
}

export function simulate(kinds: readonly DieKind[], tray: Tray, random: () => number = Math.random): Recording {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -60, 0), allowSleep: true });
  world.broadphase = new CANNON.SAPBroadphase(world);
  (world.solver as CANNON.GSSolver).iterations = 12;

  const diceMat = new CANNON.Material('die');
  const floorMat = new CANNON.Material('floor');
  const wallMat = new CANNON.Material('wall');
  world.addContactMaterial(new CANNON.ContactMaterial(diceMat, floorMat, { friction: 0.28, restitution: 0.32 }));
  world.addContactMaterial(new CANNON.ContactMaterial(diceMat, wallMat, { friction: 0.02, restitution: 0.55 }));
  world.addContactMaterial(new CANNON.ContactMaterial(diceMat, diceMat, { friction: 0.12, restitution: 0.4 }));

  const floor = new CANNON.Body({ mass: 0, material: floorMat, shape: new CANNON.Plane() });
  floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(floor);
  const hw = tray.width / 2;
  const hd = tray.depth / 2;
  const walls: Array<[number, number, number, number]> = [
    // x, z, rotation about y so the plane faces the centre
    [-hw, 0, Math.PI / 2, 0],
    [hw, 0, -Math.PI / 2, 0],
    [0, -hd, 0, 0],
    [0, hd, Math.PI, 0],
  ];
  for (const [x, z, ry] of walls) {
    const wall = new CANNON.Body({ mass: 0, material: wallMat, shape: new CANNON.Plane() });
    wall.position.set(x, 0, z);
    wall.quaternion.setFromEuler(0, ry, 0);
    world.addBody(wall);
  }

  // Thrown in from one edge, towards the middle, as a hand throws.
  const from = Math.floor(random() * 3); // 0 left, 1 right, 2 near
  const bodies = kinds.map((kind, i) => {
    const body = new CANNON.Body({ mass: 1, material: diceMat, shape: collider(kind), linearDamping: 0.08, angularDamping: 0.08, sleepSpeedLimit: 0.12, sleepTimeLimit: 0.25 });
    const lane = (i % 4) - 1.5;
    const row = Math.floor(i / 4);
    const spread = Math.min(hd, hw) * 0.55;
    if (from === 2) body.position.set(lane * 2.1 + (random() - 0.5), 3 + row * 1.6 + random() * 1.5, hd - 2 - row * 0.4);
    else body.position.set((from === 0 ? -1 : 1) * (hw - 2 - row * 0.4), 3 + row * 1.6 + random() * 1.5, lane * 2.1 * (spread / 6) + (random() - 0.5));
    const target = new CANNON.Vec3((random() - 0.5) * hw * 0.6, 0, (random() - 0.5) * hd * 0.5);
    const dir = target.vsub(body.position);
    dir.y = 0;
    dir.normalize();
    const speed = 16 + random() * 10;
    body.velocity.set(dir.x * speed, -2 - random() * 4, dir.z * speed);
    body.angularVelocity.set((random() - 0.5) * 40, (random() - 0.5) * 40, (random() - 0.5) * 40);
    body.quaternion.setFromEuler(random() * Math.PI * 2, random() * Math.PI * 2, random() * Math.PI * 2);
    world.addBody(body);
    return body;
  });

  const tracks = bodies.map(() => new Float32Array(MAX_FRAMES * 7));
  let frames = 0;
  let still = 0;
  while (frames < MAX_FRAMES) {
    for (const [at, damping] of DAMPING_RAMP) {
      if (frames === at) for (const b of bodies) (b.linearDamping = damping), (b.angularDamping = damping);
    }
    world.step(STEP);
    bodies.forEach((b, i) => {
      const t = tracks[i];
      const o = frames * 7;
      t[o] = b.position.x;
      t[o + 1] = b.position.y;
      t[o + 2] = b.position.z;
      t[o + 3] = b.quaternion.x;
      t[o + 4] = b.quaternion.y;
      t[o + 5] = b.quaternion.z;
      t[o + 6] = b.quaternion.w;
    });
    frames++;
    const settled = bodies.every((b) => b.sleepState === CANNON.Body.SLEEPING || (b.velocity.length() < 0.08 && b.angularVelocity.length() < 0.08));
    still = settled ? still + 1 : 0;
    if (frames > 30 && still >= SETTLE_FRAMES) break;
  }

  const ups = bodies.map((b, i) => upIndex(shapeOf(kinds[i]), [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w]));
  return { frames, tracks: tracks.map((t) => t.slice(0, frames * 7)), ups };
}
