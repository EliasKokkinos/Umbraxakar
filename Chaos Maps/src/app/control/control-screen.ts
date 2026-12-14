import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { DEFAULT_GRID, GRID_LIMITS, GridShape, GridSpec, normaliseSpec } from '../grid/grid';
import { solveCalibration } from '../grid/calibrate';
import { gridExtent } from '../grid/grid-geometry';
import { describeHints, readFilenameHints } from '../grid/filename-hints';
import {
  FILL_SCREEN,
  Size,
  TURNS,
  Turn,
  ViewFrame,
  WHOLE_MAP,
  coverage,
  customFrame,
  describeFrame,
  sameFrame,
  suggestTurn,
  turnBy,
} from '../grid/view';
import {
  LibraryEntry,
  LibraryService,
  droppedDirectory,
  folderPickerAvailable,
  libraryApiAvailable,
  secureContext,
} from '../data/library';
import { PresetStore } from '../data/presets';
import {
  MapMeta,
  MapSource,
  closeSource,
  formatBytes,
  mapKey,
  metaFor,
  openSource,
  shareSource,
} from '../data/map-source';
import {
  ALIVE_TIMEOUT_MS,
  ControlMessage,
  ControlSync,
  PresentMessage,
  presentHandout,
  presentPortrait,
  presentScene,
  readTvSize,
} from '../data/sync';
import {
  HoldMode,
  SceneSpec,
  Transition,
  describeChanges,
  pressHold,
  sceneChanges,
} from '../data/scene';
import {
  Handout,
  Session,
  SessionScene,
  addScene,
  findMap,
  sceneFor,
  sceneTurn,
  stepIndex,
  updateScene,
} from '../data/session';
import { SessionStore } from '../data/session-store';
import { DataStore } from '../data/store';
import { ThemeService } from '../data/theme';
import { CalibrationResult, MapStage, StageMedia } from '../shared/map-stage';
import { HoldCard } from '../shared/hold-card';
import { Icon } from '../shared/icon';
import { KeyPrompt } from '../shared/key-prompt';
import { OverlayModel, OverlayView } from '../shared/overlay-view';
import { CastPanel, SpotlightRequest } from './cast-panel';
import { HandoutPanel } from './handout-panel';
import { RunningOrder } from './running-order';
import { COMBAT_BAR, Command, SHORTCUT_BAR, commandFor, isControlTarget, isTypingTarget } from './shortcuts';
import { FightStore } from '../data/fight-store';
import { CreatureCard } from '../combat/creature-card';
import { DicePanel } from '../combat/dice-panel';
import { FightPanel } from '../combat/fight-panel';
import { Roller } from '../combat/roller';

/** What the TV is showing, as the control screen remembers it. */
interface OnAir {
  /** Its own object URL over the same file, so the preview can move on independently. */
  source: MapSource | null;
  spec: GridSpec;
  turn: Turn;
  frame: ViewFrame;
  sentAt: Date;
}

/** A handout in the prepared monitor. */
interface PreparedHandout {
  handout: Handout;
  image: Blob;
  url: string;
}

/** An overlay on the TV, with its own URL for the program monitor. */
interface OverlayOnAir {
  model: OverlayModel;
  /** The handout or cast id, for the gallery's "On the TV" marks. */
  id: string;
  label: string;
  message: ControlMessage;
}

type SideTab = 'maps' | 'handouts' | 'cast';

/** Until a TV window reports its size, assume the commonest screen. */
const ASSUMED_TV: Size = { width: 1920, height: 1080 };
const NO_GRID: GridSpec = { ...DEFAULT_GRID, visible: false };

/**
 * The DM's laptop.
 *
 * The only writer in the app. It holds two scenes: the **prepared** one the DM works on out
 * of sight, and the one **on the TV**. Opening a map or a handout, aligning a grid, turning
 * and framing all happen in the prepared monitor, and nothing reaches the TV until the DM
 * sends — Enter, or the Send button. A small program monitor shows what the table sees.
 *
 * A session's running order sits down the left: a number key prepares that scene, and the
 * arrow keys step through them. Portraits are the exception to "prepare, then send": a
 * spotlight answers the moment, so it goes out at once, with the name hidden unless asked.
 *
 * Density beats elegance here — the DM is working against the clock while six people wait,
 * so the controls that matter are on screen at once and the urgent ones have single keys.
 */
@Component({
  selector: 'app-control-screen',
  imports: [MapStage, HoldCard, Icon, KeyPrompt, OverlayView, RunningOrder, HandoutPanel, CastPanel, RouterLink, FightPanel, DicePanel, CreatureCard],
  templateUrl: './control-screen.html',
  styleUrl: './control-screen.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'onKey($event)' },
})
export class ControlScreen implements OnDestroy {
  readonly library = inject(LibraryService);
  readonly theme = inject(ThemeService);
  readonly store = inject(DataStore);
  readonly sessions = inject(SessionStore);
  readonly presets = inject(PresetStore);
  readonly fights = inject(FightStore);
  readonly roller = inject(Roller);
  /** Combat mode: the turn order, the dice and the creature's card take the three columns. */
  readonly combat = this.fights.combat;

  // ---- the prepared scene ----
  readonly source = signal<MapSource | null>(null);
  readonly spec = signal<GridSpec>(DEFAULT_GRID);
  readonly turn = signal<Turn>(0);
  readonly frame = signal<ViewFrame>(WHOLE_MAP);
  /** The map's own default turn, from its preset; a scene may override it. */
  private readonly mapTurn = signal<Turn>(0);
  readonly preparedSceneId = signal<string | null>(null);
  readonly handout = signal<PreparedHandout | null>(null);
  /** A scene whose map was not in the library: the next matching drop opens with its view. */
  private readonly awaiting = signal<SessionScene | null>(null);

  // ---- the TV ----
  readonly program = signal<OnAir | null>(null);
  readonly onAirSceneId = signal<string | null>(null);
  readonly overlay = signal<OverlayOnAir | null>(null);
  /** A fresh TV window starts on the hold card; so does the control screen. */
  readonly hold = signal<HoldMode>('hold');
  readonly transition = signal<Transition>('fade');
  readonly tvSize = signal<Size | null>(null);
  private readonly tvSeen = signal(0);
  private readonly now = signal(Date.now());

  readonly calibrating = signal(false);
  readonly pendingDrag = signal<CalibrationResult | null>(null);
  readonly dragCells = signal(5);
  readonly natural = signal<Size>({ width: 0, height: 0 });
  readonly notice = signal<string | null>(null);
  readonly filter = signal('');
  readonly tab = signal<SideTab>('maps');
  readonly keyDismissed = signal(false);

  readonly limits = GRID_LIMITS;
  readonly turns = TURNS;
  readonly shortcuts = computed(() => (this.combat() ? COMBAT_BAR : SHORTCUT_BAR));
  readonly noGrid = NO_GRID;
  readonly shapes: ReadonlyArray<{ value: GridShape; label: string }> = [
    { value: 'square', label: 'Square' },
    { value: 'hex-pointy', label: 'Hex, point up' },
    { value: 'hex-flat', label: 'Hex, flat up' },
  ];

  readonly secure = secureContext();
  readonly canUseLibrary = libraryApiAvailable();
  readonly canBrowseForFolder = folderPickerAvailable();

  private readonly search = viewChild<ElementRef<HTMLInputElement>>('search');
  private readonly sync = new ControlSync((message) => this.onPresent(message));
  private readonly clock = setInterval(() => this.now.set(Date.now()), 2000);
  private readonly libraryReady = this.library.ensure();

  readonly connected = computed(() => this.tvSeen() > 0 && this.now() - this.tvSeen() < ALIVE_TIMEOUT_MS);

  readonly session = this.sessions.active;
  readonly holdLine = computed(() => this.session()?.holdLine ?? '');

  /** The prepared monitor is drawn at the TV's own shape, so what it shows is what goes out. */
  readonly tvRatio = computed(() => {
    const s = this.tvSize() ?? ASSUMED_TV;
    return s.width / s.height;
  });

  readonly media = computed<StageMedia | null>(() => {
    const h = this.handout();
    if (h) return { kind: 'image', url: h.url };
    const s = this.source();
    return s ? { kind: s.meta.kind, url: s.url } : null;
  });

  readonly programMedia = computed<StageMedia | null>(() => {
    const s = this.program()?.source;
    return s ? { kind: s.meta.kind, url: s.url } : null;
  });

  private readonly preparedSpec = computed<SceneSpec>(() => ({
    mapId: this.source()?.id ?? null,
    grid: this.spec(),
    turn: this.turn(),
    frame: this.frame(),
  }));

  private readonly programSpec = computed<SceneSpec | null>(() => {
    const p = this.program();
    return p ? { mapId: p.source?.id ?? null, grid: p.spec, turn: p.turn, frame: p.frame } : null;
  });

  readonly changes = computed(() => sceneChanges(this.preparedSpec(), this.programSpec()));

  readonly changeLine = computed(() => {
    const h = this.handout();
    if (h) {
      const o = this.overlay();
      return o?.id === h.handout.id && o.model.turn === this.turn() && o.model.frame.mode === this.frame().mode
        ? 'The TV already shows this handout.'
        : 'A handout is prepared and not yet sent.';
    }
    return describeChanges(this.changes(), this.source() !== null);
  });

  readonly pending = computed(() =>
    this.handout() ? this.changeLine().startsWith('A handout') : this.changes().length > 0,
  );

  /** What the table will see if the DM sends now, in words, so a wrong send is caught early. */
  readonly willLine = computed(() => {
    const turned = this.turn() === 0 ? '' : ', turned';
    if (this.handout()) return `the handout${turned}`;
    if (!this.source()) return '';
    const grid = this.spec().visible ? ', with its grid' : ', with no grid';
    return `the map${turned}${grid}`;
  });

  readonly preparedTitle = computed(() => {
    const h = this.handout();
    if (h) return `Handout · ${h.handout.title}`;
    const scene = this.preparedScene();
    const name = this.source()?.meta.name ?? '';
    if (scene) {
      const index = this.session()!.scenes.indexOf(scene) + 1;
      return `Scene ${index} · ${scene.title} · ${name}`;
    }
    return name;
  });

  readonly preparedScene = computed(
    () => this.session()?.scenes.find((s) => s.id === this.preparedSceneId()) ?? null,
  );

  readonly hintLine = computed(() => {
    const s = this.source();
    return s ? describeHints(readFilenameHints(s.meta.name)) : null;
  });

  readonly sizeLine = computed(() => {
    const n = this.natural();
    return n.width > 0 ? `${n.width} × ${n.height} px` : null;
  });

  /**
   * How many cells the grid lays across the map.
   *
   * The fastest sanity check there is: a DM who knows a tavern should be about 20 cells
   * wide can see at a glance that a calibration landed, without counting squares on a TV.
   */
  readonly extentLine = computed(() => {
    const n = this.natural();
    if (n.width <= 0 || this.handout()) return null;
    const { cols, rows } = gridExtent(this.spec(), n.width, n.height);
    return `${cols} × ${rows} cells`;
  });

  /** A tall map on a wide TV: say how much a quarter turn would help. The DM decides. */
  readonly turnHint = computed(() => {
    const n = this.natural();
    const tv = this.tvSize() ?? ASSUMED_TV;
    const suggested = suggestTurn(n, tv, this.turn());
    if (suggested === null) return null;
    const pct = (t: Turn) => `${Math.round(coverage(n, tv, t) * 100)}%`;
    return `A quarter turn would fill ${pct(suggested)} of the TV instead of ${pct(this.turn())}.`;
  });

  readonly frameLabel = computed(() => describeFrame(this.frame()));

  readonly tvLabel = computed(() => {
    const s = this.tvSize();
    return s ? `${s.width} × ${s.height}` : '';
  });

  readonly savedLine = computed(() => {
    if (this.store.error()) return this.store.error()!;
    const where = this.store.mode() === 'server' ? 'Saved on the Umbrel' : 'Saved in this browser';
    const at = this.store.lastSaved();
    return at ? `${where}, ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : where;
  });

  /** Maps whose path matches what the DM has typed. The library runs to thousands. */
  readonly visibleEntries = computed(() => {
    const needle = this.filter().trim().toLowerCase();
    const all = this.library.entries();
    if (!needle) return all;
    return all.filter((e) => e.meta.path.toLowerCase().includes(needle));
  });

  /** Scenes whose map the library cannot find. Empty when there is no library to ask. */
  readonly missing = computed<ReadonlySet<string>>(() => {
    const entries = this.library.entries();
    const s = this.session();
    if (!s || entries.length === 0) return new Set();
    // A scene with a copy on the Umbrel is never missing: it opens from there.
    return new Set(s.scenes.filter((scene) => !scene.map.stored && !findMap(scene.map, entries)).map((scene) => scene.id));
  });

  readonly sessionHandouts = computed(() => this.session()?.handouts ?? []);
  readonly sessionCast = computed(() => this.session()?.cast ?? []);

  constructor() {
    this.theme.start();
    this.roller.connect((message) => this.sync.post(message));
    effect(() => this.sync.post({ type: 'hold', mode: this.hold(), line: this.holdLine() }));

    // The prepared scene's turn and framing belong to the scene: keep it up to date.
    effect(() => {
      const sceneId = this.preparedSceneId();
      const turn = this.turn();
      const frame = this.frame();
      const src = this.source();
      untracked(() => {
        const s = this.session();
        const scene = s?.scenes.find((x) => x.id === sceneId);
        if (!s || !scene || !src || mapKey(src.meta) !== scene.map.key) return;
        const override = turn === this.mapTurn() ? null : turn;
        if (scene.turn === override && sameFrame(scene.frame, frame)) return;
        this.sessions.update(s.id, (x) => updateScene(x, scene.id, { turn: override, frame }));
      });
    });

    // A prepared handout keeps its turn and fit.
    effect(() => {
      const h = this.handout();
      const turn = this.turn();
      const fit = this.frame().mode === 'fill' ? 'fill' : 'whole';
      untracked(() => {
        if (h && (h.handout.turn !== turn || h.handout.fit !== fit)) {
          this.sessions.updateHandout(h.handout.id, { turn, fit });
        }
      });
    });

    // "Resume" on the sessions screen lands here: the scene prepared, the TV on hold.
    effect(() => {
      const resume = this.sessions.pendingResume();
      if (!resume || !this.sessions.loaded()) return;
      untracked(() => void this.resume(resume));
    });
  }

  private async resume(sessionId: string): Promise<void> {
    this.sessions.pendingResume.set(null);
    this.sessions.setActive(sessionId);
    const s = this.session();
    if (!s) return;
    this.sessions.update(s.id, (x) => ({ ...x, lastOpenedAt: new Date().toISOString() }));
    this.hold.set('hold');
    await this.libraryReady;
    const index = Math.max(0, s.scenes.findIndex((x) => x.id === s.resume.sceneId));
    if (s.scenes.length) await this.prepareScene(index);
  }

  // ---- the TV window ----

  private onPresent(message: PresentMessage): void {
    switch (message.type) {
      case 'hello':
      case 'alive': {
        const size = readTvSize(message.size);
        if (size) this.tvSize.set(size);
        const first = !this.connected();
        this.now.set(Date.now());
        this.tvSeen.set(this.now());
        // A TV window that has just opened needs the whole current state, not the next change.
        if (message.type === 'hello' || first) this.republish();
        break;
      }
      case 'bye':
        this.tvSeen.set(0);
        break;
    }
  }

  private republish(): void {
    const p = this.program();
    if (p) {
      this.sync.post({
        type: 'scene',
        scene: presentScene(p.source, { grid: p.spec, turn: p.turn, frame: p.frame }, 'cut'),
      });
    }
    const o = this.overlay();
    if (o) this.sync.post(o.message);
    this.sync.post({ type: 'hold', mode: this.hold(), line: this.holdLine() });
  }

  openPresentWindow(): void {
    window.open('/present', 'chaos-maps-tv', 'popup');
  }

  /**
   * Put the prepared map or handout on the TV.
   *
   * Sending also lifts a hold or a blackout: "show this now" is what Send means. A map
   * clears any overlay; a handout goes over the map. The TV keeps a map it already has, so
   * sending a grid change does not reload a 200 MB video.
   */
  send(): void {
    const h = this.handout();
    if (h) {
      const view = { turn: this.turn(), fit: this.frame().mode === 'fill' ? ('fill' as const) : ('whole' as const) };
      const message: ControlMessage = { type: 'overlay', overlay: presentHandout(h.image, view) };
      this.setOverlay({
        model: { kind: 'handout', url: URL.createObjectURL(h.image), turn: view.turn, frame: view.fit === 'fill' ? FILL_SCREEN : WHOLE_MAP, layout: 'full', name: null, line: null },
        id: h.handout.id,
        label: `Handout: ${h.handout.title}`,
        message,
      });
      this.hold.set('off');
      return;
    }

    const src = this.source();
    if (!src) return;
    const previous = this.program();
    const onAir = previous?.source?.id === src.id ? previous.source : shareSource(src);
    if (previous?.source && previous.source !== onAir) closeSource(previous.source);

    const view = { grid: this.spec(), turn: this.turn(), frame: this.frame() };
    this.program.set({ source: onAir, spec: view.grid, turn: view.turn, frame: view.frame, sentAt: new Date() });
    this.sync.post({ type: 'scene', scene: presentScene(src, view, this.transition()) });
    this.clearOverlay();
    this.hold.set('off');

    const sceneId = this.preparedSceneId();
    this.onAirSceneId.set(sceneId);
    const s = this.session();
    if (s && sceneId) this.sessions.update(s.id, (x) => ({ ...x, resume: { sceneId } }));
  }

  private setOverlay(next: OverlayOnAir | null): void {
    const previous = this.overlay();
    if (previous) URL.revokeObjectURL(previous.model.url);
    this.overlay.set(next);
    this.sync.post(next ? next.message : { type: 'overlay', overlay: null });
  }

  clearOverlay(): void {
    if (this.overlay()) this.setOverlay(null);
  }

  /** A portrait goes out at once. The name only if the DM ticked it for this send. */
  async spotlight(request: SpotlightRequest): Promise<void> {
    const image = await this.sessions.image(request.member.image);
    if (!image) {
      this.notice.set('That portrait could not be read.');
      return;
    }
    const portrait = presentPortrait(image, request.layout, request.shown);
    this.setOverlay({
      model: { kind: 'portrait', url: URL.createObjectURL(image), turn: 0, frame: WHOLE_MAP, layout: portrait.layout, name: portrait.name, line: portrait.line },
      id: request.member.id,
      label: `${request.member.name}${portrait.name ? ', named' : ', unnamed'}`,
      message: { type: 'overlay', overlay: portrait },
    });
    this.hold.set('off');
  }

  pressHold(key: 'hold' | 'black'): void {
    this.hold.set(pressHold(this.hold(), key));
  }

  sentAt(date: Date): string {
    return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }

  // ---- sessions ----

  chooseSession(id: string): void {
    this.sessions.setActive(id || null);
    this.preparedSceneId.set(null);
    this.onAirSceneId.set(null);
    const s = this.session();
    if (s) this.sessions.update(s.id, (x) => ({ ...x, lastOpenedAt: new Date().toISOString() }));
  }

  /** Counts scene requests, so a slow map from the Umbrel cannot replace a later choice. */
  private sceneAsk = 0;

  async prepareScene(index: number): Promise<void> {
    const s = this.session();
    const scene = s?.scenes[index];
    if (!scene) return;
    const asked = ++this.sceneAsk;
    this.releaseHandout();
    this.awaiting.set(null);

    const src = this.source();
    if (src && mapKey(src.meta) === scene.map.key) {
      // The map is already open: only the scene's own view changes.
      this.preparedSceneId.set(scene.id);
      this.turn.set(sceneTurn(scene, this.mapTurn()));
      this.frame.set(scene.frame);
      return;
    }

    await this.libraryReady;
    const found = findMap(scene.map, this.library.entries());
    if (!found && scene.map.stored) {
      // The bridge kept a copy on the Umbrel: open that, exactly as if it had been dragged in.
      this.notice.set(`Opening ${scene.title} from the Umbrel…`);
      const blob = await this.store.getMap(scene.map.stored);
      if (asked !== this.sceneAsk) return;
      if (blob) {
        const file = new File([blob], scene.map.name, { type: blob.type });
        await this.load(file, { name: scene.map.name, path: scene.map.path, size: file.size, kind: scene.map.kind }, scene);
        return;
      }
    }
    if (asked !== this.sceneAsk) return;
    if (!found) {
      this.awaiting.set(scene);
      this.notice.set(`"${scene.title}" is not in the library. Drag ${scene.map.name} in and it opens with this scene's view.`);
      return;
    }
    try {
      const file = await (found.entry as LibraryEntry).handle.getFile();
      await this.load(file, found.entry.meta, scene);
      if (found.byPathOnly) this.notice.set(`${scene.map.name} has changed size since the scene was made, so its saved grid may not fit.`);
    } catch {
      this.notice.set('That map could not be opened. The folder may need reconnecting.');
    }
  }

  stepScene(delta: number): void {
    const s = this.session();
    if (!s) return;
    const current = s.scenes.findIndex((x) => x.id === this.preparedSceneId());
    const next = stepIndex(current < 0 ? null : current, delta, s.scenes.length);
    if (next !== null) void this.prepareScene(next);
  }

  addPreparedToSession(): void {
    const s = this.session();
    const src = this.source();
    if (!s || !src) return;
    const scene = sceneFor(src.meta, { turn: this.turn(), frame: this.frame() }, this.mapTurn());
    this.sessions.update(s.id, (x) => addScene(x, scene));
    this.preparedSceneId.set(scene.id);
  }

  updateSceneNotes(sceneId: string, notes: string) {
    return (session: Session) => updateScene(session, sceneId, { notes });
  }

  // ---- handouts and cast ----

  async prepareHandout(handout: Handout): Promise<void> {
    this.sceneAsk++;
    const image = await this.sessions.image(handout.image);
    if (!image) {
      this.notice.set('That handout could not be read.');
      return;
    }
    this.releaseHandout();
    this.calibrating.set(false);
    this.preparedSceneId.set(null);
    this.handout.set({ handout, image, url: URL.createObjectURL(image) });
    this.turn.set(handout.turn);
    this.frame.set(handout.fit === 'fill' ? FILL_SCREEN : WHOLE_MAP);
  }

  private releaseHandout(): void {
    const h = this.handout();
    if (!h) return;
    URL.revokeObjectURL(h.url);
    this.handout.set(null);
    // Back to the prepared map's own view, if there is one.
    this.turn.set(this.mapTurn());
    this.frame.set(WHOLE_MAP);
  }

  async uploadHandout(file: File): Promise<void> {
    const title = file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ');
    const handout = await this.sessions.addHandout(title, file, this.session()?.id);
    if (handout) await this.prepareHandout(handout);
  }

  async addCast(entry: { name: string; line: string; file: File }): Promise<void> {
    await this.sessions.addCastMember(entry.name, entry.line, entry.file, this.session()?.id);
  }

  // ---- the library ----

  async chooseFolder(): Promise<void> {
    await this.library.choose();
  }

  async reconnect(): Promise<void> {
    if (!(await this.library.reconnect())) {
      this.notice.set('That folder is no longer available. Choose it again.');
    }
  }

  async openEntry(entry: LibraryEntry, event?: MouseEvent): Promise<void> {
    // A mouse click hands focus back to the page so Enter sends; keyboard focus stays put.
    if (event && event.detail > 0) (event.currentTarget as HTMLElement | null)?.blur();
    this.sceneAsk++;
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
    if (file) this.openFile(file);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
  }

  onPick(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) this.openFile(file);
  }

  private openFile(file: File): void {
    this.sceneAsk++;
    const meta = metaFor(file);
    if (!meta) {
      this.notice.set(`${file.name} is not an image or a video.`);
      return;
    }
    const waiting = this.awaiting();
    void this.load(file, meta, waiting && waiting.map.key === mapKey(meta) ? waiting : undefined);
  }

  /**
   * Prepare a map: release the previous preview, restore its saved grid and turn, and only
   * fall back to a filename hint if there is no preset. A preset is the DM's own earlier
   * work and always wins over a guess from the name. A scene brings its own turn and
   * framing. Nothing is sent.
   */
  private async load(file: File, meta: MapMeta, scene?: SessionScene): Promise<void> {
    this.notice.set(null);
    this.calibrating.set(false);
    this.pendingDrag.set(null);
    this.awaiting.set(null);
    this.releaseHandout();
    this.natural.set({ width: 0, height: 0 });
    this.preparedSceneId.set(null);

    closeSource(this.source());
    this.source.set(openSource(meta, file));

    const saved = await this.presets.load(meta);
    if (saved) {
      this.spec.set(saved.grid);
    } else {
      this.spec.set(this.hintedGrid(meta));
    }
    this.mapTurn.set(saved?.turn ?? 0);
    this.turn.set(scene ? sceneTurn(scene, this.mapTurn()) : this.mapTurn());
    this.frame.set(scene?.frame ?? WHOLE_MAP);
    this.preparedSceneId.set(scene?.id ?? null);
  }

  private hintedGrid(meta: MapMeta): GridSpec {
    const hints = readFilenameHints(meta.name);
    return normaliseSpec({ ...DEFAULT_GRID, ...(hints.pitch ? { size: hints.pitch } : {}) });
  }

  // ---- the view ----

  /**
   * Turn the prepared map or handout. With a scene prepared, the turn is that scene's;
   * otherwise it becomes the map's own default, saved with its grid.
   */
  setTurn(turn: Turn): void {
    if (!this.source() && !this.handout()) return;
    this.turn.set(turn);
    if (!this.handout() && !this.preparedSceneId()) {
      this.mapTurn.set(turn);
      void this.persist();
    }
  }

  turnBy(quarters: number): void {
    this.setTurn(turnBy(this.turn(), quarters));
  }

  wholeMap(): void {
    this.frame.set(WHOLE_MAP);
  }

  fillScreen(): void {
    this.frame.set(FILL_SCREEN);
  }

  /** Start framing by hand: a modest zoom on the centre, to drag from. */
  frameByHand(): void {
    const n = this.natural();
    if (this.frame().mode !== 'custom' && n.width > 0) {
      this.frame.set(customFrame({ cx: n.width / 2, cy: n.height / 2, zoom: 1.5 }));
    }
  }

  // ---- the grid ----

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

  setShape(value: GridShape): void {
    this.update({ shape: value });
  }

  nudge(key: 'offsetX' | 'offsetY' | 'angle', by: number): void {
    this.update({ [key]: this.spec()[key] + by } as Partial<GridSpec>);
  }

  toggleVisible(): void {
    if (this.source() && !this.handout()) this.update({ visible: !this.spec().visible });
  }

  toggleCalibrating(): void {
    if (!this.source() || this.handout()) return;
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

  /** Forget the grid and start again from the filename's hint. The map's turn is kept. */
  async forgetGrid(): Promise<void> {
    const source = this.source();
    if (!source) return;
    this.spec.set(this.hintedGrid(source.meta));
    if (this.mapTurn() === 0) await this.presets.forget(source.meta);
    else await this.presets.save(source.meta, { grid: this.spec(), turn: this.mapTurn() });
  }

  private async persist(): Promise<void> {
    const source = this.source();
    if (source) await this.presets.save(source.meta, { grid: this.spec(), turn: this.mapTurn() });
  }

  // ---- the keyboard ----

  onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName ?? '';
    const editable = target?.isContentEditable === true;
    const command = commandFor({
      key: event.key,
      shiftKey: event.shiftKey,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      altKey: event.altKey,
      typing: !!target && isTypingTarget(tag, (target as HTMLInputElement).type ?? '', editable),
      onControl: !!target && isControlTarget(tag, editable),
      combat: this.combat(),
    });
    if (!command || event.repeat) return;
    if (this.store.needsKey() && !this.keyDismissed() && command !== 'escape') return;
    event.preventDefault();
    this.run(command, target);
  }

  private run(command: Command, target: HTMLElement | null): void {
    if (typeof command === 'object') {
      if ('action' in command) this.roller.actionAt(command.action);
      else void this.prepareScene(command.scene);
      return;
    }
    switch (command) {
      case 'send':
        return this.send();
      case 'hold':
        return this.pressHold('hold');
      case 'black':
        return this.pressHold('black');
      case 'turn-right':
        return this.turnBy(1);
      case 'turn-left':
        return this.turnBy(-1);
      case 'whole-map':
        return this.wholeMap();
      case 'grid':
        return this.toggleVisible();
      case 'measure':
        return this.toggleCalibrating();
      case 'next-scene':
        return this.stepScene(1);
      case 'previous-scene':
        return this.stepScene(-1);
      case 'search':
        this.tab.set('maps');
        queueMicrotask(() => this.search()?.nativeElement.focus());
        return;
      case 'combat':
        return this.toggleCombat();
      case 'next-turn':
        return this.fights.next();
      case 'previous-turn':
        return this.fights.previous();
      case 'advantage':
        this.fights.mode.update((m) => (m === 'advantage' ? 'normal' : 'advantage'));
        return;
      case 'disadvantage':
        this.fights.mode.update((m) => (m === 'disadvantage' ? 'normal' : 'disadvantage'));
        return;
      case 'show-roll':
        return this.roller.toTv();
      case 'escape':
        if (this.roller.onTv()) this.roller.clearTv();
        else if (this.pendingDrag()) this.cancelCalibration();
        else if (this.calibrating()) this.calibrating.set(false);
        else if (this.overlay()) this.clearOverlay();
        else target?.blur?.();
        return;
    }
  }

  toggleCombat(): void {
    this.calibrating.set(false);
    this.pendingDrag.set(null);
    this.combat.update((on) => !on);
  }

  async unlocked(): Promise<void> {
    await this.sessions.load();
  }

  readonly bytes = formatBytes;

  ngOnDestroy(): void {
    clearInterval(this.clock);
    closeSource(this.source());
    closeSource(this.program()?.source ?? null);
    const h = this.handout();
    if (h) URL.revokeObjectURL(h.url);
    const o = this.overlay();
    if (o) URL.revokeObjectURL(o.model.url);
    this.sessions.flushSessions();
    this.sync.close();
  }
}
