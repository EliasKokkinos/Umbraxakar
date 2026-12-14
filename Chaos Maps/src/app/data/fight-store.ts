import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { BestiaryStore } from './bestiary-store';
import { newId } from './session';
import {
  EMPTY_FIGHT,
  Fight,
  addMonsters,
  addParty,
  current,
  readFight,
  remove,
  rollInitiative,
  setDown,
  setInitiative,
  startFight,
  step,
  turnOrder,
} from '../dice/fight';
import { Monster } from '../dice/monster';
import { RollMode, cryptoRng } from '../dice/notation';
import { RollRecord } from '../dice/rolls';

const FIGHT_KEY = 'chaos-maps.fight';
const PREFS_KEY = 'chaos-maps.dice';
const MODE_KEY = 'chaos-maps.combat';
const LOG_LIMIT = 60;

export type DiceSpeed = 1 | 1.5 | 2 | 0;

interface DicePrefs {
  /** 0 skips the laptop's animation; the TV always throws. */
  speed: DiceSpeed;
  /** Every roll goes to the TV as well. */
  open: boolean;
}

/**
 * The fight on the table, the roll log and the dice settings.
 *
 * The fight is working state on this laptop, so it lives in this browser's storage, not in
 * the shared store: a reload mid-battle keeps the order, the round and whose turn it is. The
 * log is this visit's only. Every die comes from `cryptoRng`; nothing here rolls any other way.
 */
@Injectable({ providedIn: 'root' })
export class FightStore {
  private readonly bestiary = inject(BestiaryStore);
  readonly rng = cryptoRng();

  readonly fight = signal<Fight>(readStored());
  readonly order = computed(() => turnOrder(this.fight()));
  readonly current = computed(() => current(this.fight()));
  readonly log = signal<RollRecord[]>([]);
  /** The creature whose card is open; follows the turn unless the DM picks another. */
  readonly picked = signal<string | null>(null);

  readonly mode = signal<RollMode>('normal');
  readonly vsAc = signal<number | null>(null);
  readonly prefs = signal<DicePrefs>(readPrefs());
  /** The control screen is in combat mode. Remembered, so a reload mid-fight stays in it. */
  readonly combat = signal(readFlag(MODE_KEY));

  constructor() {
    effect(() => write(FIGHT_KEY, this.fight()));
    effect(() => write(PREFS_KEY, this.prefs()));
    effect(() => write(MODE_KEY, this.combat()));
    // A monster's turn opens its card. A player's turn leaves the card where it was: that is
    // when the DM rolls the monsters' saves. Nothing else in the fight moves the card.
    effect(() => {
      this.turnMark();
      untracked(() => {
        const row = this.current();
        if (row?.kind === 'monster') this.picked.set(row.members.find((m) => !m.down)?.id ?? row.members[0]?.id ?? null);
      });
    });
  }

  private readonly turnMark = computed(() => `${this.fight().round}:${this.fight().turn}`);

  /** The creature whose card is shown, and the monster behind it. */
  readonly shown = computed(() => {
    const id = this.picked();
    const c = this.fight().combatants.find((x) => x.id === id) ?? null;
    return c ? { combatant: c, monster: c.monsterId ? this.bestiary.byId(c.monsterId) : null } : null;
  });

  add(monster: Monster, count: number, shared: boolean): void {
    this.fight.update((f) => addMonsters(f, monster, count, { shared, rng: this.rng, newId }));
  }

  addParty(): void {
    this.fight.update((f) => addParty(f, this.bestiary.party(), newId));
  }

  rollInitiative(): void {
    this.fight.update((f) => rollInitiative(f, this.rng));
  }

  setInitiative(id: string, value: number | null): void {
    this.fight.update((f) => setInitiative(f, id, value));
  }

  start(): void {
    this.fight.update((f) => startFight(f, this.rng));
  }

  next(): void {
    this.fight.update((f) => (f.round === 0 ? startFight(f, this.rng) : step(f, 1)));
  }

  previous(): void {
    this.fight.update((f) => step(f, -1));
  }

  setDown(id: string, down: boolean): void {
    this.fight.update((f) => setDown(f, id, down));
  }

  remove(id: string): void {
    this.fight.update((f) => remove(f, id));
  }

  end(): void {
    this.fight.set(EMPTY_FIGHT);
    this.picked.set(null);
  }

  record(roll: RollRecord): void {
    this.log.update((all) => [roll, ...all].slice(0, LOG_LIMIT));
    // Advantage is for one roll; the DM sets it again for the next.
    this.mode.set('normal');
  }

  setPrefs(patch: Partial<DicePrefs>): void {
    this.prefs.update((p) => ({ ...p, ...patch }));
  }
}

function readStored(): Fight {
  try {
    const raw = localStorage.getItem(FIGHT_KEY);
    return raw ? readFight(JSON.parse(raw)) : EMPTY_FIGHT;
  } catch {
    return EMPTY_FIGHT;
  }
}

function readPrefs(): DicePrefs {
  try {
    const v = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Record<string, unknown>;
    const speed = ([1, 1.5, 2, 0] as const).find((s) => s === v['speed']) ?? 1.5;
    return { speed, open: v['open'] === true };
  } catch {
    return { speed: 1.5, open: false };
  }
}

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not remembered; the fight still runs.
  }
}
