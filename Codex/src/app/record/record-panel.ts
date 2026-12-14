import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CodexStore } from '../data/codex-store';
import { arcRange, cardOf, inlineHtml, tierStyle } from '../roster/presentation';
import { Icon } from '../shell/icon';

/** A paragraph of a dossier, with the inline markdown already resolved to spans. */
interface Block {
  /** A `**Heading:**` lead-in, where the paragraph has one. */
  lead?: string;
  html: string;
  dmOnly: boolean;
}

/**
 * One dossier, docked beside the roster.
 *
 * It is the child route `/npc/:id`, so the id arrives as an input and the browser's history
 * is the panel's history. Closing it navigates to the roster; Esc does the same, unless a
 * picture is open, when Esc closes the picture first.
 */
@Component({
  selector: 'app-record-panel',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './record-panel.html',
  styleUrl: './record-panel.scss',
  host: {
    class: 'drawer',
    role: 'region',
    '[attr.aria-label]': "record()?.name ?? 'Record'",
  },
})
export class RecordPanel {
  /** Bound from the route, so a dossier can be linked to directly. */
  readonly id = input.required<string>();

  protected readonly store = inject(CodexStore);
  private readonly router = inject(Router);

  private readonly body = viewChild<ElementRef<HTMLElement>>('body');
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  protected readonly record = computed(() => this.store.byId(this.id()));
  protected readonly card = computed(() => {
    const record = this.record();
    return record ? cardOf(record, [], 0) : null;
  });
  protected readonly tier = computed(() => tierStyle(this.record()?.tier ?? 6));
  protected readonly arcs = computed(() => {
    const record = this.record();
    return record ? arcRange(record) : '';
  });

  /** The Details list: other names, the dossier's own labelled facts, the role. */
  protected readonly details = computed(() => {
    const record = this.record();
    if (!record) return [];
    const aliases = record.aliases.filter((alias) => alias !== record.name);
    return [
      ...(aliases.length ? [{ label: 'Also known as', value: aliases.join(' · ') }] : []),
      ...record.meta,
      ...(record.role ? [{ label: 'Role', value: record.role }] : []),
    ];
  });

  protected readonly blocks = computed<Block[]>(() => {
    const record = this.record();
    if (!record) return [];
    return this.store.bodyOf(record).map((passage) => {
      const lead = passage.text.match(/^\*\*([^*:]+):\*\*\s*/);
      const rest = lead ? passage.text.slice(lead[0].length) : passage.text;
      return { ...(lead ? { lead: lead[1] } : {}), html: inlineHtml(rest), dmOnly: passage.dmOnly };
    });
  });

  protected readonly withheld = computed(() => {
    const record = this.record();
    return record ? this.store.hiddenIn(record) : 0;
  });

  /** Every picture of this person, primary first — one entry when there is no gallery. */
  protected readonly pictures = computed(() => {
    const npc = this.record();
    if (!npc) return [];
    if (npc.gallery?.length) return npc.gallery;
    return npc.portraitFull && npc.portrait ? [{ thumb: npc.portrait, full: npc.portraitFull }] : [];
  });

  /** The picture shown in the panel. Back to the first whenever another record opens. */
  protected readonly shown = linkedSignal({ source: this.id, computation: () => 0 });

  /**
   * The picture the lightbox is showing, by index, or null when it is closed. Held as an
   * index so the arrow keys have something to add to.
   */
  protected readonly lightbox = linkedSignal<string, number | null>({ source: this.id, computation: () => null });

  protected readonly openPicture = computed(() => {
    const i = this.lightbox();
    return i === null ? null : (this.pictures()[i] ?? null);
  });

  constructor() {
    // A new record starts at its top, and the keyboard follows it into the panel.
    effect(() => {
      this.id();
      const body = this.body()?.nativeElement;
      if (body) body.scrollTop = 0;
      setTimeout(() => this.heading()?.nativeElement.focus({ preventScroll: true }));
    });
  }

  protected open(index: number): void {
    if (this.pictures()[index]) this.lightbox.set(index);
  }

  protected closePicture(): void {
    this.lightbox.set(null);
  }

  /** Wraps, so the arrows cannot dead-end on the first or last picture. */
  protected step(by: number): void {
    const count = this.pictures().length;
    const i = this.lightbox();
    if (i === null || count < 2) return;
    const next = (i + by + count) % count;
    this.lightbox.set(next);
    this.shown.set(next);
  }

  protected close(): void {
    void this.router.navigate(['/']);
  }

  @HostListener('document:keydown', ['$event'])
  protected onKey(event: KeyboardEvent): void {
    if (this.lightbox() !== null) {
      if (event.key === 'Escape') this.closePicture();
      else if (event.key === 'ArrowRight') this.step(1);
      else if (event.key === 'ArrowLeft') this.step(-1);
      else return;
      event.preventDefault();
      return;
    }
    if (event.key !== 'Escape' || isTyping(event.target)) return;
    event.preventDefault();
    this.close();
  }
}

/** Esc in the search box clears the search; it should not also shut the record. */
function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}
