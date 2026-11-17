import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  enchanterOf,
  itemGroupOf,
  ladderTotal,
  smithOf,
  validateCatalogue,
  warrenLabel,
  type Catalogue,
  type Material,
} from './catalogue';
import { defaultCommission, describe, effectCapacity, type Commission, type Effect, type Mode } from './commission';
import { price, type Ledger } from './rules';

/**
 * The Forge: a work order pinned to the bench.
 *
 * The commission is written as one sentence whose phrases are the controls; beside it,
 * the ledger prices every roll in the DM's own arithmetic, each component on its own
 * ruled line. No dice are rolled here and nothing is recorded: the page is the answer,
 * and the Copy button hands the sentence to Discord.
 *
 * The catalogue is fetched from `forge.json` at runtime so the DM can change a number
 * without a build. It is validated on load; a catalogue that breaks the house rules
 * (a Chaos warren, a usable Chaos material) is refused, not quietly shown.
 */
@Component({
  selector: 'app-forge-screen',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './forge-screen.html',
  styleUrl: './forge-screen.scss',
})
export class ForgeScreen {
  protected readonly catalogue = signal<Catalogue | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly commission = signal<Commission | null>(null);
  protected readonly copied = signal(false);
  protected readonly showOpen = signal(false);

  protected readonly ledger = computed<Ledger | null>(() => {
    const c = this.catalogue();
    const k = this.commission();
    return c && k ? price(k, c) : null;
  });

  protected readonly sentence = computed(() => {
    const c = this.catalogue();
    const k = this.commission();
    return c && k ? describe(k, c) : '';
  });

  protected readonly capacity = computed(() => {
    const k = this.commission();
    return k ? effectCapacity(k) : 0;
  });

  protected readonly canAddEffect = computed(() => {
    const k = this.commission();
    return k !== null && k.effects.length < this.capacity();
  });

  protected readonly itemsInGroup = computed(() => {
    const c = this.catalogue();
    const k = this.commission();
    return c && k ? (itemGroupOf(c, k.itemGroupId)?.items ?? []) : [];
  });

  protected readonly metals = computed(() => this.materialsOfKind('metal'));
  protected readonly notMetals = computed(() =>
    (this.catalogue()?.materials ?? []).filter((m) => m.kind !== 'metal'),
  );

  protected readonly magicLevels = computed(() => {
    const max = this.catalogue()?.rules.maxMagic ?? 3;
    return Array.from({ length: max }, (_, i) => i + 1);
  });

  protected readonly existingOptions = computed(() => {
    const k = this.commission();
    return k ? Array.from({ length: k.magic }, (_, i) => i) : [0];
  });

  protected readonly smithBonus = computed(() => {
    const c = this.catalogue();
    const k = this.commission();
    const smith = c && k ? smithOf(c, k.smithId) : undefined;
    return smith ? ladderTotal(smith.ladder) : 0;
  });

  protected readonly enchanterBonus = computed(() => {
    const c = this.catalogue();
    const k = this.commission();
    const enchanter = c && k ? enchanterOf(c, k.enchanterId) : undefined;
    return enchanter ? ladderTotal(enchanter.ladder) : 0;
  });

  /** Everyone but the enchanter may assist. */
  protected readonly assistants = computed(() => {
    const c = this.catalogue();
    const k = this.commission();
    if (!c || !k) return [];
    const enchanterName = enchanterOf(c, k.enchanterId)?.name;
    return c.assistants.filter((a) => a.name !== enchanterName);
  });

  protected readonly warrenLabel = warrenLabel;

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const response = await fetch('forge.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      const catalogue = (await response.json()) as Catalogue;
      const problems = validateCatalogue(catalogue);
      if (problems.length) {
        this.error.set(`The catalogue breaks the house rules: ${problems.join(' ')}`);
        return;
      }
      this.catalogue.set(catalogue);
      this.commission.set(defaultCommission(catalogue));
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : String(e));
    }
  }

  private materialsOfKind(kind: Material['kind']): Material[] {
    return (this.catalogue()?.materials ?? []).filter((m) => m.kind === kind);
  }

  // ---- edits ----

  protected patch(change: Partial<Commission>): void {
    const k = this.commission();
    if (!k) return;
    const next = { ...k, ...change };
    // The magic level bounds the effects; keep the pair consistent as either moves.
    if (next.existingEffects >= next.magic) next.existingEffects = Math.max(0, next.magic - 1);
    if (next.mode === 'make') next.existingEffects = 0;
    const room = Math.max(0, next.magic - next.existingEffects);
    if (next.effects.length > room) next.effects = next.effects.slice(0, room);
    this.commission.set(next);
    this.copied.set(false);
  }

  protected value(event: Event): string {
    return (event.target as HTMLSelectElement | HTMLInputElement).value;
  }

  protected setMode(event: Event): void {
    this.patch({ mode: this.value(event) as Mode });
  }

  protected setGroup(event: Event): void {
    const c = this.catalogue();
    if (!c) return;
    const group = itemGroupOf(c, this.value(event));
    if (group) this.patch({ itemGroupId: group.id, itemName: group.items[0] });
  }

  protected setNumber(key: 'magic' | 'existingEffects', event: Event): void {
    this.patch({ [key]: Number(this.value(event)) } as Partial<Commission>);
  }

  protected setAssistant(event: Event): void {
    const id = this.value(event);
    this.patch({ assistantId: id === '' ? null : id });
  }

  protected setMaterial(index: number, event: Event): void {
    const k = this.commission();
    if (!k) return;
    const id = this.value(event);
    const materialIds = [...k.materialIds];
    if (id === '') materialIds.splice(index, 1);
    else materialIds[index] = id;
    this.patch({ materialIds });
  }

  protected addMaterial(): void {
    const k = this.commission();
    const first = this.notMetals()[0];
    if (!k || !first || k.materialIds.length >= 2) return;
    this.patch({ materialIds: [...k.materialIds, first.id] });
  }

  protected setEffect(index: number, change: Partial<Effect>): void {
    const k = this.commission();
    if (!k) return;
    const effects = k.effects.map((e, i) => (i === index ? { ...e, ...change } : e));
    this.patch({ effects });
  }

  protected addEffect(): void {
    const c = this.catalogue();
    const k = this.commission();
    if (!c || !k || !this.canAddEffect()) return;
    const forge = c.forges.find((f) => f.id === k.forgeId);
    const warrenId = forge?.warrens[0] ?? c.warrens[0].id;
    this.patch({ effects: [...k.effects, { name: '', warrenId }] });
  }

  protected removeEffect(index: number): void {
    const k = this.commission();
    if (!k) return;
    this.patch({ effects: k.effects.filter((_, i) => i !== index) });
  }

  protected toggleStudy(): void {
    const k = this.commission();
    if (!k) return;
    this.patch({ studySource: k.studySource ? '' : 'the source item', studyLegendary: k.studySource ? false : true });
  }

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.sentence());
      this.copied.set(true);
    } catch {
      this.copied.set(false);
    }
  }

  // ---- presentation ----

  /** The visible text of a phrase: the name behind an id, so the span is as wide as the words. */
  protected nameOf(list: readonly { id: string; name: string }[], id: string | null, fallback = ''): string {
    return list.find((x) => x.id === id)?.name ?? fallback;
  }

  protected groupName(): string {
    const c = this.catalogue();
    const k = this.commission();
    return c && k ? (itemGroupOf(c, k.itemGroupId)?.name ?? '') : '';
  }

  protected modeWord(mode: Mode): string {
    return mode === 'make' ? 'make' : mode === 'rework' ? 'rework' : 'take';
  }

  protected signed(n: number): string {
    return n < 0 ? `−${Math.abs(n)}` : String(n);
  }

  protected percent(p: number): string {
    return `${Math.round(p * 100)}%`;
  }

  protected words(n: number): string {
    return ['no', 'one', 'two', 'three', 'four', 'five', 'six'][n] ?? String(n);
  }

  protected capital(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
}
