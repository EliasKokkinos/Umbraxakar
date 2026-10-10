import { ChangeDetectionStrategy, Component, OnDestroy, signal } from '@angular/core';
import { DEFAULT_GRID, GridSpec } from '../grid/grid';
import { ControlMessage, PresentSync, readGrid } from '../data/sync';
import { MapStage, StageMedia } from '../shared/map-stage';

/**
 * The TV.
 *
 * It shows a map and a grid, and nothing else. No controls, no filename, no cursor, no
 * dialog. It boots no session of its own and holds no state it could lose: it announces
 * itself on the channel and renders whatever the control window hands it.
 *
 * If the control window is closed and reopened, this screen is re-sent everything — so
 * it needs no reload, and a mid-session refresh of either window recovers on its own.
 */
@Component({
  selector: 'app-present-screen',
  imports: [MapStage],
  templateUrl: './present-screen.html',
  styleUrl: './present-screen.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PresentScreen implements OnDestroy {
  readonly media = signal<StageMedia | null>(null);
  readonly spec = signal<GridSpec>(DEFAULT_GRID);
  readonly blackout = signal(false);

  private readonly sync = new PresentSync((message) => this.apply(message));

  private apply(message: ControlMessage): void {
    switch (message.type) {
      case 'show': {
        // Release the previous map before replacing it; an object URL pins the whole file
        // in memory, and these files run to hundreds of megabytes.
        this.release();
        if (message.map) {
          this.media.set({ kind: message.map.kind, url: URL.createObjectURL(message.map.file) });
        }
        break;
      }
      case 'grid':
        this.spec.set(readGrid(message.spec));
        break;
      case 'blackout':
        this.blackout.set(message.on === true);
        break;
    }
  }

  private release(): void {
    const current = this.media();
    if (current) URL.revokeObjectURL(current.url);
    this.media.set(null);
  }

  ngOnDestroy(): void {
    this.release();
    this.sync.close();
  }
}
