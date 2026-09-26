import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { GameStore } from '../data/game-store';
import { BOND_RANGES, BondEffect, bondsOf, isBondsEdited } from '../engine/bonds';
import { Bond } from '../engine/seed-types';
import { bondEffects } from '../engine/views';

const range = ([lo, hi]: readonly [number, number]) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);

/**
 * The DM writes how a hero changes each group they might ride with: Power in battle, morale at
 * every turn's end, and losses. Each change is an undoable action and applies at once.
 */
@Component({
  selector: 'ce-bond-editor',
  imports: [ReactiveFormsModule],
  templateUrl: './bond-editor.html',
  styleUrl: './bond-editor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BondEditor {
  private readonly store = inject(GameStore);
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly heroId = input.required<string>();
  readonly selectResource = output<string>();

  protected readonly effects: { key: BondEffect; label: string; values: number[] }[] = [
    { key: 'power', label: 'Power', values: range(BOND_RANGES.power) },
    { key: 'morale', label: 'Morale a turn', values: range(BOND_RANGES.morale) },
    { key: 'losses', label: 'Losses', values: range(BOND_RANGES.losses) },
  ];
  protected readonly signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

  protected readonly rows = computed(() => {
    const s = this.store.state()!;
    const hero = s.resources.find((r) => r.id === this.heroId());
    return bondsOf(s, this.heroId(), this.store.rules).map((b) => {
      const g = s.resources.find((r) => r.id === b.groupId);
      return {
        ...b,
        name: g?.name ?? b.groupId,
        locked: !!g?.locked,
        together: hero?.attachedTo === b.groupId,
        summary: bondEffects(b),
      };
    });
  });

  protected readonly edited = computed(() => isBondsEdited(this.store.state()!, this.heroId()));

  /** Groups they have no bond with yet. */
  protected readonly choices = computed(() => {
    const bonded = new Set(this.rows().map((r) => r.groupId));
    return this.store
      .state()!
      .resources.filter((r) => r.kind === 'group' && !bonded.has(r.id))
      .map((r) => ({ id: r.id, name: r.locked ? `${r.name} (not yet in play)` : r.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  protected readonly form = this.fb.group({
    groupId: this.fb.control('', Validators.required),
    power: this.fb.control(0),
    morale: this.fb.control(0),
    losses: this.fb.control(0),
    reason: this.fb.control('', [Validators.required, Validators.pattern(/\S/)]),
  });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  private readonly status = toSignal(this.form.statusChanges, { initialValue: this.form.status });
  /** Whom and why are given, and it changes something. */
  protected readonly canAdd = computed(() => {
    const v = { ...this.form.getRawValue(), ...this.value() };
    return this.status() === 'VALID' && (Number(v.power) !== 0 || Number(v.morale) !== 0 || Number(v.losses) !== 0);
  });

  protected change(row: Bond, effect: BondEffect | 'reason', raw: string): void {
    const next: Bond = { groupId: row.groupId, power: row.power, morale: row.morale, losses: row.losses, reason: row.reason };
    if (effect === 'reason') {
      if (raw.trim() === row.reason) return;
      next.reason = raw;
    } else {
      next[effect] = Number(raw);
      if (next[effect] === row[effect]) return;
    }
    this.store.setBond(this.heroId(), next);
  }

  protected remove(groupId: string): void {
    this.store.removeBond(this.heroId(), groupId);
  }

  protected add(): void {
    if (!this.canAdd()) return;
    const v = this.form.getRawValue();
    const bond: Bond = { groupId: v.groupId, power: Number(v.power), morale: Number(v.morale), losses: Number(v.losses), reason: v.reason };
    if (this.store.setBond(this.heroId(), bond)) this.form.reset({ groupId: '', power: 0, morale: 0, losses: 0, reason: '' });
  }

  protected reset(): void {
    this.store.resetBonds(this.heroId());
  }
}
