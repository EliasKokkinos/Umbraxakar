import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * The hold screen: the campaign mark, its name, and an optional line.
 *
 * Shown on the TV between scenes and as the first thing a newly opened TV window shows,
 * instead of a bare app name. It says nothing about what comes next. Used by the TV itself
 * and, small, by the program monitor on the control screen, so the two agree.
 *
 * Sized in container units, so the same card reads across a room on the TV and still fits
 * a 224px monitor. Always in the night colours, whatever the control screen's theme.
 */
@Component({
  selector: 'app-hold-card',
  template: `
    <svg class="mark" viewBox="0 0 100 100" aria-hidden="true">
      <g fill="none" stroke="#8b8b94" stroke-width="1.5">
        <circle cx="50" cy="50" r="44" />
        <circle cx="50" cy="50" r="36" stroke-width="0.8" />
        @for (a of arms; track a) {
          <path d="M50 50 L50 18 M46 23 L50 16 L54 23" [attr.transform]="'rotate(' + a + ' 50 50)'" />
        }
        <circle cx="50" cy="50" r="7" fill="#000" />
      </g>
    </svg>
    <span class="title">Book of the Fallen</span>
    @if (line()) {
      <span class="line">{{ line() }}</span>
    }
  `,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      container-type: size;
      display: grid;
      place-items: center;
      align-content: center;
      // Not 4cqh: a host's own container units resolve against its ancestors, so in the
      // small program monitor the gap came out at 4% of the window. A percentage of the
      // host's own height is the same thing on the TV and right in the monitor.
      row-gap: 4%;
      background: radial-gradient(ellipse at 50% 45%, #141417 0%, #000 70%);
      pointer-events: none;
    }
    .mark {
      width: 20cqh;
      height: 20cqh;
    }
    // The campaign's voice: one of the two places Alegreya appears, both on the TV. Kept a
    // step below full white, because this card can sit on the TV for an hour in a dim room.
    .title {
      font-family: var(--serif);
      font-weight: 500;
      font-size: 7cqh;
      line-height: 1;
      color: var(--night-text-2);
      letter-spacing: 0.01em;
    }
    .line {
      font-family: var(--serif);
      font-style: italic;
      font-weight: 400;
      font-size: 3.8cqh;
      color: var(--night-mark);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HoldCard {
  readonly line = input<string>('');
  readonly arms = [0, 45, 90, 135, 180, 225, 270, 315];
}
