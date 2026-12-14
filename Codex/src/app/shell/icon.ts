import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type IconName =
  | 'book'
  | 'users'
  | 'anvil'
  | 'search'
  | 'check'
  | 'close'
  | 'sun'
  | 'moon'
  | 'zoom'
  | 'left'
  | 'right'
  | 'copy'
  | 'warn'
  | 'up'
  | 'plus'
  | 'lock'
  | 'shield'
  | 'gem'
  | 'spark'
  | 'file'
  | 'download';

/**
 * The Codex's line icons, drawn on a 24-unit grid with a 1.75 stroke as Olympus draws its own.
 * Used as an attribute on an `<svg>`, so the svg keeps its class and size from the caller:
 * `<svg codexIcon="search" class="icon"></svg>`. Always decorative; the control says what it does.
 */
@Component({
  selector: 'svg[codexIcon]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
  template: `
    @switch (codexIcon()) {
      @case ('book') {
        <svg:path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
        <svg:path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5" />
        <svg:path d="M9 7.5h7" />
      }
      @case ('users') {
        <svg:circle cx="9" cy="8" r="3.5" />
        <svg:path d="M2.5 20c.9-3.6 3.4-5.5 6.5-5.5s5.6 1.9 6.5 5.5" />
        <svg:path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.8.7 3 2.4 3.5 5.2" />
      }
      @case ('anvil') {
        <svg:path d="M3 7h13c0 3-2 4.5-5 5v2h3v3H7v-3h3v-2C6 11.5 3 10 3 7z" />
        <svg:path d="M16 7h5l-2 2.5h-3" />
        <svg:path d="M5 20h14" />
      }
      @case ('search') {
        <svg:circle cx="11" cy="11" r="7" />
        <svg:path d="m20 20-3.5-3.5" />
      }
      @case ('check') {
        <svg:path d="m5 12.5 4.5 4.5L19 7" />
      }
      @case ('close') {
        <svg:path d="M6 6l12 12M18 6 6 18" />
      }
      @case ('sun') {
        <svg:circle cx="12" cy="12" r="4" />
        <svg:path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      }
      @case ('moon') {
        <svg:path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
      }
      @case ('zoom') {
        <svg:circle cx="11" cy="11" r="7" />
        <svg:path d="M11 8v6M8 11h6M20 20l-3.5-3.5" />
      }
      @case ('left') {
        <svg:path d="M15 18l-6-6 6-6" />
      }
      @case ('right') {
        <svg:path d="m9 18 6-6-6-6" />
      }
      @case ('copy') {
        <svg:rect x="8" y="8" width="13" height="13" rx="2" />
        <svg:path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
      }
      @case ('warn') {
        <svg:path d="M12 3.5 2.5 20h19z" />
        <svg:path d="M12 10v4.5M12 17.2h.01" />
      }
      @case ('up') {
        <svg:path d="M12 19V5M6 11l6-6 6 6" />
      }
      @case ('plus') {
        <svg:path d="M12 5v14M5 12h14" />
      }
      @case ('lock') {
        <svg:rect x="4.5" y="10.5" width="15" height="10" rx="2" />
        <svg:path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
      }
      @case ('shield') {
        <svg:path d="M12 3 4.5 6v5.5c0 4.6 3.1 8.3 7.5 9.5 4.4-1.2 7.5-4.9 7.5-9.5V6z" />
        <svg:path d="M12 7.5v9M8.5 11h7" />
      }
      @case ('gem') {
        <svg:path d="M6.5 4h11l4 5L12 20.5 2.5 9z" />
        <svg:path d="M2.5 9h19M9.5 4 8 9l4 11.5L16 9l-1.5-5" />
      }
      @case ('file') {
        <svg:path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <svg:path d="M14 3v5h5M9 13h6M9 17h6" />
      }
      @case ('download') {
        <svg:path d="M12 4v11M7 10l5 5 5-5" />
        <svg:path d="M5 19.5h14" />
      }
      @case ('spark') {
        <svg:path d="M11 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7z" />
        <svg:path d="M18.5 15.5c.2 1.6.9 2.3 2.5 2.5-1.6.2-2.3.9-2.5 2.5-.2-1.6-.9-2.3-2.5-2.5 1.6-.2 2.3-.9 2.5-2.5z" />
      }
    }
  `,
})
export class Icon {
  readonly codexIcon = input.required<IconName>();
}
