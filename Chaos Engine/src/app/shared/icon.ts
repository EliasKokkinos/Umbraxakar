import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type IconName =
  | 'portal'
  | 'undo'
  | 'redo'
  | 'more'
  | 'search'
  | 'sun'
  | 'moon'
  | 'tv'
  | 'castle'
  | 'temple'
  | 'plus'
  | 'minus'
  | 'close'
  | 'check'
  | 'eyeoff'
  | 'up'
  | 'chevdown'
  | 'clock'
  | 'send'
  | 'coins'
  | 'scroll'
  | 'swords'
  | 'info'
  | 'save'
  | 'load'
  | 'restart'
  | 'sound';

/**
 * The Engine's line icons, drawn on a 24-unit grid with a 1.75 stroke as Olympus draws its own.
 * Used as an attribute on an `<svg>`, so the svg keeps its class and size from the caller:
 * `<svg ceIcon="undo" class="icon"></svg>`. Always decorative; the control says what it does.
 */
@Component({
  selector: 'svg[ceIcon]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ce-icon', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
  template: `
    @switch (ceIcon()) {
      @case ('portal') {
        <svg:circle cx="12" cy="12" r="8" />
        <svg:path d="M12 4a8 8 0 0 1 8 8" />
        <svg:circle cx="12" cy="12" r="3" />
      }
      @case ('undo') {
        <svg:path d="M9 14 4 9l5-5" />
        <svg:path d="M4 9h10a6 6 0 0 1 0 12h-3" />
      }
      @case ('redo') {
        <svg:path d="m15 14 5-5-5-5" />
        <svg:path d="M20 9H10a6 6 0 0 0 0 12h3" />
      }
      @case ('more') {
        <svg:circle cx="5" cy="12" r="1" />
        <svg:circle cx="12" cy="12" r="1" />
        <svg:circle cx="19" cy="12" r="1" />
      }
      @case ('search') {
        <svg:circle cx="11" cy="11" r="7" />
        <svg:path d="m20 20-3.5-3.5" />
      }
      @case ('sun') {
        <svg:circle cx="12" cy="12" r="4" />
        <svg:path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      }
      @case ('moon') {
        <svg:path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />
      }
      @case ('tv') {
        <svg:rect x="3" y="5" width="18" height="12" rx="2" />
        <svg:path d="M8 21h8M12 17v4" />
      }
      @case ('castle') {
        <svg:path d="M4 21V9h3V6h2v3h2V4h2v5h2V6h2v3h3v12" />
        <svg:path d="M10 21v-4a2 2 0 0 1 4 0v4" />
        <svg:path d="M3 21h18" />
      }
      @case ('temple') {
        <svg:path d="M3 9 12 4l9 5" />
        <svg:path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8" />
        <svg:path d="M3 21h18M4 18h16" />
      }
      @case ('plus') {
        <svg:path d="M12 5v14M5 12h14" />
      }
      @case ('minus') {
        <svg:path d="M5 12h14" />
      }
      @case ('close') {
        <svg:path d="M6 6l12 12M18 6 6 18" />
      }
      @case ('check') {
        <svg:path d="m5 12.5 4.5 4.5L19 7.5" />
      }
      @case ('eyeoff') {
        <svg:path d="M3 3l18 18" />
        <svg:path d="M10.6 5.1A9.8 9.8 0 0 1 12 5c5.5 0 9 7 9 7a16 16 0 0 1-2.6 3.4M6.5 6.6C4.1 8.3 3 12 3 12s3.5 7 9 7a8.9 8.9 0 0 0 4.4-1.2" />
        <svg:path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
      }
      @case ('up') {
        <svg:path d="M12 19V5M6 11l6-6 6 6" />
      }
      @case ('chevdown') {
        <svg:path d="m6 9 6 6 6-6" />
      }
      @case ('clock') {
        <svg:circle cx="12" cy="12" r="8.5" />
        <svg:path d="M12 7.5V12l3 2" />
      }
      @case ('send') {
        <svg:path d="M4 12h13M12 6l6 6-6 6" />
      }
      @case ('coins') {
        <svg:ellipse cx="10" cy="7" rx="6" ry="2.8" />
        <svg:path d="M4 7v4.5c0 1.5 2.7 2.8 6 2.8s6-1.3 6-2.8V7" />
        <svg:path d="M8 17.2c.6 1.6 3 2.8 6 2.8 3.3 0 6-1.3 6-2.8v-4.5c0-1.2-1.6-2.2-4-2.6" />
      }
      @case ('scroll') {
        <svg:path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8" />
        <svg:path d="M6 4a2 2 0 0 0-2 2v2h4V6a2 2 0 0 0-2-2Z" />
        <svg:path d="M8 8v10a2 2 0 1 1-4 0M11 9h5M11 13h5" />
      }
      @case ('swords') {
        <svg:path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2" />
        <svg:path d="M9.5 6.5 14 2h3v3l-4.5 4.5M5 14l-2 2 2 2 2-2M7 19l-2 2" />
      }
      @case ('info') {
        <svg:circle cx="12" cy="12" r="8.5" />
        <svg:path d="M12 11v5M12 8h.01" />
      }
      @case ('save') {
        <svg:path d="M12 4v11M7 10l5 5 5-5" />
        <svg:path d="M5 20h14" />
      }
      @case ('load') {
        <svg:path d="M12 15V4M7 9l5-5 5 5" />
        <svg:path d="M5 20h14" />
      }
      @case ('restart') {
        <svg:path d="M20 11a8 8 0 1 0-2.3 5.7" />
        <svg:path d="M20 4v7h-7" />
      }
      @case ('sound') {
        <svg:path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
        <svg:path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
      }
    }
  `,
})
export class Icon {
  readonly ceIcon = input.required<IconName>();
}
