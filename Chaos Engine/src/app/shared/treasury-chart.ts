import { ProjectedTurn } from '../engine/ledger';
import { fmt } from './format';

// Geometry for the Treasury chart: the coffers at the start of each turn so far (solid),
// the projection from now (dashed) and its range (a band). One line, one hue, labelled directly.

export interface ChartFrame {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** At most this many turns are named along the bottom. */
  turnLabels: number;
}

/** The DM's laptop. */
export const CHART: ChartFrame = { width: 1120, height: 280, left: 60, right: 1080, top: 20, bottom: 246, turnLabels: 12 };
/** The TV, read across the room: 1000 units wide, as tall as its panel allows, with fewer turns named. */
export function tvChart(height = 480): ChartFrame {
  const h = Math.round(Math.min(Math.max(height, 360), 900));
  return { width: 1000, height: h, left: 80, right: 930, top: 40, bottom: h - 52, turnLabels: 7 };
}
export const TV_CHART: ChartFrame = tvChart();

export interface ChartPoint {
  turn: number;
  treasury: number;
  x: number;
  y: number;
  /** Tooltip text. */
  label: string;
}

export interface TreasuryChart {
  ticks: { y: number; label: string }[];
  turns: { x: number; label: string; now: boolean }[];
  nowX: number;
  past: ChartPoint[];
  future: ChartPoint[];
  pastLine: string;
  futureLine: string;
  band: string;
  nowLabel: { x: number; y: number; text: string; anchor: 'start' | 'end' };
  endLabel: { x: number; y: number; text: string } | null;
  /** For screen readers. */
  summary: string;
}

/** A tidy step for about `count` gridlines over `span` (1, 2, 2.5 or 5 times a power of ten). */
export function niceStep(span: number, count = 3): number {
  const raw = Math.max(span / count, 1);
  const pow = 10 ** Math.floor(Math.log10(raw));
  const unit = [1, 2, 2.5, 5, 10].find((u) => u * pow >= raw)!;
  return unit * pow;
}

/** 150000 -> "150k", 172500 -> "172.5k", 800 -> "800". */
export function shortGold(n: number): string {
  if (Math.abs(n) < 1000) return String(n);
  const k = n / 1000;
  return `${Number.isInteger(k) ? k : Number(k.toFixed(1))}k`;
}

const points = (ps: { x: number; y: number }[]) => ps.map((p) => `${round(p.x)},${round(p.y)}`).join(' ');
const round = (n: number) => Math.round(n * 10) / 10;

export function treasuryChart(
  history: { turn: number; treasury: number }[],
  forecast: ProjectedTurn[],
  frame: ChartFrame = CHART,
): TreasuryChart {
  const CHART = frame;
  const now = history[history.length - 1];
  const values = [...history.map((h) => h.treasury), ...forecast.flatMap((f) => [f.low, f.high, f.treasury])];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const step = niceStep(max - min || Math.max(max * 0.1, 1000));
  let lo = Math.max(0, Math.floor(min / step) * step);
  let hi = Math.ceil(max / step) * step;
  if (hi === lo) hi = lo + step;
  if (hi - min < step / 4) hi += step;
  if (min - lo < step / 4 && lo > 0) lo = Math.max(0, lo - step);

  const firstTurn = history[0].turn;
  const lastTurn = forecast.length ? forecast[forecast.length - 1].turn : now.turn;
  const spanTurns = Math.max(lastTurn - firstTurn, 1);
  const x = (turn: number) => CHART.left + ((turn - firstTurn) / spanTurns) * (CHART.right - CHART.left);
  const y = (v: number) => CHART.bottom - ((v - lo) / (hi - lo)) * (CHART.bottom - CHART.top);

  const ticks: TreasuryChart['ticks'] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push({ y: round(y(v)), label: shortGold(v) });

  const count = lastTurn - firstTurn + 1;
  const every = Math.ceil(count / CHART.turnLabels);
  const turns: TreasuryChart['turns'] = [];
  for (let t = firstTurn; t <= lastTurn; t++) {
    const isNow = t === now.turn;
    if (isNow || (t - firstTurn) % every === 0) turns.push({ x: round(x(t)), label: isNow ? `${t}, now` : String(t), now: isNow });
  }

  const past = history.map((h, i) => ({
    ...h,
    x: x(h.turn),
    y: y(h.treasury),
    label: `Turn ${h.turn}${i === history.length - 1 ? ', now' : ''}: ${fmt(h.treasury)} gp`,
  }));
  const future = forecast.map((f) => ({
    turn: f.turn,
    treasury: f.treasury,
    x: x(f.turn),
    y: y(f.treasury),
    label:
      `Start of turn ${f.turn}, projected: ${fmt(f.treasury)} gp` + (f.low !== f.high ? ` (${fmt(f.low)} to ${fmt(f.high)})` : ''),
  }));
  const nowPoint = past[past.length - 1];
  const band = forecast.length
    ? points([nowPoint, ...forecast.map((f) => ({ x: x(f.turn), y: y(f.high) })), ...[...forecast].reverse().map((f) => ({ x: x(f.turn), y: y(f.low) }))])
    : '';
  const last = future[future.length - 1];

  return {
    ticks,
    turns,
    nowX: round(nowPoint.x),
    past,
    future,
    pastLine: points(past),
    futureLine: forecast.length ? points([nowPoint, ...future]) : '',
    band,
    // At the left edge the label sits to the right of the point, clear of the axis.
    nowLabel:
      nowPoint.x < CHART.left + CHART.width * 0.12
        ? { x: round(nowPoint.x + 10), y: round(nowPoint.y - 12), text: `${fmt(now.treasury)} now`, anchor: 'start' }
        : { x: round(nowPoint.x - 10), y: round(nowPoint.y - 12), text: `${fmt(now.treasury)} now`, anchor: 'end' },
    endLabel: last ? { x: round(last.x), y: round(Math.min(last.y, y(forecast[forecast.length - 1].high)) - 14), text: `${fmt(last.treasury)} by turn ${last.turn}` } : null,
    summary:
      `The coffers from ${fmt(history[0].treasury)} gp at turn ${firstTurn} to ${fmt(now.treasury)} now` +
      (last ? `; projected ${fmt(last.treasury)} gp at the start of turn ${last.turn}` : ''),
  };
}
