import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { newId } from '../data/session';
import { actionChips, readSkillsText, skillsText } from '../dice/describe';
import {
  ABILITIES,
  ABILITY_NAMES,
  Ability,
  ActionSection,
  Monster,
  MonsterAction,
  SECTION_ORDER,
  SECTION_TITLES,
  blankAction,
  modifier,
  rollable,
  saveBonus,
  signed,
} from '../dice/monster';
import { cryptoRng, parseFormula } from '../dice/notation';
import { rollAction, summary } from '../dice/rolls';
import { Icon } from '../shared/icon';

const rng = cryptoRng();

/**
 * One monster, every field editable. Each edit is handed up whole as a new monster, which the
 * store reads back before it keeps it, so nothing typed here can leave a broken stat block.
 * Text fields commit on change (blur or Enter), not per keystroke.
 */
@Component({
  selector: 'app-monster-editor',
  imports: [Icon],
  templateUrl: './monster-editor.html',
  styleUrl: './monster-editor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MonsterEditor {
  readonly monster = input.required<Monster>();
  readonly changed = output<Monster>();
  readonly duplicate = output<void>();
  readonly deleted = output<void>();

  readonly abilities = ABILITIES;
  readonly abilityNames = ABILITY_NAMES;
  readonly sectionOrder = SECTION_ORDER;
  readonly sectionTitles = SECTION_TITLES;
  readonly modifier = modifier;
  readonly signed = signed;
  readonly saveBonus = saveBonus;
  readonly rollable = rollable;
  readonly skillsText = skillsText;

  /** The action open for editing. */
  readonly open = signal<string | null>(null);
  readonly confirmDelete = signal(false);
  /** A rejected damage formula, by `actionId:index`. */
  readonly errors = signal<Record<string, string>>({});
  /** The last test roll of an action, for checking the dice. */
  readonly tried = signal<Record<string, string>>({});

  readonly sections = computed(() => {
    const m = this.monster();
    return SECTION_ORDER.map((section) => ({ section, actions: m.actions.filter((a) => a.section === section) })).filter((g) => g.actions.length);
  });

  readonly attacks = computed(() => this.monster().actions.filter((a) => !a.multi.length && rollable(a)));

  hasOtherAttack(id: string): boolean {
    return this.attacks().some((a) => a.id !== id);
  }

  chips(action: MonsterAction): string[] {
    return actionChips(this.monster(), action);
  }

  // ---- the monster ----

  set<K extends keyof Monster>(key: K, value: Monster[K]): void {
    this.changed.emit({ ...this.monster(), [key]: value });
  }

  text(key: 'name' | 'meta' | 'ac' | 'hp' | 'speed' | 'cr' | 'notes', event: Event): void {
    this.set(key, (event.target as HTMLInputElement).value);
  }

  number(event: Event): number | null {
    const raw = (event.target as HTMLInputElement).value.trim().replace('−', '-');
    if (raw === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.round(n) : null;
  }

  setInitiative(event: Event): void {
    this.set('initiative', this.number(event) ?? modifier(this.monster().abilities.dex));
  }

  setScore(ability: Ability, event: Event): void {
    const n = this.number(event);
    if (n === null) return;
    this.set('abilities', { ...this.monster().abilities, [ability]: n });
  }

  setSave(ability: Ability, event: Event): void {
    const n = this.number(event);
    const saves = { ...this.monster().saves };
    if (n === null) delete saves[ability];
    else saves[ability] = n;
    this.set('saves', saves);
  }

  setSkills(event: Event): void {
    this.set('skills', readSkillsText((event.target as HTMLInputElement).value));
  }

  // ---- actions ----

  private editAction(id: string, edit: (a: MonsterAction) => MonsterAction): void {
    this.set(
      'actions',
      this.monster().actions.map((a) => (a.id === id ? edit(a) : a)),
    );
  }

  addAction(section: ActionSection): void {
    const a = { ...blankAction(newId(), section), name: section === 'action' ? 'New attack' : 'New action' };
    this.set('actions', [...this.monster().actions, a]);
    this.open.set(a.id);
  }

  removeAction(id: string): void {
    // A multiattack that pointed at it forgets it.
    this.set(
      'actions',
      this.monster()
        .actions.filter((a) => a.id !== id)
        .map((a) => ({ ...a, multi: a.multi.filter((r) => r.action !== id) })),
    );
  }

  moveAction(id: string, delta: -1 | 1): void {
    const all = [...this.monster().actions];
    const i = all.findIndex((a) => a.id === id);
    const section = all[i].section;
    let j = i + delta;
    while (j >= 0 && j < all.length && all[j].section !== section) j += delta;
    if (j < 0 || j >= all.length) return;
    [all[i], all[j]] = [all[j], all[i]];
    this.set('actions', all);
  }

  actionText(id: string, key: 'name' | 'text' | 'recharge' | 'uses', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.editAction(id, (a) => ({ ...a, [key]: value }));
  }

  actionSection(id: string, event: Event): void {
    const section = (event.target as HTMLSelectElement).value as ActionSection;
    this.editAction(id, (a) => ({ ...a, section }));
  }

  actionAttack(id: string, event: Event): void {
    const attack = this.number(event);
    this.editAction(id, (a) => ({ ...a, attack }));
  }

  damageFormula(id: string, index: number, event: Event): void {
    const formula = (event.target as HTMLInputElement).value.trim();
    const key = `${id}:${index}`;
    const parsed = parseFormula(formula);
    if (!parsed.ok) {
      this.errors.update((e) => ({ ...e, [key]: parsed.error }));
      return;
    }
    this.errors.update(({ [key]: _, ...rest }) => rest);
    this.editAction(id, (a) => ({ ...a, damage: a.damage.map((d, i) => (i === index ? { ...d, formula } : d)) }));
  }

  damageType(id: string, index: number, event: Event): void {
    const type = (event.target as HTMLInputElement).value.trim().toLowerCase();
    this.editAction(id, (a) => ({ ...a, damage: a.damage.map((d, i) => (i === index ? { ...d, type } : d)) }));
  }

  addDamage(id: string): void {
    this.editAction(id, (a) => ({ ...a, damage: [...a.damage, { formula: '1d6', type: '' }] }));
  }

  removeDamage(id: string, index: number): void {
    this.errors.update(({ [`${id}:${index}`]: _, ...rest }) => rest);
    this.editAction(id, (a) => ({ ...a, damage: a.damage.filter((_, i) => i !== index) }));
  }

  saveAbility(id: string, event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.editAction(id, (a) => ({
      ...a,
      save: value ? { dc: a.save?.dc ?? 13, ability: value as Ability, half: a.save?.half ?? a.damage.length > 0 } : null,
    }));
  }

  saveDc(id: string, event: Event): void {
    const dc = this.number(event);
    if (dc === null) return;
    this.editAction(id, (a) => (a.save ? { ...a, save: { ...a.save, dc } } : a));
  }

  saveHalf(id: string, event: Event): void {
    const half = (event.target as HTMLInputElement).checked;
    this.editAction(id, (a) => (a.save ? { ...a, save: { ...a.save, half } } : a));
  }

  multiTarget(id: string, index: number, event: Event): void {
    const action = (event.target as HTMLSelectElement).value;
    this.editAction(id, (a) => ({ ...a, multi: a.multi.map((r, i) => (i === index ? { ...r, action } : r)) }));
  }

  multiCount(id: string, index: number, event: Event): void {
    const count = Math.min(10, Math.max(1, this.number(event) ?? 1));
    this.editAction(id, (a) => ({ ...a, multi: a.multi.map((r, i) => (i === index ? { ...r, count } : r)) }));
  }

  addMulti(id: string): void {
    const first = this.attacks().find((a) => a.id !== id);
    if (!first) return;
    this.editAction(id, (a) => ({ ...a, multi: [...a.multi, { action: first.id, count: 1 }] }));
  }

  removeMulti(id: string, index: number): void {
    this.editAction(id, (a) => ({ ...a, multi: a.multi.filter((_, i) => i !== index) }));
  }

  /** Roll it here, to check the dice before game night. Never reaches the TV. */
  tryAction(action: MonsterAction): void {
    const record = rollAction(this.monster(), action, [], { rng, id: 'try', at: Date.now() });
    const line = record.rows.map((r) => (r.who ? `${r.who}: ` : '') + summary(r)).join(' / ');
    this.tried.update((t) => ({ ...t, [action.id]: line + (record.note ? ` · ${record.note}` : '') }));
  }

  toggle(id: string): void {
    this.open.update((o) => (o === id ? null : id));
  }
}
