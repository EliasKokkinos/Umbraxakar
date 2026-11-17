import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { CodexStore } from '../data/codex-store';
import { monogram } from '../roster/filtering';
import { arcRange, statusTone, tierStyle } from '../roster/presentation';

/** A paragraph of a dossier, with the inline markdown already resolved to spans. */
interface Block {
  /** A `**Heading:**` lead-in, where the paragraph has one. */
  lead?: string;
  html: string;
  dmOnly: boolean;
}

/** `**bold**`, `*italic*` and nothing else. The dossier uses no other inline markup. */
function inlineHtml(markdown: string): string {
  return escapeHtml(markdown)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

@Component({
  selector: 'app-record-screen',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './record-screen.html',
  styleUrl: './record-screen.scss',
})
export class RecordScreen {
  /** Bound from the route, so a dossier can be linked to directly. */
  readonly id = input.required<string>();

  protected readonly store = inject(CodexStore);

  protected readonly record = computed(() => this.store.byId(this.id()));

  protected readonly tier = computed(() => tierStyle(this.record()?.tier ?? 6));
  protected readonly tone = computed(() => statusTone(this.record()?.status));
  protected readonly monogram = computed(() => monogram(this.record()?.name ?? '?'));
  protected readonly arcs = computed(() => {
    const record = this.record();
    return record ? arcRange(record) : '';
  });

  /** Other names this person answers to, beyond the heading. */
  protected readonly otherNames = computed(() => {
    const record = this.record();
    if (!record) return [];
    return record.aliases.filter((alias) => alias !== record.name);
  });

  protected readonly blocks = computed<Block[]>(() => {
    const record = this.record();
    if (!record) return [];

    return this.store.bodyOf(record).map((passage) => {
      const lead = passage.text.match(/^\*\*([^*:]+):\*\*\s*/);
      const rest = lead ? passage.text.slice(lead[0].length) : passage.text;
      return {
        ...(lead ? { lead: lead[1] } : {}),
        html: inlineHtml(rest),
        dmOnly: passage.dmOnly,
      };
    });
  });

  /**
   * The picture the lightbox is showing, by index, or null when it is closed.
   *
   * Held as an index rather than a URL so the arrow keys have something to add to. The
   * overlay is the only place a picture is ever shown at its own size: the roster card
   * is a link to this page and must stay one, or a DM hunting a name ends up opening
   * paintings instead of records.
   */
  protected readonly lightbox = signal<number | null>(null);

  /** Every picture of this person, primary first — one entry when there is no gallery. */
  protected readonly pictures = computed(() => {
    const npc = this.record();
    if (!npc) return [];
    if (npc.gallery?.length) return npc.gallery;
    return npc.portraitFull && npc.portrait
      ? [{ thumb: npc.portrait, full: npc.portraitFull }]
      : [];
  });

  protected readonly openPicture = computed(() => {
    const i = this.lightbox();
    return i === null ? null : (this.pictures()[i] ?? null);
  });

  protected open(index: number): void {
    if (this.pictures()[index]) this.lightbox.set(index);
  }

  protected close(): void {
    this.lightbox.set(null);
  }

  /** Wraps, so the arrows cannot dead-end on the first or last picture. */
  protected step(by: number): void {
    const count = this.pictures().length;
    const i = this.lightbox();
    if (i === null || count < 2) return;
    this.lightbox.set((i + by + count) % count);
  }

  @HostListener('document:keydown', ['$event'])
  protected onKey(event: KeyboardEvent): void {
    if (this.lightbox() === null) return;
    if (event.key === 'Escape') {
      this.close();
      event.preventDefault();
    } else if (event.key === 'ArrowRight') {
      this.step(1);
      event.preventDefault();
    } else if (event.key === 'ArrowLeft') {
      this.step(-1);
      event.preventDefault();
    }
  }

  protected readonly withheld = computed(() => {
    const record = this.record();
    return record ? this.store.hiddenIn(record) : 0;
  });
}
