import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import {
  enchanterOf,
  forgeOf,
  itemGroupOf,
  ladderTotal,
  smithOf,
  validateCatalogue,
  warrenLabel,
  type Catalogue,
  type Material,
} from './catalogue';
import { defaultCommission, describe, effectCapacity, type Commission, type Effect, type Mode } from './commission';
import { Icon } from '../shell/icon';
import { dieFaces, price, rollName, type Band, type Face, type Ledger, type Line, type Step, type StepKind } from './rules';

/** A band's colour: the top in ink, partial takes in amber, the bare magic in grey, the floor in red. Never green: green is the hand. */
type Tone = 'top' | 'part' | 'part-low' | 'hold' | 'fail';

/** A step as its receipt shows it: the engine's step plus what the page says about it. */
interface Receipt {
  step: Step;
  noun: string;
  name: string;
  who: string;
  tones: Tone[];
  faces: Face[];
  /** `grid-template-columns` for the die: equal faces, or each as wide as it is likely. */
  columns: string;
}

/**
 * The Forge: a work order pinned to the bench.
 *
 * The order is a labelled form on the left, so every choice is visible at once; the
 * commission sentence is the output, ready to Copy into Discord. Each roll gets its own
 * receipt, read top-down in order of importance: the DC, the chance, the d20 laid out
 * face by face, the bands with the chance of each, and only then the sum that produced
 * the DC. No dice are rolled here and nothing is recorded: the page is the answer.
 *
 * The catalogue is fetched from `forge.json` at runtime so the DM can change a number
 * without a build. It is validated on load; a catalogue that breaks the house rules
 * (a Chaos warren, a usable Chaos material) is refused, not quietly shown.
 */
@Component({
  selector: 'app-forge-screen',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './forge-screen.html',
  styleUrl: './forge-screen.scss',
})
export class ForgeScreen {
  protected readonly catalogue = signal<Catalogue | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly commission = signal<Commission | null>(null);
  /** Whether the order begins with a study. Kept apart from the source's name, so clearing the name does not drop the step. */
  protected readonly studying = signal(false);
  protected readonly copied = signal(false);
  protected readonly copyStatus = signal('');
  protected readonly showOpen = signal(false);
  /** The rolls whose DC moved with the last edit, so their numbers flash once. */
  protected readonly moved = signal<ReadonlySet<StepKind>>(new Set());

  /** The commission as priced: the study named, or dropped, by the toggle. */
  private readonly effective = computed<Commission | null>(() => {
    const k = this.commission();
    if (!k) return null;
    return this.studying()
      ? { ...k, studySource: k.studySource.trim() || 'the source item' }
      : { ...k, studySource: '', studyLegendary: false };
  });

  protected readonly ledger = computed<Ledger | null>(() => {
    const c = this.catalogue();
    const k = this.effective();
    return c && k ? price(k, c) : null;
  });

  protected readonly sentence = computed(() => {
    const c = this.catalogue();
    const k = this.effective();
    return c && k ? describe(k, c) : '';
  });

  protected readonly receipts = computed<Receipt[]>(() => {
    const c = this.catalogue();
    const k = this.effective();
    const l = this.ledger();
    if (!c || !k || !l) return [];
    return l.steps.map((step) => {
      const faces = dieFaces(step);
      return {
        step,
        noun: step.kind === 'study' ? 'Study' : step.kind === 'smith' ? 'Smith' : 'Enchant',
        name: stepName(step, k),
        who: stepWho(step, k, c),
        tones: step.bands.map((_, i) => tone(step, i)),
        faces,
        columns: step.roll.advantage
          ? faces.map((f) => `${2 * f.face - 1}fr`).join(' ')
          : 'repeat(20, minmax(0, 1fr))',
      };
    });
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

  protected readonly metals = computed(() => (this.catalogue()?.materials ?? []).filter((m) => m.kind === 'metal'));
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

  /** One pip per downtime action: used, free, or over the downtime. */
  protected readonly pips = computed(() => {
    const l = this.ledger();
    if (!l) return [];
    return Array.from({ length: Math.max(l.actions, l.actionsAvailable) }, (_, i) =>
      i < l.actions ? (i < l.actionsAvailable ? 'used' : 'over') : 'free',
    );
  });

  /** One pip per effect slot: already on the piece, taken by this order, or open. */
  protected readonly slots = computed(() => {
    const k = this.commission();
    if (!k) return [];
    return [
      ...Array.from({ length: k.existingEffects }, () => 'old'),
      ...Array.from({ length: this.capacity() }, (_, i) => (i < k.effects.length ? 'full' : 'open')),
    ];
  });

  protected readonly warrenLabel = warrenLabel;
  protected readonly rollName = rollName;
  protected readonly bonusOf = ladderTotal;

  protected readonly modes: readonly { mode: Mode; label: string }[] = [
    { mode: 'make', label: 'Make new' },
    { mode: 'rework', label: 'Rework a piece' },
    { mode: 'enchant', label: 'Enchant only' },
  ];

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

  // ---- edits ----

  /** Every edit lands here, so the DCs that moved can be found by comparing before and after. */
  private commit(next: Commission, studying = this.studying()): void {
    const before = new Map((this.ledger()?.steps ?? []).map((s) => [s.kind, s.dc]));
    this.commission.set(next);
    this.studying.set(studying);
    const moved = new Set<StepKind>();
    for (const s of this.ledger()?.steps ?? []) {
      const was = before.get(s.kind);
      if (was !== undefined && was !== s.dc) moved.add(s.kind);
    }
    this.moved.set(moved);
    this.copied.set(false);
    this.copyStatus.set('');
  }

  protected patch(change: Partial<Commission>): void {
    const k = this.commission();
    if (!k) return;
    const next = { ...k, ...change };
    // The magic level bounds the effects; keep the pair consistent as either moves.
    if (next.existingEffects >= next.magic) next.existingEffects = Math.max(0, next.magic - 1);
    if (next.mode === 'make') next.existingEffects = 0;
    const room = Math.max(0, next.magic - next.existingEffects);
    if (next.effects.length > room) next.effects = next.effects.slice(0, room);
    this.commit(next);
  }

  protected value(event: Event): string {
    return (event.target as HTMLSelectElement | HTMLInputElement).value;
  }

  protected setMode(mode: Mode): void {
    this.patch({ mode });
  }

  protected setGroup(event: Event): void {
    const c = this.catalogue();
    if (!c) return;
    const group = itemGroupOf(c, this.value(event));
    if (group) this.patch({ itemGroupId: group.id, itemName: group.items[0] });
  }

  protected setEnchanter(event: Event): void {
    const c = this.catalogue();
    const k = this.commission();
    if (!c || !k) return;
    const id = this.value(event);
    const name = enchanterOf(c, id)?.name;
    // The enchanter cannot also assist.
    const assistant = c.assistants.find((a) => a.id === k.assistantId);
    this.patch({ enchanterId: id, assistantId: assistant && assistant.name === name ? null : k.assistantId });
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

  protected setEffect(index: number, change: Partial<Effect>): void {
    const k = this.commission();
    if (!k) return;
    this.patch({ effects: k.effects.map((e, i) => (i === index ? { ...e, ...change } : e)) });
  }

  protected addEffect(): void {
    const c = this.catalogue();
    const k = this.commission();
    if (!c || !k || !this.canAddEffect()) return;
    const forge = forgeOf(c, k.forgeId);
    const warrenId = forge?.warrens[0] ?? c.warrens[0].id;
    this.patch({ effects: [...k.effects, { name: '', warrenId }] });
    // Put the cursor where the new effect is named.
    const index = k.effects.length;
    setTimeout(() => document.getElementById(`effect-name-${index}`)?.focus());
  }

  protected removeEffect(index: number): void {
    const k = this.commission();
    if (!k) return;
    this.patch({ effects: k.effects.filter((_, i) => i !== index) });
  }

  protected setStudying(event: Event): void {
    const k = this.commission();
    if (!k) return;
    const on = (event.target as HTMLInputElement).checked;
    // A study is most often of a legendary piece; start there, as the old toggle did.
    this.commit({ ...k, studyLegendary: on ? true : k.studyLegendary }, on);
  }

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.sentence());
      this.copied.set(true);
      this.copyStatus.set('Copied the commission to the clipboard.');
    } catch {
      this.copied.set(false);
      this.copyStatus.set('The clipboard is not available here. Select the commission text to copy it.');
    }
  }

  // ---- presentation ----

  /** A forge as its button names it: "Castle Forge", without the article the sentence needs. */
  protected forgeName(name: string): string {
    return capital(name.replace(/^the /, ''));
  }

  protected materialLabel(m: Material): string {
    return m.usable ? m.name : `${m.name} (refused)`;
  }

  /** The favour or surcharge an effect's warren carries, read off the enchant step. */
  protected effectFavour(index: number): Line | undefined {
    return this.ledger()
      ?.steps.find((s) => s.kind === 'enchant')
      ?.lines.find((l) => l.kind === 'favour' && l.effect === index);
  }

  /** Bring a roll's receipt into view and give it focus, from the summary or the phone's dock. */
  protected jump(kind: StepKind): void {
    const el = document.getElementById(`roll-${kind}`);
    if (!el) return;
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    el.focus({ preventScroll: true });
  }

  /** The die's scale: a few faces numbered, so the strip can be read without counting. */
  protected tick(face: number, advantage: boolean): string {
    const shown = advantage ? [1, 10, 15, 20] : [1, 5, 10, 15, 20];
    return shown.includes(face) ? String(face) : '';
  }

  protected needs(step: Step): string {
    return step.roll.needs >= 20 ? 'needs a natural 20' : `needs ${step.roll.needs} or more on the d20`;
  }

  protected bandDc(band: Band): string {
    return band.floor ? `≤ ${band.dc}` : String(band.dc);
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
    return capital(s);
  }
}

function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function stepName(step: Step, k: Commission): string {
  if (step.kind === 'study') return `Study ${k.studySource.trim()}`;
  if (step.kind === 'smith') return `${k.mode === 'rework' ? 'Rework' : 'Make'} the ${k.itemName}`;
  return `Enchant to Magic +${k.magic}`;
}

function stepWho(step: Step, k: Commission, c: Catalogue): string {
  if (step.kind === 'smith') return `${step.roll.who}, at ${forgeOf(c, k.forgeId)?.name ?? 'the forge'}`;
  const assistant = c.assistants.find((a) => a.id === k.assistantId);
  return assistant ? `${step.roll.who}, ${assistant.name} assisting` : step.roll.who;
}

function tone(step: Step, i: number): Tone {
  const band = step.bands[i];
  if (band.floor) return 'fail';
  if (i === 0) return 'top';
  if (i === step.bands.length - 2) return 'hold';
  return i === 1 ? 'part' : 'part-low';
}
