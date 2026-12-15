import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { Icon } from '../shared/icon';
import { GameStore } from '../data/game-store';
import { TableHost } from '../data/table-sync';
import {
  atTable,
  bringMatter,
  bringRefusal,
  courseBonus,
  inPlay,
  matterById,
  occupyRefusal,
  readyMatters,
  recallCourse,
  rollChance,
  setAside,
  settleMatter,
  settleOwn,
  voiceById,
  withdrawMatter,
} from '../engine/council';
import { describeEffect } from '../engine/effects';
import { DocketEntry, MatterResult, resourceById } from '../engine/game-state';
import { CourseSeed, Effect, MatterCondition, MatterSeed, OutcomeSeed } from '../engine/seed-types';
import { fmt } from '../shared/format';

/** One way an outcome may go, in the DM's words. */
interface OutcomeLine {
  label: string;
  text: string;
  effects: string[];
}

interface CourseView {
  course: CourseSeed;
  voice: string;
  speaker: string | null;
  gold: number;
  /** Who it ties up: the course's own, or whoever the DM sends instead. */
  sends: { slot: number; id: string; name: string; refusal: string | null }[];
  returns: string;
  roll: { dc: number; bonus: number; chance: number } | null;
  outcomes: OutcomeLine[];
  /** Why it cannot be settled on now; null when it can. */
  refusal: string | null;
}

const turns = (n: number) => `${n} turn${n === 1 ? '' : 's'}`;
const pct = (n: number) => `${Math.round(n * 100)}%`;

/**
 * The Round Table on the DM's laptop: the matters at the table this turn, the deck, what is
 * underway and what came of it. The table talks it through; the DM settles here.
 */
@Component({
  selector: 'ce-round-table-page',
  imports: [Icon],
  templateUrl: './round-table-page.html',
  styleUrl: './round-table-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoundTablePage {
  protected readonly store = inject(GameStore);
  private readonly rules = this.store.rules;
  protected readonly fmt = fmt;
  protected readonly pct = pct;

  protected readonly state = computed(() => this.store.state()!);
  protected readonly turn = computed(() => this.state().events.turn);
  protected readonly perTurn = this.rules.council.settings.perTurn;
  protected readonly seated = computed(() => atTable(this.state()).length);

  protected readonly docket = computed(() =>
    this.state().council.docket.flatMap((entry) => {
      const matter = matterById(this.rules, entry.matterId);
      return matter ? [{ entry, matter, aside: entry.asideTurn === this.turn() }] : [];
    }),
  );

  protected readonly ready = computed(() => readyMatters(this.state(), this.rules));

  /** The rest of the deck: not ready now, not in play. Drafts and settled matters included, so nothing is out of sight. */
  protected readonly rest = computed(() => {
    const s = this.state();
    const ready = new Set(this.ready().map((r) => r.matter.id));
    return this.rules.council.matters.filter((m) => !ready.has(m.id) && !inPlay(s, m.id)).map((m) => ({ matter: m, why: this.notReady(m) }));
  });

  protected readonly underway = computed(() =>
    this.state().council.underway.map((u) => {
      const matter = matterById(this.rules, u.matterId);
      const course = matter?.courses.find((c) => c.id === u.courseId);
      const o = course?.outcome;
      return {
        u,
        matter: matter?.title ?? u.matterId,
        names: u.occupied.map((id) => resourceById(this.state(), id)?.name ?? id),
        returns: u.returnTurn <= this.turn() ? 'Returns at this reckoning' : `Returns at the reckoning of turn ${u.returnTurn}`,
        chance: o?.kind === 'roll' ? rollChance(o.dc, u.bonus) : null,
      };
    }),
  );

  /** What came of matters, latest first. */
  protected readonly results = computed(() => [...this.state().council.results].reverse().slice(0, 12));

  // ---------------------------------------------------------------- the matter in hand

  protected readonly selectedId = signal<string | null>(null);
  /** Who the DM sends instead, by course id, slot by slot. */
  protected readonly sendInstead = signal<Record<string, string[]>>({});

  protected readonly selected = computed(() => {
    const id = this.selectedId() ?? this.docket().find((d) => !d.aside)?.matter.id ?? this.docket()[0]?.matter.id ?? null;
    const matter = id ? matterById(this.rules, id) : undefined;
    if (!matter) return null;
    const entry = this.state().council.docket.find((d) => d.matterId === matter.id) ?? null;
    const underway = this.state().council.underway.find((u) => u.matterId === matter.id) ?? null;
    return { matter, entry, underway, aside: entry?.asideTurn === this.turn(), courses: matter.courses.map((c) => this.courseView(c, entry)) };
  });

  /** Everyone a course could send: free, at the castle, with the Company. */
  protected readonly free = computed(() => {
    const s = this.state();
    return s.resources.filter((r) => occupyRefusal(s, r.id) === null).sort((a, b) => a.name.localeCompare(b.name));
  });

  private courseView(c: CourseSeed, entry: DocketEntry | null): CourseView {
    const s = this.state();
    const voice = voiceById(this.rules, c.voice);
    const commander = voice?.commander && s.commanderTurn === s.events.turn ? this.rules.commanders.find((x) => x.id === s.commanderId)?.name : null;
    const gold = c.cost.gold ?? 0;
    const chosen = this.sendInstead()[c.id] ?? [];
    const sends = (c.cost.occupy ?? []).map((own, slot) => {
      const id = chosen[slot] ?? own;
      return { slot, id, name: resourceById(s, id)?.name ?? id, refusal: occupyRefusal(s, id) };
    });
    const o = c.outcome;
    const bonus = courseBonus(this.rules, c);
    const outcomes: OutcomeLine[] =
      o.kind === 'certain'
        ? [this.outcomeLine('Certain', o)]
        : [this.outcomeLine(`On ${o.dc - bonus} or more`, o.success), this.outcomeLine('Below it', o.failure)];
    const refusal = !entry
      ? null
      : entry.asideTurn === s.events.turn
        ? 'Set aside this turn'
        : gold > s.castle.treasury
          ? `The coffers hold less than ${fmt(gold)} gp`
          : new Set(sends.map((x) => x.id)).size < sends.length
            ? 'The same resource is sent twice'
            : (sends.find((x) => x.refusal)?.refusal ?? null);
    return {
      course: c,
      voice: voice?.name ?? 'No voice',
      speaker: commander ?? voice?.speaker ?? null,
      gold,
      sends,
      returns: c.turns === 0 ? 'At this turn’s reckoning' : `In ${turns(c.turns)}, at the reckoning of turn ${s.events.turn + c.turns}`,
      roll: o.kind === 'roll' ? { dc: o.dc, bonus, chance: rollChance(o.dc, bonus) } : null,
      outcomes,
      refusal,
    };
  }

  protected outcomeLine(label: string, o: OutcomeSeed): OutcomeLine {
    return { label, text: o.text, effects: this.effects(o.effects) };
  }

  protected effects(list: Effect[]): string[] {
    return list.map((e) => describeEffect(e, this.state(), this.rules));
  }

  protected lapseTurn(entry: DocketEntry | null, m: MatterSeed): string {
    if (entry?.deadlineTurn != null) return `Lapses at the reckoning of turn ${entry.deadlineTurn} if not settled`;
    return m.deadline === null ? 'No deadline' : `Once brought, ${turns(m.deadline)} to decide`;
  }

  protected deadlineText(entry: DocketEntry): string {
    if (entry.deadlineTurn === null) return 'No deadline';
    return entry.deadlineTurn === this.turn() ? 'Decide this turn' : `Decide by turn ${entry.deadlineTurn}`;
  }

  protected refusalToBring(m: MatterSeed): string | null {
    return bringRefusal(this.state(), m) ?? (this.seated() >= this.perTurn ? `The table takes ${this.perTurn} a turn: set one aside first` : null);
  }

  private notReady(m: MatterSeed): string {
    if (m.draft) return 'A draft awaiting your approval';
    const refusal = bringRefusal(this.state(), m);
    if (refusal) return refusal.replace(`${m.title} `, '').replace(/^has/, 'Has').replace(/^is/, 'Is');
    const t = m.trigger;
    if (t.kind === 'turn') return `Comes on turn ${t.turn}`;
    if (t.kind === 'followUp') return 'Only when another matter brings it';
    if (t.kind === 'condition') return conditionText(t.condition, (id) => matterById(this.rules, id)?.title ?? id);
    return '';
  }

  protected resultLine(r: MatterResult): string {
    if (r.how === 'lapsed') return 'Lapsed';
    if (r.how === 'own') return `${r.title} (your own course)`;
    if (!r.roll) return r.title;
    return `${r.title}: ${r.roll.d20} + ${r.roll.bonus} = ${r.roll.total} against ${r.roll.dc}, ${r.roll.success ? 'success' : 'failure'}`;
  }

  protected matterTitle(id: string): string {
    return matterById(this.rules, id)?.title ?? id;
  }

  // ---------------------------------------------------------------- actions

  protected select(id: string): void {
    this.selectedId.set(id);
    this.sendInstead.set({});
  }

  protected bring(m: MatterSeed): void {
    if (this.store.act(`Bring ${m.title} to the table`, (s, r) => bringMatter(s, m.id, r))) this.select(m.id);
  }

  protected aside(m: MatterSeed, aside: boolean): void {
    this.store.act(aside ? `Set ${m.title} aside` : `Take up ${m.title} again`, (s, r) => setAside(s, m.id, aside, r));
  }

  protected withdraw(m: MatterSeed): void {
    this.store.act(`Take ${m.title} back to the deck`, (s) => withdrawMatter(s, m.id));
  }

  protected send(courseId: string, slot: number, id: string): void {
    const current = [...(this.sendInstead()[courseId] ?? [])];
    current[slot] = id;
    this.sendInstead.update((all) => ({ ...all, [courseId]: current }));
  }

  protected settle(m: MatterSeed, v: CourseView): void {
    const occupy = v.sends.map((x) => x.id);
    if (this.store.act(`Settle ${m.title}: ${v.course.title}`, (s, r) => settleMatter(s, m.id, v.course.id, r, occupy))) this.sendInstead.set({});
  }

  protected settleOwn(m: MatterSeed, form: HTMLFormElement): void {
    const data = new FormData(form);
    const own = { title: String(data.get('title') ?? ''), text: String(data.get('text') ?? ''), turns: Number(data.get('turns') || 0) };
    if (this.store.act(`Settle ${m.title}: ${own.title.trim() || 'a course of your own'}`, (s) => settleOwn(s, m.id, own))) form.reset();
  }

  protected recall(matterId: string, title: string): void {
    this.store.act(`Call back ${title}`, (s) => recallCourse(s, matterId));
  }

  // ---------------------------------------------------------------- the soft timer (display only)

  protected readonly timerMinutes = this.rules.council.settings.timerMinutes;
  protected readonly remaining = signal((this.timerMinutes ?? 0) * 60);
  protected readonly running = signal(false);
  protected readonly clock = computed(() => {
    const s = this.remaining();
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });
  private tick: ReturnType<typeof setInterval> | undefined;

  /** What the TV shows of the matter in hand: it sees a matter only once it is at the table. */
  protected readonly onTable = computed(() => {
    const sel = this.selected();
    if (!sel) return null;
    const settledNow = this.state().council.underway.some((u) => u.matterId === sel.matter.id && u.settledTurn === this.turn());
    return sel.entry || settledNow ? sel.matter.id : null;
  });

  /** For the DM: what the players see now. */
  protected readonly tvLine = computed(() => {
    const id = this.onTable();
    return id ? `The TV shows ${this.matterTitle(id)}` : 'The TV shows the Round Table, no matter in hand';
  });

  constructor() {
    const host = inject(TableHost);
    // The TV follows the DM to the Round Table, and back to the field when the DM leaves.
    effect(() => host.presentCouncil(this.onTable()));
    inject(DestroyRef).onDestroy(() => {
      clearInterval(this.tick);
      host.leaveCouncil();
    });
  }

  protected toggleTimer(): void {
    if (this.running()) {
      clearInterval(this.tick);
      this.running.set(false);
      return;
    }
    if (this.remaining() === 0) this.remaining.set((this.timerMinutes ?? 0) * 60);
    this.running.set(true);
    this.tick = setInterval(() => {
      this.remaining.update((s) => Math.max(0, s - 1));
      if (this.remaining() === 0) {
        clearInterval(this.tick);
        this.running.set(false);
      }
    }, 1000);
  }

  protected resetTimer(): void {
    clearInterval(this.tick);
    this.running.set(false);
    this.remaining.set((this.timerMinutes ?? 0) * 60);
  }
}

/** A matter's condition, as the DM would say it. */
export function conditionText(c: MatterCondition, titleOf: (id: string) => string): string {
  switch (c.kind) {
    case 'treasuryBelow':
      return `When the coffers fall below ${fmt(c.amount)} gp`;
    case 'treasuryAbove':
      return `When the coffers pass ${fmt(c.amount)} gp`;
    case 'portalCorruption':
      return `When a portal${c.regionId ? ` in ${c.regionId}` : ''} reaches corruption ${c.atLeast}`;
    case 'civiliansLost':
      return `When ${fmt(c.atLeast)} civilians are lost`;
    case 'settled':
      return `When ${titleOf(c.matterId)} is settled${c.courseId ? ` that way` : ''}`;
  }
}
