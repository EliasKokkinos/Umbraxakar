import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { GridSpec, latticePeriod } from '../grid/grid';
import { gridExtent, hexPath, squarePatternTile, Vec } from '../grid/grid-geometry';
import { MIN_DRAG_PX, cellsAcross } from '../grid/calibrate';
import { MapKind } from '../data/map-source';

/**
 * The map and its grid, used by both screens.
 *
 * One component renders both `/control` and `/present` so a grid can never look different
 * on the TV from the way the DM set it. The screens differ only in what they pass in:
 * the control window turns `interactive` on and gets zoom, pan and calibration; the TV
 * passes nothing and gets a bare fitted map.
 *
 * The media and the SVG are stacked inside one element that is sized to the *fitted*
 * rectangle, so both are letterboxed identically and the grid cannot drift from the art.
 * Zoom and pan are a transform on that element, which means neither the grid geometry nor
 * the video decode is touched while zooming.
 */

export interface CalibrationResult {
  from: Vec;
  to: Vec;
}

/**
 * All the stage needs to draw a map: what kind of media it is and where to read it.
 *
 * Deliberately not a `MapMeta`. The renderer has no use for the filename, so it is not
 * given one, and there is no way for a name to reach the TV through this component.
 */
export interface StageMedia {
  kind: MapKind;
  url: string;
}

const ZOOM_MIN = 1;
const ZOOM_MAX = 8;
const ZOOM_STEP = 1.25;

@Component({
  selector: 'app-map-stage',
  templateUrl: './map-stage.html',
  styleUrl: './map-stage.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapStage {
  readonly media = input<StageMedia | null>(null);
  readonly spec = input.required<GridSpec>();
  /** Control window only: zoom, pan and the calibration drag. */
  readonly interactive = input(false);
  readonly calibrating = input(false);

  readonly calibrated = output<CalibrationResult>();
  /** Emitted once the media reports its real pixel size. */
  readonly sized = output<{ width: number; height: number }>();

  private readonly frame = viewChild.required<ElementRef<HTMLElement>>('frame');
  private readonly canvas = viewChild<ElementRef<SVGSVGElement>>('canvas');

  /** The media's own pixel dimensions. Zero until it has loaded. */
  readonly natural = signal<{ width: number; height: number }>({ width: 0, height: 0 });
  readonly box = signal<{ width: number; height: number }>({ width: 0, height: 0 });
  readonly zoom = signal(1);
  readonly pan = signal<Vec>({ x: 0, y: 0 });

  readonly dragFrom = signal<Vec | null>(null);
  readonly dragTo = signal<Vec | null>(null);
  /** The media reported an error — a codec the browser will not take, or a bad file. */
  readonly failed = signal(false);

  private observer?: ResizeObserver;

  constructor() {
    // A new map is a new scale: drop any zoom and pan from the previous one.
    effect(() => {
      this.media();
      this.natural.set({ width: 0, height: 0 });
      this.failed.set(false);
      this.resetView();
    });
  }

  ngAfterViewInit(): void {
    const host = this.frame().nativeElement.parentElement;
    if (!host || typeof ResizeObserver === 'undefined') return;
    this.observer = new ResizeObserver(() => {
      this.box.set({ width: host.clientWidth, height: host.clientHeight });
    });
    this.observer.observe(host);
    this.box.set({ width: host.clientWidth, height: host.clientHeight });
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  /** The letterboxed rectangle the map occupies before zoom. */
  readonly fitted = computed(() => {
    const n = this.natural();
    const b = this.box();
    if (n.width <= 0 || n.height <= 0 || b.width <= 0 || b.height <= 0) {
      return { width: 0, height: 0 };
    }
    const scale = Math.min(b.width / n.width, b.height / n.height);
    return { width: n.width * scale, height: n.height * scale };
  });

  /** Screen pixels per source pixel, including zoom. */
  readonly scale = computed(() => {
    const n = this.natural();
    const f = this.fitted();
    if (n.width <= 0 || f.width <= 0) return 0;
    return (f.width / n.width) * this.zoom();
  });

  readonly viewBox = computed(() => {
    const n = this.natural();
    return `0 0 ${n.width} ${n.height}`;
  });

  readonly ready = computed(() => this.natural().width > 0);

  /**
   * A map is open but has not reported its size yet.
   *
   * Worth surfacing rather than leaving black. A UHD animated map is a couple of hundred
   * megabytes and can sit at `readyState 0` for seconds before it yields its dimensions,
   * and an unexplained black screen at the table is indistinguishable from a broken file.
   */
  readonly loading = computed(() => this.media() !== null && !this.ready() && !this.failed());

  onError(): void {
    this.failed.set(true);
  }

  /**
   * Stroke width in source units that renders as `spec.weight` screen pixels.
   *
   * Without this the lines would thicken as the DM zoomed in and thin to nothing on a
   * downscaled 4K map.
   */
  readonly strokeWidth = computed(() => {
    const s = this.scale();
    return s > 0 ? this.spec().weight / s : this.spec().weight;
  });

  readonly squareTile = computed(() => squarePatternTile(this.spec().size));

  readonly majorTile = computed(() => {
    const spec = this.spec();
    return spec.majorEvery > 0 ? squarePatternTile(spec.size * spec.majorEvery) : null;
  });

  /** `rotate(a) translate(ox, oy)` places a lattice point at `Rot(a) * (L + offset)`. */
  readonly latticeTransform = computed(() => {
    const spec = this.spec();
    return `rotate(${spec.angle}) translate(${spec.offsetX} ${spec.offsetY})`;
  });

  readonly hexD = computed(() => {
    const spec = this.spec();
    if (spec.shape === 'square') return '';
    const n = this.natural();
    return hexPath(spec, n.width, n.height);
  });

  readonly extent = computed(() => {
    const n = this.natural();
    return gridExtent(this.spec(), n.width, n.height);
  });

  /** A live cell count while the DM is dragging, so they confirm a number they can see. */
  readonly dragCells = computed(() => {
    const from = this.dragFrom();
    const to = this.dragTo();
    if (!from || !to) return 0;
    return cellsAcross(from, to, this.spec().size);
  });

  readonly dragLength = computed(() => {
    const from = this.dragFrom();
    const to = this.dragTo();
    if (!from || !to) return 0;
    return Math.hypot(to.x - from.x, to.y - from.y);
  });

  onImageLoad(event: Event): void {
    const el = event.target as HTMLImageElement;
    this.setNatural(el.naturalWidth, el.naturalHeight);
  }

  onVideoMeta(event: Event): void {
    const el = event.target as HTMLVideoElement;
    this.setNatural(el.videoWidth, el.videoHeight);
  }

  private setNatural(width: number, height: number): void {
    if (width > 0 && height > 0) {
      this.natural.set({ width, height });
      this.sized.emit({ width, height });
    }
  }

  resetView(): void {
    this.zoom.set(1);
    this.pan.set({ x: 0, y: 0 });
  }

  zoomBy(factor: number): void {
    const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, this.zoom() * factor));
    this.zoom.set(next);
    if (next === ZOOM_MIN) this.pan.set({ x: 0, y: 0 });
  }

  zoomIn(): void {
    this.zoomBy(ZOOM_STEP);
  }

  zoomOut(): void {
    this.zoomBy(1 / ZOOM_STEP);
  }

  onWheel(event: WheelEvent): void {
    if (!this.interactive()) return;
    event.preventDefault();
    this.zoomBy(event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP);
  }

  /**
   * Pointer position in SOURCE pixels.
   *
   * Taken from the SVG's own screen matrix rather than computed from zoom and pan, so it
   * stays correct however the element is transformed, scrolled or letterboxed.
   */
  private toSource(event: PointerEvent): Vec | null {
    const svg = this.canvas()?.nativeElement;
    if (!svg) return null;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const mapped = point.matrixTransform(ctm.inverse());
    return { x: mapped.x, y: mapped.y };
  }

  onPointerDown(event: PointerEvent): void {
    if (!this.interactive()) return;
    if (this.calibrating()) {
      const p = this.toSource(event);
      if (!p) return;
      event.preventDefault();
      (event.target as Element).setPointerCapture?.(event.pointerId);
      this.dragFrom.set(p);
      this.dragTo.set(p);
      return;
    }
    if (this.zoom() > 1) {
      this.panStart = { pointer: { x: event.clientX, y: event.clientY }, pan: this.pan() };
      (event.target as Element).setPointerCapture?.(event.pointerId);
    }
  }

  private panStart: { pointer: Vec; pan: Vec } | null = null;

  onPointerMove(event: PointerEvent): void {
    if (!this.interactive()) return;
    if (this.dragFrom()) {
      const p = this.toSource(event);
      if (p) this.dragTo.set(p);
      return;
    }
    if (this.panStart) {
      this.pan.set({
        x: this.panStart.pan.x + (event.clientX - this.panStart.pointer.x),
        y: this.panStart.pan.y + (event.clientY - this.panStart.pointer.y),
      });
    }
  }

  onPointerUp(): void {
    const from = this.dragFrom();
    const to = this.dragTo();
    this.panStart = null;
    this.dragFrom.set(null);
    this.dragTo.set(null);
    if (from && to && Math.hypot(to.x - from.x, to.y - from.y) >= MIN_DRAG_PX) {
      this.calibrated.emit({ from, to });
    }
  }

  /** For the control screen's readout: how far one lattice period runs. */
  readonly period = computed(() => latticePeriod(this.spec().shape, this.spec().size));
}
