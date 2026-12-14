import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { DiceSpeed, FightStore } from '../data/fight-store';
import { RollMode, diceOf } from '../dice/notation';
import { RollPart, RollRecord, damageTotal, hits } from '../dice/rolls';
import { DiceStage } from '../shared/dice-stage';
import { Icon } from '../shared/icon';
import { Roller } from './roller';

const QUICK = [4, 6, 8, 10, 12, 20, 100] as const;

/**
 * The laptop's dice: the tray, the result in full (every die, every total, hit or miss), a
 * free roller for anything that is not on a card, and the log. A roll reaches the TV only from
 * here or the keyboard, and only as dice and totals unless "Show who and what" is ticked.
 */
@Component({
  selector: 'app-dice-panel',
  imports: [DiceStage, Icon],
  templateUrl: './dice-panel.html',
  styleUrl: './dice-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DicePanel {
  readonly fights = inject(FightStore);
  readonly roller = inject(Roller);

  readonly quick = QUICK;
  readonly speeds: ReadonlyArray<{ value: DiceSpeed; label: string }> = [
    { value: 1, label: 'Calm' },
    { value: 1.5, label: 'Brisk' },
    { value: 2, label: 'Fast' },
    { value: 0, label: 'Off' },
  ];
  readonly typed = signal('');
  readonly no3d = signal(false);
  private readonly showBox = viewChild<ElementRef<HTMLInputElement>>('showBox');

  constructor() {
    // The tick clears after every send. Ticked and sent within one frame, the binding would
    // see no change and leave the box ticked, so the box is set by hand.
    effect(() => {
      const on = this.roller.showTitle();
      const box = this.showBox()?.nativeElement;
      if (box) box.checked = on;
    });
  }

  readonly record = this.roller.shown;
  readonly totals = computed(() => {
    const r = this.record();
    if (!r) return null;
    const damage = damageTotal(r);
    const h = hits(r);
    const breakdown = damage.byType.length > 1 ? damage.byType.map((x) => `${x.total} ${x.type.toLowerCase()}`).join(', ') : '';
    return r.rows.length > 1 && damage.total > 0 ? { damage, hits: h, breakdown } : null;
  });

  quickRoll(sides: number, event: MouseEvent): void {
    // Shift-click adds the die to the line instead of rolling it, for 2d6 + 1d4 and the like.
    if (event.shiftKey) {
      const t = this.typed().trim();
      this.typed.set(t ? `${t} + 1d${sides}` : `1d${sides}`);
      return;
    }
    this.roller.typed(`1d${sides}`);
  }

  rollTyped(): void {
    const t = this.typed().trim();
    if (t && this.roller.typed(t)) this.typed.set('');
  }

  setMode(mode: RollMode): void {
    this.fights.mode.update((m) => (m === mode ? 'normal' : mode));
  }

  setAc(event: Event): void {
    const raw = (event.target as HTMLInputElement).value.trim();
    const n = Number(raw);
    this.fights.vsAc.set(raw === '' || !Number.isFinite(n) ? null : Math.max(1, Math.min(40, Math.round(n))));
  }

  dice(part: RollPart): string {
    return diceOf(part.roll)
      .map((d) => (d.kept ? `${d.value}` : `(${d.value})`))
      .join(' ');
  }

  time(r: RollRecord): string {
    return new Date(r.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  line(r: RollRecord): string {
    return r.rows
      .map((row) => row.parts.map((p) => `${p.roll.total}`).join('/'))
      .join(', ');
  }
}
