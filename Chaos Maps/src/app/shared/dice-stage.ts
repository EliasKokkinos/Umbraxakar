import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, effect, inject, input, output, untracked } from '@angular/core';
import type { DiceTray, TrayDie } from '../dice3d/tray';

/** A throw for the stage: a fresh `id` throws again, even with the same dice. */
export interface DiceThrow {
  id: number;
  dice: TrayDie[];
}

/**
 * Where 3D dice are thrown. Used by the laptop's tray and by the TV, so the dice look the same
 * on both, as `MapStage` does for maps.
 *
 * It fills its positioned parent and lets clicks through. three.js and cannon-es are loaded on
 * the first throw, never before. Without WebGL there are no 3D dice and every throw lands at
 * once, so the numbers are never held up. With reduced motion asked for, the dice appear where
 * they landed, without the tumble.
 */
@Component({
  selector: 'app-dice-stage',
  template: '',
  styles: ':host { position: absolute; inset: 0; display: block; pointer-events: none; overflow: hidden; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiceStage implements OnDestroy {
  readonly throwing = input<DiceThrow | null>(null);
  /** 0 lands at once. */
  readonly speed = input(1);
  readonly landed = output<number>();
  /** Emitted once if this browser cannot draw 3D dice. */
  readonly unavailable = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private tray: DiceTray | null = null;
  private loading: Promise<DiceTray | null> | null = null;
  private failed = false;
  private destroyed = false;

  constructor() {
    effect(() => {
      const t = this.throwing();
      untracked(() => void this.play(t));
    });
  }

  /** Jump to where the dice land. */
  skip(): void {
    this.tray?.skip();
  }

  private async play(t: DiceThrow | null): Promise<void> {
    if (!t) {
      this.tray?.clear();
      return;
    }
    const tray = await this.ensure();
    if (this.destroyed || this.throwing()?.id !== t.id) return;
    if (!tray || !t.dice.length) {
      this.landed.emit(t.id);
      return;
    }
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const thrown = tray.roll(t.dice, this.speed() || 1, reduce || this.speed() === 0);
    try {
      await thrown;
    } catch {
      // A failed throw still lands: the numbers matter more than the show.
    }
    if (!this.destroyed && this.throwing()?.id === t.id) this.landed.emit(t.id);
  }

  private ensure(): Promise<DiceTray | null> {
    if (this.failed) return Promise.resolve(null);
    this.loading ??= import('../dice3d/tray')
      .then(({ DiceTray }) => {
        if (this.destroyed) return null;
        this.tray = new DiceTray(this.host);
        return this.tray;
      })
      .catch(() => {
        this.failed = true;
        this.unavailable.emit();
        return null;
      });
    return this.loading;
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.tray?.dispose();
    this.tray = null;
  }
}
