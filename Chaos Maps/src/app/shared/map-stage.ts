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
import {
  ResolvedFrame,
  Turn,
  ViewFrame,
  WHOLE_MAP,
  customFrame,
  fitScale,
  framePlacement,
  panFrame,
  resolveFrame,
  zoomFrame,
} from '../grid/view';
import { MapKind } from '../data/map-source';

/**
 * The map and its grid, used by every screen.
 *
 * One component renders the TV, the prepared monitor and the program monitor, so a grid can
 * never look different on the TV from the way the DM set it. They differ only in what they
 * pass in: the prepared monitor turns `interactive` on and gets framing and calibration; the
 * TV passes nothing and shows what it is sent.
 *
 * The media and the SVG are stacked inside one element sized to the map at whole-map scale.
 * A turn, a zoom and a pan are all a transform on that one element, which is why the art and
 * the grid cannot drift apart and why neither the grid geometry nor the video decode is
 * touched while framing. The framing itself is not held here: it arrives as `frame` and
 * leaves as `frameChange`, so the frame the DM sets is the frame the TV is sent.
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
  /** A quarter turn of the art and the grid together. Never changes the grid's numbers. */
  readonly turn = input<Turn>(0);
  readonly frame = input<ViewFrame>(WHOLE_MAP);
  /** The prepared monitor only: framing by wheel and drag, and the calibration drag. */
  readonly interactive = input(false);
  readonly calibrating = input(false);
  /** A small monitor: show an animated map's first frame instead of decoding it again. */
  readonly paused = input(false);

  readonly calibrated = output<CalibrationResult>();
  /** Emitted once the media reports its real pixel size. */
  readonly sized = output<{ width: number; height: number }>();
  /** The DM framed the view: zoomed or dragged. */
  readonly frameChange = output<ViewFrame>();

  private readonly frameEl = viewChild.required<ElementRef<HTMLElement>>('frameEl');
  private readonly canvas = viewChild<ElementRef<SVGSVGElement>>('canvas');

  /**
   * The size each media URL reported, kept against the URL it came from.
   *
   * Not reset by an effect when the media changes: a blob that is already decoded can fire
   * `load` before such an effect runs, and the reset would then wipe the real size.
   */
  private readonly reported = signal<{ url: string; width: number; height: number } | null>(null);
  private readonly failedUrl = signal<string | null>(null);

  /** The media's own pixel dimensions. Zero until it has loaded. */
  readonly natural = computed(() => {
    const r = this.reported();
    return r && r.url === this.media()?.url
      ? { width: r.width, height: r.height }
      : { width: 0, height: 0 };
  });
  readonly box = signal<{ width: number; height: number }>({ width: 0, height: 0 });

  readonly dragFrom = signal<Vec | null>(null);
  readonly dragTo = signal<Vec | null>(null);
  /** The media reported an error — a codec the browser will not take, or a bad file. */
  readonly failed = computed(() => {
    const url = this.media()?.url;
    return !!url && this.failedUrl() === url;
  });

  private observer?: ResizeObserver;
  private panStart: { pointer: Vec; frame: ResolvedFrame } | null = null;
  /**
   * The frame last emitted and not yet handed back as `frame`. Wheel events arrive faster than
   * the parent re-renders, and each step must build on the one before it, not on a stale input.
   */
  private latest: ResolvedFrame | null = null;

  constructor() {
    // The parent has handed a frame back: it is the truth again.
    effect(() => {
      this.frame();
      this.latest = null;
    });
  }

  ngAfterViewInit(): void {
    const host = this.frameEl().nativeElement.parentElement;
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

  /** Screen pixels per source pixel with the whole map in view. */
  readonly fit = computed(() => fitScale(this.natural(), this.box(), this.turn()));

  /** The map element's size: the map at whole-map scale, before it is turned. */
  readonly element = computed(() => {
    const n = this.natural();
    const f = this.fit();
    return { width: n.width * f, height: n.height * f };
  });

  readonly resolved = computed(() =>
    resolveFrame(this.frame(), this.natural(), this.box(), this.turn()),
  );

  readonly transform = computed(() => {
    const { pan, zoom } = framePlacement(this.resolved(), this.natural(), this.fit(), this.turn());
    return `translate(-50%,-50%) translate(${pan.x}px,${pan.y}px) rotate(${this.turn()}deg) scale(${zoom})`;
  });

  /** Screen pixels per source pixel, including zoom. */
  readonly scale = computed(() => this.fit() * this.resolved().zoom);

  readonly zoomed = computed(() => this.resolved().zoom > 1.0001);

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

  onError(event: Event): void {
    this.failedUrl.set((event.target as HTMLImageElement | HTMLVideoElement).src);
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

  /**
   * Pattern ids must be unique in the document: the control screen draws two stages at once,
   * and a second `#cm-grid` would silently take the first one's tile.
   */
  private static nextId = 0;
  readonly uid = `cm${++MapStage.nextId}`;

  /** A live cell count while the DM is dragging, so they confirm a number they can see. */
  readonly dragCells = computed(() => {
    const from = this.dragFrom();
    const to = this.dragTo();
    if (!from || !to) return 0;
    return cellsAcross(from, to, this.spec().size);
  });

  onImageLoad(event: Event): void {
    const el = event.target as HTMLImageElement;
    this.setNatural(el.src, el.naturalWidth, el.naturalHeight);
  }

  onVideoMeta(event: Event): void {
    const el = event.target as HTMLVideoElement;
    this.setNatural(el.src, el.videoWidth, el.videoHeight);
  }

  private setNatural(url: string, width: number, height: number): void {
    if (width > 0 && height > 0) {
      this.reported.set({ url, width, height });
      this.sized.emit({ width, height });
    }
  }

  zoomBy(factor: number): void {
    const next = zoomFrame(this.latest ?? this.resolved(), factor, this.natural());
    this.latest = next;
    this.frameChange.emit(next.zoom <= 1.0001 ? WHOLE_MAP : customFrame(next));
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
   * Taken from the SVG's own screen matrix rather than computed from zoom, pan and turn, so
   * it stays correct however the element is transformed, turned, scrolled or letterboxed.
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
    if (this.zoomed()) {
      this.panStart = { pointer: { x: event.clientX, y: event.clientY }, frame: this.resolved() };
      (event.target as Element).setPointerCapture?.(event.pointerId);
    }
  }

  onPointerMove(event: PointerEvent): void {
    if (!this.interactive()) return;
    if (this.dragFrom()) {
      const p = this.toSource(event);
      if (p) this.dragTo.set(p);
      return;
    }
    const start = this.panStart;
    if (start) {
      const delta = { x: event.clientX - start.pointer.x, y: event.clientY - start.pointer.y };
      this.frameChange.emit(
        customFrame(panFrame(start.frame, delta, this.fit(), this.turn(), this.natural())),
      );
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
