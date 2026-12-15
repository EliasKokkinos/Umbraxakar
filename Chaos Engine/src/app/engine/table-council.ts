// The Round Table as the players may see it. Everything here crosses to the TV, so it is built
// field by field: titles, pitches, prices and what is tied up, never what a course really does.
// No outcome before it returns, no DC, no odds, no lapse, no DM notes, nothing from the deck.
import { matterById, voiceById } from './council';
import { DocketEntry, GameState, MatterResult, Rules, UnderwayCourse, resourceById } from './game-state';
import { Commander, CourseSeed, MatterSeed } from './seed-types';

export interface TableCourse {
  /** Empty for a course of the table's own. */
  id: string;
  voice: string | null;
  speaker: string | null;
  title: string;
  pitch: string;
  gold: number;
  /** Who it ties up while it is out, by name. */
  away: string[];
  /** Turns until it returns: 0 at this turn's reckoning. */
  turns: number;
  expect: string;
  /** The course the table chose. */
  chosen: boolean;
}

export interface TableMatter {
  id: string;
  title: string;
  from: string;
  text: string;
  /** The last turn to decide it; null when it may wait. */
  deadline: number | null;
  aside: boolean;
  /** Settled this turn: its chosen course is marked. */
  settled: boolean;
  courses: TableCourse[];
}

export interface TableUnderway {
  matter: string;
  course: string;
  voice: string | null;
  /** Turns until it returns: 0 at this turn's reckoning. */
  returnsIn: number;
  away: string[];
}

/** What came of a matter, in the words the players hear. */
export interface TableOutcome {
  matter: string;
  course: string;
  text: string;
}

export interface TableCouncil {
  perTurn: number;
  /** The matter the DM has in hand, when it is at the table or settled this turn. */
  inHand: TableMatter | null;
  /** This turn's matters: at the table, set aside, or settled. */
  matters: Omit<TableMatter, 'text' | 'courses'>[];
  underway: TableUnderway[];
  /** What came of matters at the last reckoning. */
  settled: TableOutcome[];
}

/** A matter that ran out its time: the players learn only that the moment passed. */
const LAPSED = 'The moment passed';

/** A result as the table hears it. A lapse keeps the DM's consequence to the DM. */
export function tableOutcome(r: MatterResult, rules: Rules): TableOutcome {
  const matter = matterById(rules, r.matterId)?.title ?? 'A matter';
  return r.how === 'lapsed' ? { matter, course: LAPSED, text: '' } : { matter, course: r.title, text: r.text };
}

export function tableCouncil(
  state: GameState,
  rules: Rules,
  commander: Commander | undefined,
  inHandId: string | null,
  shownIds: Set<string>,
): TableCouncil {
  const turn = state.events.turn;
  const names = (ids: string[]) => ids.filter((id) => shownIds.has(id)).map((id) => resourceById(state, id)?.name ?? id);
  const speaker = (voiceId: string | null) => {
    const v = voiceById(rules, voiceId);
    if (!v) return { voice: null, speaker: null };
    return { voice: v.name, speaker: v.commander && commander ? commander.name : v.speaker };
  };

  const course = (c: CourseSeed, chosen: UnderwayCourse | undefined): TableCourse => ({
    id: c.id,
    ...speaker(c.voice),
    title: c.title,
    pitch: c.pitch,
    gold: c.cost.gold ?? 0,
    away: names(chosen ? chosen.occupied : (c.cost.occupy ?? [])),
    turns: c.turns,
    expect: c.expect,
    chosen: !!chosen,
  });

  const matter = (m: MatterSeed, entry: DocketEntry | undefined, settled: UnderwayCourse | undefined): TableMatter => {
    const courses = m.courses.map((c) => course(c, settled?.courseId === c.id ? settled : undefined));
    // A course of the table's own joins the cards, marked.
    if (settled && settled.courseId === null) {
      courses.push({
        id: '',
        voice: null,
        speaker: null,
        title: settled.title,
        pitch: 'A course of the table’s own.',
        gold: 0,
        away: names(settled.occupied),
        turns: settled.returnTurn - settled.settledTurn,
        expect: '',
        chosen: true,
      });
    }
    return {
      id: m.id,
      title: m.title,
      from: m.from,
      text: m.text,
      deadline: entry?.deadlineTurn ?? null,
      aside: entry?.asideTurn === turn,
      settled: !!settled,
      courses,
    };
  };

  // This turn's matters: the docket, then what was settled this turn, in order.
  const present = [
    ...state.council.docket.map((d) => ({ id: d.matterId, entry: d as DocketEntry | undefined, settled: undefined as UnderwayCourse | undefined })),
    ...state.council.underway.filter((u) => u.settledTurn === turn).map((u) => ({ id: u.matterId, entry: undefined, settled: u })),
  ].flatMap((p) => {
    const m = matterById(rules, p.id);
    return m ? [matter(m, p.entry, p.settled)] : [];
  });

  return {
    perTurn: rules.council.settings.perTurn,
    inHand: present.find((m) => m.id === inHandId) ?? null,
    matters: present.map(({ text: _text, courses: _courses, ...brief }) => brief),
    underway: state.council.underway.map((u) => ({
      matter: matterById(rules, u.matterId)?.title ?? 'A matter',
      course: u.title,
      voice: voiceById(rules, u.voice)?.name ?? null,
      returnsIn: Math.max(0, u.returnTurn - turn),
      away: names(u.occupied),
    })),
    settled: state.council.results.filter((r) => r.turn === turn - 1).map((r) => tableOutcome(r, rules)),
  };
}
