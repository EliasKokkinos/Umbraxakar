import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DEFAULT_GRID, GridSpec } from '../grid/grid';
import { Turn, ViewFrame } from '../grid/view';
import { PortraitLayout } from '../data/sync';
import { MapStage } from './map-stage';

/** What an overlay looks like once its image has an object URL in this window. */
export interface OverlayModel {
  kind: 'handout' | 'portrait';
  url: string;
  turn: Turn;
  frame: ViewFrame;
  layout: PortraitLayout;
  name: string | null;
  line: string | null;
}

const NO_GRID: GridSpec = { ...DEFAULT_GRID, visible: false };

/**
 * A handout or a portrait over the scene.
 *
 * Used by the TV and, small, by the program monitor, so the two agree. Sized in container
 * units, like the hold card. A handout is drawn by `MapStage` with no grid, so it turns and
 * fits exactly as a map does. A portrait fills the screen on black, or stands in a panel
 * beside the map with the map still visible behind it.
 */
@Component({
  selector: 'app-overlay-view',
  imports: [MapStage],
  template: `
    @let o = overlay();
    @if (o.kind === 'handout') {
      <div class="handout">
        <app-map-stage [media]="media()" [spec]="noGrid" [turn]="o.turn" [frame]="o.frame" />
      </div>
    } @else {
      <figure class="portrait" [class.portrait--beside]="o.layout === 'beside'">
        <img [src]="o.url" alt="" />
        @if (o.name || o.line) {
          <figcaption>
            @if (o.name) {
              <span class="name">{{ o.name }}</span>
            }
            @if (o.line) {
              <span class="line">{{ o.line }}</span>
            }
          </figcaption>
        }
      </figure>
    }
  `,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      container-type: size;
      display: block;
    }
    .handout {
      position: absolute;
      inset: 0;
      background: var(--night-stage);
      display: grid;
      app-map-stage { width: 100%; height: 100%; min-width: 0; min-height: 0; }
    }
    .portrait {
      position: absolute;
      inset: 0;
      margin: 0;
      background: radial-gradient(ellipse at center, #121215 0%, #000 75%);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3cqh;
      img {
        max-width: 80cqw;
        max-height: 78cqh;
        object-fit: contain;
        border-radius: 0.6cqh;
        box-shadow: 0 1cqh 6cqh rgb(0 0 0 / 70%);
      }
      &--beside {
        left: auto;
        width: 38cqw;
        background: linear-gradient(to right, transparent, rgb(0 0 0 / 88%) 18%);
        padding: 0 3cqw 0 5cqw;
        img { max-width: 30cqw; max-height: 70cqh; }
      }
    }
    figcaption {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.8cqh;
      text-align: center;
      color: var(--night-text);
      font-family: var(--serif); // a named portrait is the TV's other title card
    }
    .name { font-size: 7cqh; line-height: 1.05; font-weight: 500; }
    .line { font-size: 3.4cqh; color: var(--night-text-2); font-style: italic; font-weight: 400; }
    .portrait--beside .name { font-size: 5.5cqh; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OverlayView {
  readonly overlay = input.required<OverlayModel>();
  readonly noGrid = NO_GRID;
  readonly media = computed(() => ({ kind: 'image' as const, url: this.overlay().url }));
}
