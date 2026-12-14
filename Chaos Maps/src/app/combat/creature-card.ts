import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FightStore } from '../data/fight-store';
import { actionChips } from '../dice/describe';
import { ABILITIES, ABILITY_NAMES, MonsterAction, SECTION_ORDER, SECTION_TITLES, rollable, saveBonus, signed } from '../dice/monster';
import { Icon } from '../shared/icon';
import { Roller } from './roller';

/**
 * The open creature: its numbers, its saves and skills to roll, and every action as a button
 * with its dice set. The first nine rolling actions answer the number keys.
 */
@Component({
  selector: 'app-creature-card',
  imports: [Icon, RouterLink],
  templateUrl: './creature-card.html',
  styleUrl: './creature-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreatureCard {
  readonly fights = inject(FightStore);
  readonly roller = inject(Roller);

  readonly abilities = ABILITIES;
  readonly abilityNames = ABILITY_NAMES;
  readonly titles = SECTION_TITLES;
  readonly signed = signed;
  readonly saveBonus = saveBonus;

  readonly shown = this.fights.shown;

  /** How many of its group are standing, or 0 when it has none. */
  readonly groupSize = computed(() => {
    const c = this.shown()?.combatant;
    if (!c?.group) return 0;
    return this.fights.fight().combatants.filter((x) => x.group === c.group && !x.down).length;
  });

  readonly sections = computed(() => {
    const m = this.shown()?.monster;
    if (!m) return [];
    const keyed = this.roller.keyed();
    return SECTION_ORDER.map((section) => ({
      section,
      actions: m.actions
        .filter((a) => a.section === section)
        .map((a) => ({ action: a, rolls: rollable(a), key: keyed.indexOf(a) < 9 && keyed.indexOf(a) >= 0 ? keyed.indexOf(a) + 1 : null })),
    })).filter((g) => g.actions.length);
  });

  chips(a: MonsterAction): string[] {
    const m = this.shown()?.monster;
    return m ? actionChips(m, a) : [];
  }

  roll(a: MonsterAction): void {
    this.roller.action(a, this.roller.forAll() && this.groupSize() > 1);
  }

  hasRecharge(a: MonsterAction): boolean {
    return /^\d/.test(a.recharge);
  }
}
