/**
 * The dice tray: throws, draws and plays back 3D dice in a transparent canvas laid over
 * whatever is beneath it (the map on the TV, the night plate on the laptop).
 *
 * Loaded on first use only (`import()` from `DiceStage`), so three.js and cannon-es never
 * weigh on the first paint of either screen.
 *
 * Each roll: the dice are simulated to rest (`simulate`), each die is given labels so the face
 * that came up shows the number the dice engine rolled (`labelsFor`), and the recording is
 * played back, smoothed between steps. Rendering runs only while something moves.
 */

import * as THREE from 'three';
import { DieKind, DieShape, Vec3, centroid, faceNormal, kindsFor, labelsFor, normalize, shapeOf } from './shapes';
import { Recording, STEP, simulate, trayFor } from './simulate';

export type DieTone = 'bone' | 'ink';

/** One die of a roll as the tray is asked to show it. */
export interface TrayDie {
  sides: number;
  value: number;
  /** False for a die dropped by advantage or keep-highest: it dims once it lands. */
  kept: boolean;
  tone: DieTone;
  mark: 'crit' | 'fumble' | null;
}

export interface TrayOptions {
  /** Shadows cost a little; the laptop and the TV both have them by default. */
  shadows?: boolean;
  /** Cap on dice thrown in 3D; the rest are still in the numbers. */
  maxDice?: number;
}

const TONES: Record<DieTone, { body: string; ink: string; edge: number }> = {
  bone: { body: '#ebe5d6', ink: '#17140f', edge: 0x8a8273 },
  // Damage dice: oxblood, which still reads against the black stage.
  ink: { body: '#7a2a33', ink: '#f6efe2', edge: 0xa4505a },
};
const GLOW = { crit: new THREE.Color('#f5c451'), fumble: new THREE.Color('#ef4d4d') };
const ATLAS = 1024;
const FONT = '700 {px}px "Inter Variable", "Inter", system-ui, sans-serif';

interface LiveDie {
  mesh: THREE.Mesh;
  edges: THREE.LineSegments;
  track: Float32Array;
  material: THREE.MeshStandardMaterial;
  spec: TrayDie;
}

/** How big a number may be, as a share of its cell, for the face it sits on. */
const TEXT_SCALE: Record<string, number> = { '4': 0.2, '6': 0.46, '8': 0.36, '10': 0.32, '12': 0.42, '20': 0.29, tens: 0.27 };

export class DiceTray {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.1, 200);
  private readonly light: THREE.DirectionalLight;
  private readonly floor: THREE.Mesh;
  private readonly resize: ResizeObserver;
  private readonly atlases = new Map<string, THREE.CanvasTexture>();
  private live: LiveDie[] = [];
  private frames = 0;
  private started = 0;
  private speed = 1;
  private raf = 0;
  private finish: (() => void) | null = null;
  private fade = 0;
  private readonly maxDice: number;

  constructor(private readonly host: HTMLElement, options: TrayOptions = {}) {
    this.maxDice = options.maxDice ?? 30;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = options.shadows !== false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const canvas = this.renderer.domElement;
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3a44, 1.25));
    this.light = new THREE.DirectionalLight(0xffffff, 2.4);
    this.light.position.set(-6, 22, 10);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(2048, 2048);
    this.light.shadow.radius = 4;
    this.light.shadow.bias = -0.0005;
    this.scene.add(this.light);

    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.42 }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);

    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit(1);
  }

  /**
   * Throw the dice and resolve when they have landed. A new throw replaces the last.
   * `instant` shows them where they land, without the tumble.
   */
  async roll(dice: readonly TrayDie[], speed = 1, instant = false): Promise<void> {
    await fontsReady();
    this.clear();
    const expanded = dice.flatMap((d) => (kindsFor(d.sides, d.value) ?? []).map((k) => ({ ...k, spec: d }))).slice(0, this.maxDice);
    if (!expanded.length) return;
    const tray = this.fit(expanded.length);
    const recording: Recording = simulate(expanded.map((e) => e.kind), tray);
    this.live = expanded.map((e, i) => this.makeDie(e.kind, e.value, recording.ups[i], recording.tracks[i], e.spec));
    this.frames = recording.frames;
    this.speed = Math.max(0.25, Math.min(4, speed));
    this.started = performance.now() - (instant ? (this.frames / 60 / this.speed) * 1000 : 0);
    this.fade = 0;
    return new Promise<void>((resolve) => {
      this.finish = resolve;
      this.loop();
    });
  }

  /** Jump to the end of the throw. */
  skip(): void {
    if (!this.finish) return;
    this.started = performance.now() - (this.frames / 60 / this.speed) * 1000;
  }

  /** Take the dice away. */
  clear(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    for (const d of this.live) {
      this.scene.remove(d.mesh, d.edges);
      d.mesh.geometry.dispose();
      d.edges.geometry.dispose();
      (d.edges.material as THREE.Material).dispose();
      d.material.dispose();
      if (d.spec.sides === 4) d.material.map?.dispose();
    }
    this.live = [];
    this.renderer.render(this.scene, this.camera);
    const done = this.finish;
    this.finish = null;
    done?.();
  }

  dispose(): void {
    this.clear();
    this.resize.disconnect();
    for (const t of this.atlases.values()) t.dispose();
    this.atlases.clear();
    this.floor.geometry.dispose();
    (this.floor.material as THREE.Material).dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // ---- the frame ----

  private fit(count = Math.max(1, this.live.length)) {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    const tray = trayFor(w / h, count);
    this.camera.aspect = w / h;
    // Look down from high and a little in front, so the dice read as solids.
    const half = (this.camera.fov * Math.PI) / 360;
    const needH = tray.depth / 2 / Math.tan(half);
    const needW = tray.width / 2 / (Math.tan(half) * this.camera.aspect);
    const dist = Math.max(needH, needW) * 1.04;
    this.camera.position.set(0, dist * 0.94, dist * 0.34);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    this.floor.scale.set(tray.width * 1.6, tray.depth * 1.6, 1);
    const cam = this.light.shadow.camera as THREE.OrthographicCamera;
    const r = Math.max(tray.width, tray.depth) * 0.7;
    cam.left = -r;
    cam.right = r;
    cam.top = r;
    cam.bottom = -r;
    cam.near = 1;
    cam.far = 60;
    cam.updateProjectionMatrix();
    if (!this.raf) this.renderer.render(this.scene, this.camera);
    return tray;
  }

  private loop = () => {
    const elapsed = ((performance.now() - this.started) / 1000) * this.speed;
    const f = Math.min(this.frames - 1, elapsed / STEP);
    const i = Math.floor(f);
    const t = f - i;
    const q = new THREE.Quaternion();
    const q2 = new THREE.Quaternion();
    for (const d of this.live) {
      const a = i * 7;
      const b = Math.min(this.frames - 1, i + 1) * 7;
      const tr = d.track;
      d.mesh.position.set(lerp(tr[a], tr[b], t), lerp(tr[a + 1], tr[b + 1], t), lerp(tr[a + 2], tr[b + 2], t));
      q.set(tr[a + 3], tr[a + 4], tr[a + 5], tr[a + 6]);
      q2.set(tr[b + 3], tr[b + 4], tr[b + 5], tr[b + 6]);
      d.mesh.quaternion.copy(q.slerp(q2, t));
      d.edges.position.copy(d.mesh.position);
      d.edges.quaternion.copy(d.mesh.quaternion);
    }
    const landed = f >= this.frames - 1;
    if (landed) this.fade = Math.min(1, this.fade + 0.08);
    for (const d of this.live) {
      if (!d.spec.kept) {
        d.material.opacity = 1 - 0.62 * this.fade;
        (d.edges.material as THREE.LineBasicMaterial).opacity = 0.5 * (1 - 0.62 * this.fade);
      }
      if (d.spec.mark && landed) {
        d.material.emissive.copy(GLOW[d.spec.mark]);
        d.material.emissiveIntensity = 0.55 * this.fade;
      }
    }
    this.renderer.render(this.scene, this.camera);
    if (landed && this.fade >= 1) {
      this.raf = 0;
      const done = this.finish;
      this.finish = null;
      done?.();
      return;
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  // ---- a die ----

  private makeDie(kind: DieKind, value: number, up: number, track: Float32Array, spec: TrayDie): LiveDie {
    const shape = shapeOf(kind);
    const labels = labelsFor(shape, up, value);
    const geometry = kind === 4 ? d4Geometry(shape) : faceGeometry(shape, labels);
    const texture = kind === 4 ? d4Texture(shape, labels, spec.tone) : this.atlas(kind, spec.tone);
    const material = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: spec.tone === 'bone' ? 0.42 : 0.35,
      metalness: 0.04,
      flatShading: true,
      transparent: !spec.kept,
      emissive: new THREE.Color(0x000000),
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry, 1),
      new THREE.LineBasicMaterial({ color: TONES[spec.tone].edge, transparent: true, opacity: 0.5 }),
    );
    this.scene.add(mesh, edges);
    // Off-screen until the first frame is drawn.
    mesh.position.set(0, -50, 0);
    edges.position.set(0, -50, 0);
    return { mesh, edges, track, material, spec };
  }

  /** One texture per kind of die and tone: a cell per value, numbers centred. */
  private atlas(kind: DieKind, tone: DieTone): THREE.CanvasTexture {
    const key = `${kind}:${tone}`;
    let tex = this.atlases.get(key);
    if (tex) return tex;
    const shape = shapeOf(kind);
    const { canvas, ctx } = canvas2d(ATLAS);
    const grid = gridOf(shape.values.length);
    const cell = ATLAS / grid;
    ctx.fillStyle = TONES[tone].body;
    ctx.fillRect(0, 0, ATLAS, ATLAS);
    ctx.fillStyle = TONES[tone].ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = Math.round(cell * TEXT_SCALE[String(kind)]);
    shape.values.forEach((v, j) => {
      const cx = (j % grid) * cell + cell / 2;
      const cy = Math.floor(j / grid) * cell + cell / 2;
      const text = shape.print(v);
      ctx.font = FONT.replace('{px}', String(text.length > 1 ? Math.round(size * 0.86) : size));
      ctx.fillText(text, cx, cy + size * 0.04);
      if (ambiguous(kind, text)) ctx.fillRect(cx - size * 0.22, cy + size * 0.42, size * 0.44, Math.max(2, size * 0.07));
    });
    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.atlases.set(key, tex);
    return tex;
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** A 6 and a 9 look alike upside down: they get a bar beneath, as real dice do. */
function ambiguous(kind: DieKind, text: string): boolean {
  return kind !== 6 && (text === '6' || text === '9');
}

function gridOf(n: number): number {
  return Math.ceil(Math.sqrt(n));
}

function canvas2d(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return { canvas, ctx: canvas.getContext('2d')! };
}

let fontPromise: Promise<unknown> | null = null;
function fontsReady(): Promise<unknown> {
  fontPromise ??= document.fonts?.load(FONT.replace('{px}', '64')).catch(() => null) ?? Promise.resolve();
  return fontPromise;
}

/** A face's vertices in its own plane, centred and scaled so the farthest sits at 1. */
function flatten(shape: DieShape, face: number[]): { pts: [number, number][]; } {
  const n = faceNormal(shape, face);
  const c = centroid(face.map((i) => shape.vertices[i]));
  const first = shape.vertices[face[0]];
  const e1 = normalize([first[0] - c[0], first[1] - c[1], first[2] - c[2]]);
  const e2: Vec3 = [n[1] * e1[2] - n[2] * e1[1], n[2] * e1[0] - n[0] * e1[2], n[0] * e1[1] - n[1] * e1[0]];
  const pts = face.map((i) => {
    const v = shape.vertices[i];
    const d: Vec3 = [v[0] - c[0], v[1] - c[1], v[2] - c[2]];
    return [d[0] * e1[0] + d[1] * e1[1] + d[2] * e1[2], d[0] * e2[0] + d[1] * e2[1] + d[2] * e2[2]] as [number, number];
  });
  // Turn the face so its first edge is level: numbers then sit square on most faces.
  const r = Math.max(...pts.map(([x, y]) => Math.hypot(x, y)));
  const [ax, ay] = pts[0];
  const [bx, by] = pts[1];
  const angle = -Math.atan2(by - ay, bx - ax);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { pts: pts.map(([x, y]) => [(x * cos - y * sin) / r, (x * sin + y * cos) / r]) };
}

/** A die's mesh: a fan of triangles per face, each face mapped onto its label's cell. */
function faceGeometry(shape: DieShape, labels: number[]): THREE.BufferGeometry {
  const grid = gridOf(shape.values.length);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  shape.faces.forEach((face, f) => {
    const cellIndex = shape.values.indexOf(labels[f]);
    const cx = (cellIndex % grid) + 0.5;
    const cy = Math.floor(cellIndex / grid) + 0.5;
    const { pts } = flatten(shape, face);
    // The face's centroid is the cell's centre; the face fills most of the cell.
    const uv = pts.map(([x, y]) => [(cx + x * 0.46) / grid, 1 - (cy - y * 0.46) / grid]);
    const n = faceNormal(shape, face);
    for (let k = 1; k < face.length - 1; k++) {
      for (const idx of [0, k, k + 1]) {
        const v = shape.vertices[face[idx]];
        positions.push(v[0], v[1], v[2]);
        normals.push(n[0], n[1], n[2]);
        uvs.push(uv[idx][0], uv[idx][1]);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

/** A d4: each face in its own quarter of the die's own texture. */
function d4Geometry(shape: DieShape): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  shape.faces.forEach((face, f) => {
    const cx = (f % 2) + 0.5;
    const cy = Math.floor(f / 2) + 0.5;
    const { pts } = flatten(shape, face);
    const n = faceNormal(shape, face);
    face.forEach((vi, k) => {
      const v = shape.vertices[vi];
      positions.push(v[0], v[1], v[2]);
      normals.push(n[0], n[1], n[2]);
      uvs.push((cx + pts[k][0] * 0.46) / 2, 1 - (cy - pts[k][1] * 0.46) / 2);
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

/**
 * A d4's own texture: on every face, each corner's number near that corner and standing up
 * towards it, so the number at the top vertex reads upright from all three sides.
 */
function d4Texture(shape: DieShape, labels: number[], tone: DieTone): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = canvas2d(size);
  const half = size / 2;
  ctx.fillStyle = TONES[tone].body;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = TONES[tone].ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = FONT.replace('{px}', String(Math.round(half * TEXT_SCALE['4'])));
  shape.faces.forEach((face, f) => {
    const cx = (f % 2) * half + half / 2;
    const cy = Math.floor(f / 2) * half + half / 2;
    const { pts } = flatten(shape, face);
    face.forEach((vi, k) => {
      const [x, y] = pts[k];
      const px = cx + x * 0.46 * half * 0.56;
      const py = cy - y * 0.46 * half * 0.56;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(Math.atan2(-y, x) + Math.PI / 2);
      ctx.fillText(String(labels[vi]), 0, 0);
      ctx.restore();
    });
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
