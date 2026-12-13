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
      <g fill="none" stroke="#7a6a45" stroke-width="1.6">
        <circle cx="50" cy="50" r="44" />
        <circle cx="50" cy="50" r="36" stroke-width="0.8" />
        @for (a of arms; track a) {
          <path d="M50 50 L50 18 M46 23 L50 16 L54 23" [attr.transform]="'rotate(' + a + ' 50 50)'" />
        }
        <circle cx="50" cy="50" r="7" fill="#0b0d12" />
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
      gap: 4cqh;
      background: radial-gradient(ellipse at 50% 45%, #141824 0%, #000 70%);
      pointer-events: none;
    }
    .mark {
      width: 20cqh;
      height: 20cqh;
    }
    .title {
      font-family: var(--cm-serif);
      font-weight: 700;
      font-size: 6cqh;
      color: #8f8a7e;
      letter-spacing: 0.02em;
    }
    .line {
      font-family: var(--cm-serif);
      font-weight: 500;
      font-size: 4.2cqh;
      color: #6f6b62;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HoldCard {
  readonly line = input<string>('');
  readonly arms = [0, 45, 90, 135, 180, 225, 270, 315];
}
