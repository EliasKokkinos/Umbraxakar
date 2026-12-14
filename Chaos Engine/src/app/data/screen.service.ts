import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Layout, Orientation, ScreenFrame, Turn, isLayout, isTurn, resolveOrientation, screenFrame } from '../shared/turn';

/** The TV's views that have a landscape and a portrait layout. */
export type TvView = 'field' | 'table' | 'treasury';
export const TV_VIEWS: readonly TvView[] = ['field', 'table', 'treasury'];

export const TURN_KEY = 'chaos-engine.table.turn';
export const LAYOUT_KEY = 'chaos-engine.table.layout.';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // Storage can be blocked; the defaults will do.
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not remembered, but still applied.
  }
}

/**
 * How the TV shows its picture: turned on the screen, and each view in its landscape or
 * portrait layout. Display preferences of this browser, like the icon size: never part of
 * the game, its saves, the table view or undo. The DM screen never reads them.
 */
@Injectable({ providedIn: 'root' })
export class ScreenService {
  readonly turn = signal<Turn>(this.readTurn());
  readonly layouts = signal<Record<TvView, Layout>>(
    Object.fromEntries(TV_VIEWS.map((v) => [v, this.readLayout(v)])) as Record<TvView, Layout>,
  );
  /** The window's size in CSS pixels. */
  readonly viewport = signal({ width: window.innerWidth, height: window.innerHeight });

  constructor() {
    const resize = () => this.viewport.set({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', resize);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('resize', resize));
  }

  setTurn(turn: Turn): void {
    this.turn.set(turn);
    write(TURN_KEY, String(turn));
  }

  setLayout(view: TvView, layout: Layout): void {
    this.layouts.update((all) => ({ ...all, [view]: layout }));
    write(LAYOUT_KEY + view, layout);
  }

  /** The layout a view takes right now. */
  orientation(view: TvView): Orientation {
    const { width, height } = this.viewport();
    return resolveOrientation(this.layouts()[view], width, height, this.turn());
  }

  /** Where a view's picture goes on the window, turned and laid out. */
  frame(view: TvView): ScreenFrame {
    const { width, height } = this.viewport();
    return screenFrame(width, height, this.turn(), this.orientation(view));
  }

  /** The screen's shape after turning, for the Screen control. */
  readonly turnedShape = computed(() => resolveOrientation('auto', this.viewport().width, this.viewport().height, this.turn()));

  private readTurn(): Turn {
    const n = Number(read(TURN_KEY));
    return isTurn(n) ? n : 0;
  }

  private readLayout(view: TvView): Layout {
    const v = read(LAYOUT_KEY + view);
    return isLayout(v) ? v : 'auto';
  }
}
