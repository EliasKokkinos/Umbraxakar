import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { CodexStore } from './data/codex-store';
import { ThemeService } from './data/theme';
import { tierStyle } from './roster/presentation';
import { Icon } from './shell/icon';
import { injectUrl } from './shell/url';

/**
 * The frame every screen sits in, after Olympus: a sidebar with the two rooms and, on the
 * roster, the tiers as filter rows; a top bar with the breadcrumb and the theme toggle.
 */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly store = inject(CodexStore);
  protected readonly theme = inject(ThemeService);
  private readonly url = injectUrl();

  protected readonly onForge = computed(() => this.url().startsWith('/forge'));

  /** Only offer a tier filter for a tier that has somebody in it. */
  protected readonly tiers = computed(() =>
    [...this.store.tierCounts().entries()]
      .sort(([a], [b]) => a - b)
      .map(([tier, count]) => ({ tier, count, style: tierStyle(tier) })),
  );

  protected tierActive(tier: number): boolean {
    return this.store.query().tiers.has(tier);
  }
}
