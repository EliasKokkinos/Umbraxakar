import { ChangeDetectionStrategy, Component, OnDestroy, computed, signal } from '@angular/core';
import { DEFAULT_GRID, GridSpec } from '../grid/grid';
import { Size, Turn, ViewFrame, WHOLE_MAP } from '../grid/view';
import { ALIVE_EVERY_MS, ControlMessage, PresentDice, PresentSync, readDice, readHoldLine, readOverlay, readScene } from '../data/sync';
import { HoldMode, readHold } from '../data/scene';
import { applyTheme } from '../data/theme';
import { MapStage, StageMedia } from '../shared/map-stage';
import { HoldCard } from '../shared/hold-card';
import { OverlayModel, OverlayView } from '../shared/overlay-view';
import { DiceStage, DiceThrow } from '../shared/dice-stage';

/** How long the totals stay up after the dice land, unless the DM clears them first. */
const DICE_LINGER_MS = 12_000;

/**
 * The TV.
 *
 * It shows what the DM has sent and nothing else: a map with its grid, turn and framing, a
 * handout or a portrait over it, the hold card, or black. No controls, no filename, no cursor, no dialog. It boots no session of
 * its own and holds no state it could lose: it announces itself on the channel and renders
 * whatever the control window hands it.
 *
 * It starts on the hold card, so a TV window opened before the DM has sent anything shows the
 * campaign mark rather than an app name. If the control window is closed and reopened, this
 * screen is re-sent everything — so it needs no reload, and a mid-session refresh of either
 * window recovers on its own.
 *
 * It is always dark. The control screen's theme is about glare on a laptop; the TV is read
 * across a dim room.
 */
@Component({
  selector: 'app-present-screen',
  imports: [MapStage, HoldCard, OverlayView, DiceStage],
  templateUrl: './present-screen.html',
  styleUrl: './present-screen.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PresentScreen implements OnDestroy {
  readonly media = signal<StageMedia | null>(null);
  readonly spec = signal<GridSpec>(DEFAULT_GRID);
  readonly turn = signal<Turn>(0);
  readonly frame = signal<ViewFrame>(WHOLE_MAP);
  readonly hold = signal<HoldMode>('hold');
  readonly holdLine = signal('');
  readonly overlay = signal<OverlayModel | null>(null);
  /** Bumped for each new overlay, so it fades in. */
  readonly overlayArrival = signal(0);
  /** Bumped for each new map, so the stage is rebuilt and fades in. */
  readonly arrival = signal(0);
  readonly fade = signal(true);
  /** Dice the DM threw on the TV, and whether they have landed (the totals show then). */
  readonly dice = signal<PresentDice | null>(null);
  readonly diceLanded = signal(false);
  readonly diceThrow = computed<DiceThrow | null>(() => {
    const d = this.dice();
    return d ? { id: d.id, dice: d.dice } : null;
  });
  private diceTimer: ReturnType<typeof setTimeout> | undefined;

  /** The opening the current media came from; the same id means keep the media. */
  private mapId: number | null = null;

  private readonly sync = new PresentSync((message) => this.apply(message));
  private readonly timer: ReturnType<typeof setInterval> | undefined;
  private readonly onResize = () => this.sync.alive(this.size());
  private readonly onLeave = () => this.sync.bye();

  constructor() {
    applyTheme('dark');
    this.sync.hello(this.size());
    if (typeof window !== 'undefined') {
      this.timer = setInterval(() => this.sync.alive(this.size()), ALIVE_EVERY_MS);
      window.addEventListener('resize', this.onResize);
      window.addEventListener('pagehide', this.onLeave);
    }
  }

  private size(): Size {
    return typeof window === 'undefined'
      ? { width: 1920, height: 1080 }
      : { width: window.innerWidth, height: window.innerHeight };
  }

  private apply(message: ControlMessage): void {
    switch (message.type) {
      case 'scene': {
        const scene = readScene(message.scene);
        if (!scene) return;
        if (!scene.map) {
          this.release();
        } else if (scene.map.id !== this.mapId) {
          // Release the previous map before replacing it; an object URL pins the whole file
          // in memory, and these files run to hundreds of megabytes.
          this.release();
          this.mapId = scene.map.id;
          this.media.set({ kind: scene.map.kind, url: URL.createObjectURL(scene.map.bytes) });
          this.fade.set(scene.transition === 'fade');
          this.arrival.update((n) => n + 1);
        }
        this.spec.set(scene.grid);
        this.turn.set(scene.turn);
        this.frame.set(scene.frame);
        break;
      }
      case 'hold':
        this.hold.set(readHold(message.mode));
        this.holdLine.set(readHoldLine(message.line));
        break;
      case 'overlay': {
        this.releaseOverlay();
        const overlay = readOverlay(message.overlay);
        if (!overlay) break;
        const url = URL.createObjectURL(overlay.image);
        this.overlay.set(
          overlay.kind === 'handout'
            ? { kind: 'handout', url, turn: overlay.turn, frame: overlay.frame, layout: 'full', name: null, line: null }
            : { kind: 'portrait', url, turn: 0, frame: { mode: 'whole' }, layout: overlay.layout, name: overlay.name, line: overlay.line },
        );
        this.overlayArrival.update((n) => n + 1);
        break;
      }
      case 'dice':
        clearTimeout(this.diceTimer);
        this.diceLanded.set(false);
        this.dice.set(readDice(message.dice));
        break;
      case 'ping':
        this.sync.hello(this.size());
        break;
    }
  }

  onDiceLanded(id: number): void {
    if (this.dice()?.id !== id) return;
    this.diceLanded.set(true);
    clearTimeout(this.diceTimer);
    this.diceTimer = setTimeout(() => this.dice.set(null), DICE_LINGER_MS);
  }

  private release(): void {
    const current = this.media();
    if (current) URL.revokeObjectURL(current.url);
    this.media.set(null);
    this.mapId = null;
  }

  private releaseOverlay(): void {
    const current = this.overlay();
    if (current) URL.revokeObjectURL(current.url);
    this.overlay.set(null);
  }

  ngOnDestroy(): void {
    this.releaseOverlay();
    clearTimeout(this.diceTimer);
    if (this.timer) clearInterval(this.timer);
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.onResize);
      window.removeEventListener('pagehide', this.onLeave);
    }
    this.sync.bye();
    this.release();
    this.sync.close();
  }
}
