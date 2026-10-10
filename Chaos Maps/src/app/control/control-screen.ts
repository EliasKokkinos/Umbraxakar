import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { DEFAULT_GRID, GRID_LIMITS, GridShape, GridSpec, normaliseSpec } from '../grid/grid';
import { solveCalibration } from '../grid/calibrate';
import { gridExtent } from '../grid/grid-geometry';
import { describeHints, readFilenameHints } from '../grid/filename-hints';
import {
  LibraryEntry,
  LibraryService,
  droppedDirectory,
  folderPickerAvailable,
  libraryApiAvailable,
} from '../data/library';
import { PresetStore } from '../data/presets';
import {
  MapMeta,
  MapSource,
  closeSource,
  formatBytes,
  metaFor,
  openSource,
} from '../data/map-source';
import { ControlSync, presentMap } from '../data/sync';
import { CalibrationResult, MapStage, StageMedia } from '../shared/map-stage';

/**
 * The DM's laptop.
 *
 * The only writer in the app. It owns the map, the grid and the presets, and publishes to
 * the TV; the TV asks for nothing. Density beats elegance here — the DM is working against
 * the clock while six people wait, so every control is on screen at once rather than
 * behind a tab.
 */
@Component({
  selector: 'app-control-screen',
  imports: [MapStage],
  templateUrl: './control-screen.html',
  styleUrl: './control-screen.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ControlScreen implements OnDestroy {
  readonly library = inject(LibraryService);
  private readonly presets = inject(PresetStore);

  readonly source = signal<MapSource | null>(null);
  readonly spec = signal<GridSpec>(DEFAULT_GRID);
  readonly blackout = signal(false);
  readonly calibrating = signal(false);
  readonly pendingDrag = signal<CalibrationResult | null>(null);
  readonly dragCells = signal(5);
  readonly natural = signal<{ width: number; height: number }>({ width: 0, height: 0 });
  readonly notice = signal<string | null>(null);
  readonly filter = signal('');

  readonly limits = GRID_LIMITS;
  readonly shapes: ReadonlyArray<{ value: GridShape; label: string }> = [
    { value: 'square', label: 'Square' },
    { value: 'hex-pointy', label: 'Hex, point up' },
    { value: 'hex-flat', label: 'Hex, flat up' },
  ];

  readonly canUseLibrary = libraryApiAvailable();
  readonly canBrowseForFolder = folderPickerAvailable();

  private readonly sync = new ControlSync(() => this.republish());

  readonly media = computed<StageMedia | null>(() => {
    const s = this.source();
    return s ? { kind: s.meta.kind, url: s.url } : null;
  });

  readonly hintLine = computed(() => {
    const s = this.source();
    return s ? describeHints(readFilenameHints(s.meta.name)) : null;
  });

  readonly sizeLine = computed(() => {
    const n = this.natural();
    if (n.width <= 0) return null;
    return `${n.width} x ${n.height} px`;
  });

  /**
   * How many cells the grid lays across the map.
   *
   * The fastest sanity check there is: a DM who knows a tavern should be about 20 cells
   * wide can see at a glance that a calibration landed, without counting squares on a TV.
   */
  readonly extentLine = computed(() => {
    const n = this.natural();
    if (n.width <= 0) return null;
    const { cols, rows } = gridExtent(this.spec(), n.width, n.height);
    return `${cols} x ${rows} cells`;
  });

  /** Maps whose path matches what the DM has typed. The library runs to thousands. */
  readonly visibleEntries = computed(() => {
    const needle = this.filter().trim().toLowerCase();
    const all = this.library.entries();
    if (!needle) return all;
    return all.filter((e) => e.meta.path.toLowerCase().includes(needle));
  });

  constructor() {
    void this.library.restore();
    // Any change to the grid goes straight to the TV.
    effect(() => this.sync.post({ type: 'grid', spec: this.spec() }));
    effect(() => this.sync.post({ type: 'blackout', on: this.blackout() }));
  }

  /** A TV window that has just opened needs the whole current state, not the next change. */
  private republish(): void {
    const s = this.source();
    this.sync.post({ type: 'show', map: s ? presentMap(s.meta, s.file) : null });
    this.sync.post({ type: 'grid', spec: this.spec() });
    this.sync.post({ type: 'blackout', on: this.blackout() });
  }

  openPresentWindow(): void {
    window.open('/present', 'chaos-maps-tv', 'popup');
  }

  async chooseFolder(): Promise<void> {
    await this.library.choose();
  }

  async reconnect(): Promise<void> {
    if (!(await this.library.reconnect())) {
      this.notice.set('That folder is no longer available. Choose it again.');
    }
  }

  async openEntry(entry: LibraryEntry): Promise<void> {
    try {
      const file = await entry.handle.getFile();
      await this.load(file, entry.meta);
    } catch {
      this.notice.set('That map could not be opened. The folder may need reconnecting.');
    }
  }

  /**
   * A drop is either a map to open or a folder to adopt as the library.
   *
   * The folder route matters: where Chrome policy blocks the folder picker, dragging the
   * folder in is the only way to get a library, and it is not a picker call.
   */
  async onDrop(event: DragEvent): Promise<void> {
    event.preventDefault();
    const transfer = event.dataTransfer;

    const directory = await droppedDirectory(transfer);
    if (directory) {
      await this.library.adopt(directory);
      this.notice.set(`Reading "${directory.name}" as your map library.`);
      return;
    }

    const file = transfer?.files?.[0];
    if (!file) return;
    const meta = metaFor(file);
    if (!meta) {
      this.notice.set(`${file.name} is not an image or a video.`);
      return;
    }
    void this.load(file, meta);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
  }

  onPick(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const meta = metaFor(file);
    if (!meta) {
      this.notice.set(`${file.name} is not an image or a video.`);
      return;
    }
    void this.load(file, meta);
  }

  /**
   * Open a map: release the previous one, restore its saved grid, and only fall back to a
   * filename hint if there is no preset. A preset is the DM's own earlier work and always
   * wins over a guess from the name.
   */
  private async load(file: File, meta: MapMeta): Promise<void> {
    this.notice.set(null);
    this.calibrating.set(false);
    this.pendingDrag.set(null);
    this.natural.set({ width: 0, height: 0 });

    closeSource(this.source());
    const source = openSource(meta, file);
    this.source.set(source);

    const saved = await this.presets.load(meta);
    if (saved) {
      this.spec.set(saved);
    } else {
      const hints = readFilenameHints(meta.name);
      this.spec.set(normaliseSpec({ ...DEFAULT_GRID, ...(hints.pitch ? { size: hints.pitch } : {}) }));
    }

    this.sync.post({ type: 'show', map: presentMap(meta, file) });
  }

  update(patch: Partial<GridSpec>): void {
    this.spec.set(normaliseSpec({ ...this.spec(), ...patch }));
    void this.persist();
  }

  /** Range and number inputs hand back strings; the engine wants numbers. */
  updateNumber(key: keyof GridSpec, value: string): void {
    const n = Number(value);
    if (!Number.isFinite(n)) return;
    this.update({ [key]: n } as Partial<GridSpec>);
  }

  setShape(value: string): void {
    this.update({ shape: value as GridShape });
  }

  nudge(key: 'offsetX' | 'offsetY' | 'angle', by: number): void {
    this.update({ [key]: this.spec()[key] + by } as Partial<GridSpec>);
  }

  toggleVisible(): void {
    this.update({ visible: !this.spec().visible });
  }

  toggleCalibrating(): void {
    this.calibrating.set(!this.calibrating());
    this.pendingDrag.set(null);
  }

  onCalibrated(result: CalibrationResult): void {
    this.pendingDrag.set(result);
  }

  applyCalibration(): void {
    const drag = this.pendingDrag();
    if (!drag) return;
    const solved = solveCalibration({ ...drag, cells: this.dragCells() }, this.spec().shape);
    if (!solved) {
      this.notice.set('That line was too short to measure. Drag across several cells.');
      return;
    }
    this.pendingDrag.set(null);
    this.calibrating.set(false);
    this.update(solved);
  }

  cancelCalibration(): void {
    this.pendingDrag.set(null);
  }

  async resetGrid(): Promise<void> {
    const source = this.source();
    this.spec.set(DEFAULT_GRID);
    if (source) await this.presets.forget(source.meta);
  }

  private async persist(): Promise<void> {
    const source = this.source();
    if (source) await this.presets.save(source.meta, this.spec());
  }

  readonly bytes = formatBytes;

  ngOnDestroy(): void {
    closeSource(this.source());
    this.sync.close();
  }
}
