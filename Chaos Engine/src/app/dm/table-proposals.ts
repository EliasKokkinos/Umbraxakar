import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TableHost } from '../data/table-sync';
import { ProposalAction } from '../engine/table-view';

/** What the players proposed from the TV's Treasury, for the DM to grant or let go. Nothing when there is none. */
@Component({
  selector: 'ce-table-proposals',
  template: `
    @for (p of pending(); track p.action) {
      <div class="proposal" role="status">
        <span class="what"><span class="from">The table proposes:</span> {{ p.label }}</span>
        <span class="detail">{{ p.blocked ?? p.detail }}</span>
        <span class="actions">
          <button type="button" class="primary" [disabled]="!!p.blocked" (click)="answer(p.action, true)">Grant</button>
          <button type="button" (click)="answer(p.action, false)">Let it go</button>
        </span>
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.4rem;
    }
    :host:empty {
      display: none;
    }
    .proposal {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 0.1rem 0.6rem;
      align-items: center;
      padding: 0.45rem 0.6rem;
      border: 1px solid var(--ce-brass);
      border-radius: var(--ce-radius);
      background: var(--ce-iron-raised);
    }
    .from {
      color: var(--ce-brass);
    }
    .detail {
      grid-column: 1;
      color: var(--ce-ash);
      font-size: var(--ce-small);
    }
    .actions {
      grid-column: 2;
      grid-row: 1 / span 2;
      display: flex;
      gap: 0.4rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TableProposals {
  private readonly host = inject(TableHost);

  protected readonly pending = computed(() => {
    const offers = this.host.view()?.ledger?.offers ?? [];
    return offers.filter((o) => this.host.proposed().includes(o.action));
  });

  protected answer(action: ProposalAction, accept: boolean): void {
    this.host.answerProposal(action, accept);
  }
}
