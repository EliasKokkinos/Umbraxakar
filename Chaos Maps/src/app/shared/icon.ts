import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type IconName =
  | 'turn-left'
  | 'turn-right'
  | 'fit'
  | 'fill'
  | 'grid'
  | 'ruler'
  | 'sun'
  | 'moon'
  | 'check'
  | 'map'
  | 'tv'
  | 'search'
  | 'warn'
  | 'plus'
  | 'upload'
  | 'download'
  | 'archive'
  | 'play'
  | 'user'
  | 'image'
  | 'notes'
  | 'up'
  | 'down'
  | 'back'
  | 'copy'
  | 'close'
  | 'list'
  | 'compass'
  | 'pause'
  | 'square'
  | 'external'
  | 'key'
  | 'dice'
  | 'swords'
  | 'skull'
  | 'trash'
  | 'edit'
  | 'next'
  | 'prev'
  | 'eye';

/**
 * Small line icons, drawn here so nothing is fetched: the app must work with no internet.
 * Decorative only — every icon sits beside words or inside a labelled button.
 */
@Component({
  selector: 'app-icon',
  host: { 'aria-hidden': 'true' },
  template: `
    <svg class="ico" viewBox="0 0 16 16">
      @switch (name()) {
        @case ('turn-left') {
          <path d="M3 7a5 5 0 1 1 1.5 3.6" /><path d="M3 3v4h4" />
        }
        @case ('turn-right') {
          <path d="M13 7a5 5 0 1 0-1.5 3.6" /><path d="M13 3v4H9" />
        }
        @case ('fit') {
          <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
        }
        @case ('fill') {
          <rect x="2" y="3.5" width="12" height="9" rx="1" /><path d="M5 6.5h6v3H5z" />
        }
        @case ('grid') {
          <rect x="2" y="2" width="12" height="12" rx="1" /><path d="M6 2v12M10 2v12M2 6h12M2 10h12" />
        }
        @case ('ruler') {
          <path d="M2 11 11 2l3 3-9 9z" /><path d="M5 8l1.5 1.5M7 6l1 1M9 4l1.5 1.5" />
        }
        @case ('sun') {
          <circle cx="8" cy="8" r="3" />
          <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1" />
        }
        @case ('moon') {
          <path d="M13 9.5A5.5 5.5 0 0 1 6.5 3a5.5 5.5 0 1 0 6.5 6.5z" />
        }
        @case ('check') {
          <path d="m3 8.5 3 3 7-7" />
        }
        @case ('map') {
          <path d="M1.5 3.5 5.5 2l5 1.5 4-1.5v10.5l-4 1.5-5-1.5-4 1.5z" /><path d="M5.5 2v10.5M10.5 3.5V14" />
        }
        @case ('tv') {
          <rect x="1.5" y="2.5" width="13" height="9" rx="1" /><path d="M5.5 14h5M8 11.5V14" />
        }
        @case ('search') {
          <circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3.5 3.5" />
        }
        @case ('warn') {
          <path d="M8 2 1.5 13.5h13z" /><path d="M8 6.5v3M8 11.5h.01" />
        }
        @case ('plus') {
          <path d="M8 3v10M3 8h10" />
        }
        @case ('upload') {
          <path d="M8 11V2.5M4.5 6 8 2.5 11.5 6" /><path d="M2.5 10.5v3h11v-3" />
        }
        @case ('download') {
          <path d="M8 2.5V11M4.5 7.5 8 11l3.5-3.5" /><path d="M2.5 10.5v3h11v-3" />
        }
        @case ('archive') {
          <rect x="1.5" y="2.5" width="13" height="3" rx=".5" /><path d="M2.5 5.5v8h11v-8M6 8.5h4" />
        }
        @case ('play') {
          <path d="M4.5 2.5v11l9-5.5z" />
        }
        @case ('user') {
          <circle cx="8" cy="5.5" r="3" /><path d="M2.5 14a5.5 5.5 0 0 1 11 0" />
        }
        @case ('image') {
          <rect x="1.5" y="2.5" width="13" height="11" rx="1" /><circle cx="5.5" cy="6" r="1.2" /><path d="m2 12 4-4 3 3 2-2 3.5 3.5" />
        }
        @case ('notes') {
          <path d="M3 1.5h7l3 3v10H3z" /><path d="M5.5 7h5M5.5 9.5h5M5.5 12h3" />
        }
        @case ('up') {
          <path d="m3.5 10 4.5-4.5 4.5 4.5" />
        }
        @case ('down') {
          <path d="m3.5 6 4.5 4.5 4.5-4.5" />
        }
        @case ('back') {
          <path d="M10 3 5 8l5 5" />
        }
        @case ('copy') {
          <rect x="5" y="5" width="9" height="9" rx="1" /><path d="M11 5V2H2v9h3" />
        }
        @case ('close') {
          <path d="m4 4 8 8M12 4l-8 8" />
        }
        @case ('list') {
          <path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01" />
        }
        @case ('compass') {
          <circle cx="8" cy="8" r="6" /><path d="m10.4 5.6-1.5 3.3-3.3 1.5 1.5-3.3z" />
        }
        @case ('pause') {
          <path d="M5.5 3.5v9M10.5 3.5v9" />
        }
        @case ('square') {
          <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" />
        }
        @case ('external') {
          <path d="M9.5 2.5h4v4M13.5 2.5l-6 6M12 9.5v3.5a.5.5 0 0 1-.5.5h-8a.5.5 0 0 1-.5-.5v-8a.5.5 0 0 1 .5-.5H7" />
        }
        @case ('key') {
          <circle cx="5.5" cy="10.5" r="3" /><path d="m7.6 8.4 6-6M11.5 4.5l2 2M9.8 6.2l1.4 1.4" />
        }
        @case ('dice') {
          <path d="M8 1.5 14 5v6l-6 3.5L2 11V5z" /><path d="M8 1.5 4.5 10h7zM2 5l2.5 5M14 5l-2.5 5M8 14.5V10" />
        }
        @case ('swords') {
          <path d="M2.5 2.5 10 10M13.5 2.5 6 10M2.5 2.5h2.5v2.5M13.5 2.5H11v2.5" /><path d="m8.5 11.5 2 2M7.5 11.5l-2 2M11.5 8.5l2 2M4.5 8.5l-2 2" />
        }
        @case ('skull') {
          <path d="M3 7.5a5 5 0 1 1 10 0c0 1.6-.8 2.6-2 3.2v2.8H5v-2.8C3.8 10.1 3 9.1 3 7.5z" /><circle cx="6" cy="7.5" r="1" /><circle cx="10" cy="7.5" r="1" /><path d="M7 13.5v-1.5M9 13.5v-1.5" />
        }
        @case ('trash') {
          <path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4" /><path d="M6.8 6.5v4.5M9.2 6.5v4.5" />
        }
        @case ('edit') {
          <path d="M10.5 2.5l3 3-8 8H2.5v-3z" /><path d="m9 4 3 3" />
        }
        @case ('next') {
          <path d="m6 3 5 5-5 5" />
        }
        @case ('prev') {
          <path d="m10 3-5 5 5 5" />
        }
        @case ('eye') {
          <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" /><circle cx="8" cy="8" r="2" />
        }
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Icon {
  readonly name = input.required<IconName>();
}
