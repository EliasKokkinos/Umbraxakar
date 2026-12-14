import { Injectable, computed, inject, signal } from '@angular/core';
import { FightStore } from '../data/fight-store';
import { newId } from '../data/session';
import { ControlMessage, presentDice } from '../data/sync';
import { ABILITY_NAMES, Ability, MonsterAction, SECTION_ORDER, rollable } from '../dice/monster';
import { RollRecord, rollAction, rollCheck, rollSave, rollTyped } from '../dice/rolls';
import { DiceThrow } from '../shared/dice-stage';

/** About how long the TV keeps a roll: the throw, then the totals' twelve seconds. */
const TV_DICE_MS = 16_000;

/**
 * Every roll in a fight goes through here: rolled first (with the crypto dice), logged, thrown
 * on the laptop, and sent to the TV only when the DM asks, for that roll or for all of them.
 *
 * What the TV gets is built by `presentDice` alone. Who rolled and what stays on the laptop
 * unless "Show who and what" is ticked for that send, and the tick clears after every send,
 * as the portrait's name does.
 */
@Injectable({ providedIn: 'root' })
export class Roller {
  private readonly fight = inject(FightStore);
  private post: (message: ControlMessage) => void = () => {};
  private throws = 0;
  private tvTimer: ReturnType<typeof setTimeout> | undefined;

  /** The throw on the laptop's tray. */
  readonly laptop = signal<DiceThrow | null>(null);
  /** The record the laptop is showing; the newest unless the DM opened an older one. */
  readonly shownId = signal<string | null>(null);
  readonly shown = computed(() => {
    const log = this.fight.log();
    return log.find((r) => r.id === this.shownId()) ?? log[0] ?? null;
  });
  /** The roll that is on the TV now, if any. */
  readonly onTv = signal<string | null>(null);
  /** Roll for every standing member of the open creature's group. Kept across turns. */
  readonly forAll = signal(false);
  /** For the next send to the TV only. */
  readonly showTitle = signal(false);
  readonly error = signal<string | null>(null);

  /** The open card's actions that roll, in the order the number keys reach them. */
  readonly keyed = computed<MonsterAction[]>(() => {
    const m = this.fight.shown()?.monster;
    if (!m) return [];
    return SECTION_ORDER.flatMap((s) => m.actions.filter((a) => a.section === s && rollable(a)));
  });

  /** The control screen hands over its channel to the TV. */
  connect(post: (message: ControlMessage) => void): void {
    this.post = post;
  }

  private options() {
    return { rng: this.fight.rng, mode: this.fight.mode(), vsAc: this.fight.vsAc(), id: newId(), at: Date.now() };
  }

  private keep(record: RollRecord): void {
    this.error.set(null);
    this.fight.record(record);
    this.shownId.set(record.id);
    const id = ++this.throws;
    this.laptop.set({ id, dice: presentDice(record, id).dice });
    if (this.fight.prefs().open) this.toTv(record);
  }

  /** An action for the open card: the one creature, or every standing member of its group. */
  action(action: MonsterAction, forAll: boolean): void {
    const shown = this.fight.shown();
    if (!shown?.monster) return;
    const group = shown.combatant.group;
    const actors = forAll && group ? this.fight.fight().combatants.filter((c) => c.group === group && !c.down) : [shown.combatant];
    this.keep(rollAction(shown.monster, action, actors.map((c) => ({ label: c.name })), this.options()));
  }

  /** The nth action by number key. */
  actionAt(index: number): void {
    const a = this.keyed()[index];
    if (a) this.action(a, this.forAll());
  }

  save(ability: Ability): void {
    const shown = this.fight.shown();
    if (shown?.monster) this.keep(rollSave(shown.monster, ability, shown.combatant.name, this.options()));
  }

  check(name: string, bonus: number): void {
    const shown = this.fight.shown();
    if (shown) this.keep(rollCheck(`${shown.combatant.name} · ${name}`, name, bonus, this.options()));
  }

  /** "Recharge 5–6": a d6, and whether it came back. */
  recharge(action: MonsterAction): void {
    const shown = this.fight.shown();
    const m = /^(\d)/.exec(action.recharge);
    if (!shown || !m) return;
    const record = rollTyped('1d6', { ...this.options(), mode: 'normal' });
    if ('error' in record) return;
    const value = record.rows[0].parts[0].roll.total;
    record.title = `${shown.combatant.name} · ${action.name}, recharge ${action.recharge}`;
    record.note = value >= Number(m[1]) ? 'Recharged' : 'Not yet';
    this.keep(record);
  }

  /** Typed notation, or a die button. */
  typed(text: string): boolean {
    const record = rollTyped(text, this.options());
    if ('error' in record) {
      this.error.set(record.error);
      return false;
    }
    this.keep(record);
    return true;
  }

  /** Send a logged roll to the TV: the dice and the totals, the names only if ticked. */
  toTv(record: RollRecord | null = this.shown()): void {
    if (!record) return;
    const id = ++this.throws;
    this.post({ type: 'dice', dice: presentDice(record, id, { title: this.showTitle() }) });
    this.showTitle.set(false);
    this.onTv.set(record.id);
    // The TV takes the dice away by itself a while after they land.
    clearTimeout(this.tvTimer);
    this.tvTimer = setTimeout(() => this.onTv.set(null), TV_DICE_MS);
  }

  clearTv(): void {
    if (!this.onTv()) return;
    clearTimeout(this.tvTimer);
    this.post({ type: 'dice', dice: null });
    this.onTv.set(null);
  }

  /** A save named in full, for the card's buttons. */
  readonly abilityNames = ABILITY_NAMES;
}
