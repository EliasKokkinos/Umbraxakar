import { ChangeDetectionStrategy, Component, ElementRef, HostListener, computed, effect, inject, input, linkedSignal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { AbilityEntry, ItemEntry, PlayerEntry } from '../archive/ledger';
import { LedgerStore } from '../data/ledger-store';
import { Icon } from '../shell/icon';
import { SPECS, type Page } from './filtering';
import { type Detail, abilityDetail, itemDetail, playerDetail } from './presentation';

/**
 * One character, item or ability, docked beside its page.
 *
 * The child route `/<page>/:id`, as the NPC record is `/npc/:id`: the id and the page arrive
 * as inputs, the browser's history is the panel's history, closing navigates to the page and
 * Esc does the same unless the reader is typing.
 */
@Component({
  selector: 'app-ledger-panel',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ledger-panel.html',
  styleUrl: './ledger-panel.scss',
  host: {
    class: 'drawer',
    role: 'region',
    '[attr.aria-label]': "detail()?.title ?? 'Record'",
  },
})
export class LedgerPanel {
  readonly id = input.required<string>();
  readonly page = input.required<Page>();

  protected readonly store = inject(LedgerStore);
  private readonly router = inject(Router);

  private readonly body = viewChild<ElementRef<HTMLElement>>('body');
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  private readonly picture = viewChild<ElementRef<HTMLElement>>('picture');
  private readonly lightboxClose = viewChild<ElementRef<HTMLElement>>('lightboxClose');

  protected readonly title = computed(() => SPECS[this.page()].title);

  /** The character's picture at its own size. Shut again whenever another record opens. */
  protected readonly pictureOpen = linkedSignal({ source: () => `${this.page()}/${this.id()}`, computation: () => false });

  protected readonly detail = computed<Detail | null>(() => {
    const page = this.page();
    const id = this.id();
    const record = this.store.recordsOf(page).find((r) => r.id === id);
    if (!record) return null;
    const links = this.store.links;
    if (page === 'company') return playerDetail(record as PlayerEntry, links);
    if (page === 'items') {
      const item = record as ItemEntry;
      return itemDetail(item, links, this.store.playerName(item.holder?.id));
    }
    return abilityDetail(record as AbilityEntry, links);
  });

  constructor() {
    // A new record starts at its top, and the keyboard follows it into the panel.
    effect(() => {
      this.id();
      this.page();
      const body = this.body()?.nativeElement;
      if (body) body.scrollTop = 0;
      setTimeout(() => this.heading()?.nativeElement.focus({ preventScroll: true }));
    });
    effect(() => {
      if (this.pictureOpen()) setTimeout(() => this.lightboxClose()?.nativeElement.focus({ preventScroll: true }));
    });
  }

  protected closePicture(): void {
    this.pictureOpen.set(false);
    // Back to the picture that opened it, so the keyboard does not lose its place.
    setTimeout(() => this.picture()?.nativeElement.focus({ preventScroll: true }));
  }

  protected close(): void {
    void this.router.navigate([`/${this.page()}`]);
  }

  @HostListener('document:keydown', ['$event'])
  protected onKey(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    // The picture closes first, then the record.
    if (this.pictureOpen()) {
      event.preventDefault();
      this.closePicture();
      return;
    }
    if (isTyping(event.target)) return;
    event.preventDefault();
    this.close();
  }
}

/** Esc in the search box clears the search; it should not also shut the record. */
function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}
