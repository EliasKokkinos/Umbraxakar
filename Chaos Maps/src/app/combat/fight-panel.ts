import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BestiaryStore } from '../data/bestiary-store';
import { FightStore } from '../data/fight-store';
import { Combatant, FIGHT_LIMITS, TurnRow } from '../dice/fight';
import { Monster, signed } from '../dice/monster';
import { Icon } from '../shared/icon';

/**
 * The fight: who is in it and the turn order. Monsters are added from the bestiary, any
 * number at a time, before or during the fight; the party by name, with their initiative typed
 * in as the players call it. Clicking a creature opens its card.
 */
@Component({
  selector: 'app-fight-panel',
  imports: [Icon, RouterLink],
  templateUrl: './fight-panel.html',
  styleUrl: './fight-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FightPanel {
  readonly fights = inject(FightStore);
  readonly bestiary = inject(BestiaryStore);

  readonly signed = signed;
  readonly perAdd = FIGHT_LIMITS.perAdd;

  readonly chosen = signal<string>('');
  readonly count = signal(1);
  readonly shared = signal(true);
  readonly confirmEnd = signal(false);
  readonly openGroups = signal<ReadonlySet<string>>(new Set());

  readonly monster = computed<Monster | null>(() => this.bestiary.byId(this.chosen()) ?? this.bestiary.sorted().at(0) ?? null);
  readonly partyIn = computed(() => this.fights.fight().combatants.some((c) => c.kind === 'pc'));
  readonly waiting = computed(() => this.fights.fight().combatants.filter((c) => c.initiative === null).length);
  readonly f = this.fights.fight;

  add(box: HTMLInputElement): void {
    const m = this.monster();
    if (!m) return;
    this.setCount(box);
    this.fights.add(m, this.count(), this.shared());
    // The box is not bound back from the signal, so it is reset by hand.
    box.value = '1';
    this.count.set(1);
  }

  setCount(box: HTMLInputElement): void {
    const n = Number(box.value);
    this.count.set(Number.isFinite(n) ? Math.max(1, Math.min(this.perAdd, Math.round(n))) : 1);
  }

  setInitiative(row: TurnRow, event: Event): void {
    const raw = (event.target as HTMLInputElement).value.trim();
    const n = Number(raw);
    this.fights.setInitiative(row.members[0].id, raw === '' || !Number.isFinite(n) ? null : Math.round(n));
  }

  pick(c: Combatant): void {
    this.fights.picked.set(c.id);
  }

  standing(row: TurnRow): number {
    return row.members.filter((m) => !m.down).length;
  }

  isOpen(row: TurnRow): boolean {
    return this.openGroups().has(row.key);
  }

  toggleGroup(row: TurnRow): void {
    this.openGroups.update((s) => {
      const next = new Set(s);
      if (next.has(row.key)) next.delete(row.key);
      else next.add(row.key);
      return next;
    });
  }

  end(): void {
    this.fights.end();
    this.confirmEnd.set(false);
  }
}
