import type { LocalDate, Measurement, MeasurementKey, WeighIn } from '@/types';
import { addDays, daysBetween, lastNDays } from '@/utils/dates';
import { isNum } from '@/utils/format';
import { linearRegression, mean } from '@/utils/stats';

export const sortByDate = <T extends { localDate: string }>(xs: T[]): T[] =>
  [...xs].sort((a, b) => a.localDate.localeCompare(b.localDate));

export interface TrendPoint {
  date: LocalDate;
  /** Average of weigh-ins in the trailing window ending on `date`. */
  avg: number;
  /** Number of weigh-ins behind the average. */
  n: number;
}

/**
 * Trailing rolling average of weigh-ins, evaluated on every calendar date that
 * has at least one weigh-in in the window. Missing days are skipped, never zero.
 */
export function rollingAverage(weighIns: WeighIn[], windowDays = 7, from?: LocalDate, to?: LocalDate): TrendPoint[] {
  const sorted = sortByDate(weighIns);
  if (!sorted.length) return [];
  const start = from ?? sorted[0].localDate;
  const end = to ?? sorted[sorted.length - 1].localDate;
  const byDate = new Map(sorted.map((w) => [w.localDate, w.weightKg]));
  const out: TrendPoint[] = [];
  let cur = start;
  while (cur <= end) {
    const vals = lastNDays(cur, windowDays).map((d) => byDate.get(d)).filter(isNum);
    if (vals.length) out.push({ date: cur, avg: mean(vals)!, n: vals.length });
    cur = addDays(cur, 1);
  }
  return out;
}

/** Seven-day average weight as of a date. Undefined when no weigh-ins fall in the window. */
export function trendWeightOn(weighIns: WeighIn[], date: LocalDate, windowDays = 7): TrendPoint | undefined {
  const start = addDays(date, -(windowDays - 1));
  const vals = weighIns.filter((w) => w.localDate >= start && w.localDate <= date).map((w) => w.weightKg);
  if (!vals.length) return undefined;
  return { date, avg: mean(vals)!, n: vals.length };
}

export interface WeightRate {
  kgPerWeek: number;
  pctPerWeek?: number;
  points: number;
  spanDays: number;
}

/**
 * Rate of change via least-squares fit over the window. Needs at least 4 weigh-ins
 * spanning 10+ days so a single heavy/light day can't drive the number.
 */
export function weightRate(weighIns: WeighIn[], end: LocalDate, windowDays = 28): WeightRate | undefined {
  const start = addDays(end, -(windowDays - 1));
  const ws = sortByDate(weighIns.filter((w) => w.localDate >= start && w.localDate <= end));
  if (ws.length < 4) return undefined;
  const span = daysBetween(ws[0].localDate, ws[ws.length - 1].localDate);
  if (span < 10) return undefined;
  const reg = linearRegression(ws.map((w) => ({ x: daysBetween(start, w.localDate), y: w.weightKg })));
  if (!reg) return undefined;
  const kgPerWeek = reg.slope * 7;
  const avg = mean(ws.map((w) => w.weightKg))!;
  return { kgPerWeek, pctPerWeek: avg > 0 ? (kgPerWeek / avg) * 100 : undefined, points: ws.length, spanDays: span };
}

export interface WeightOverview {
  latest?: WeighIn;
  trend?: TrendPoint;
  start?: number;
  totalChange?: number;
  remainingToGoal?: number;
  goal?: number;
  progressPct?: number; // 0–1 towards goal
}

export function weightOverview(weighIns: WeighIn[], today: LocalDate, startingWeight?: number, goalWeight?: number): WeightOverview {
  const sorted = sortByDate(weighIns.filter((w) => w.localDate <= today));
  const latest = sorted[sorted.length - 1];
  const trend = latest ? trendWeightOn(sorted, latest.localDate) : undefined;
  const start = isNum(startingWeight) ? startingWeight : sorted[0]?.weightKg;
  const current = trend?.avg ?? latest?.weightKg;
  const totalChange = isNum(start) && isNum(current) ? current - start : undefined;
  const remainingToGoal = isNum(goalWeight) && isNum(current) ? current - goalWeight : undefined;
  let progressPct: number | undefined;
  if (isNum(start) && isNum(goalWeight) && isNum(current) && start !== goalWeight) {
    progressPct = Math.max(0, Math.min(1, (start - current) / (start - goalWeight)));
  }
  return { latest, trend, start, totalChange, remainingToGoal, goal: goalWeight, progressPct };
}

/** Weeks to goal at the current rate — only when moving towards the goal. */
export function weeksToGoal(remaining: number | undefined, rate: WeightRate | undefined): number | undefined {
  if (!isNum(remaining) || !rate || Math.abs(remaining) < 0.1) return undefined;
  // remaining > 0 means above goal → need negative rate
  if (Math.sign(rate.kgPerWeek) !== -Math.sign(remaining) || Math.abs(rate.kgPerWeek) < 0.05) return undefined;
  return Math.abs(remaining / rate.kgPerWeek);
}

/** Average weight for each of the given date windows, with weigh-in count. */
export function windowAverage(weighIns: WeighIn[], start: LocalDate, end: LocalDate) {
  const vals = weighIns.filter((w) => w.localDate >= start && w.localDate <= end).map((w) => w.weightKg);
  return { avg: mean(vals), n: vals.length };
}

// ——— Measurements ———

export type MeasureField = MeasurementKey | 'bodyFatPct' | `custom:${string}`;

export function measurementValue(m: Measurement, field: MeasureField): number | undefined {
  if (field.startsWith('custom:')) return m.custom?.[field.slice(7)];
  return m[field as MeasurementKey | 'bodyFatPct'];
}

export function measurementSeries(ms: Measurement[], field: MeasureField) {
  return sortByDate(ms)
    .map((m) => ({ date: m.localDate, value: measurementValue(m, field) }))
    .filter((p): p is { date: string; value: number } => isNum(p.value));
}

export interface MeasurementChange {
  latest?: { date: LocalDate; value: number };
  first?: { date: LocalDate; value: number };
  previous?: { date: LocalDate; value: number };
  change?: number; // latest − first in range
  changeFromPrevious?: number;
}

/** Change of one measurement between the first and latest record within the range. */
export function measurementChange(ms: Measurement[], field: MeasureField, from?: LocalDate, to?: LocalDate): MeasurementChange {
  const s = measurementSeries(ms, field).filter((p) => (!from || p.date >= from) && (!to || p.date <= to));
  if (!s.length) return {};
  const latest = s[s.length - 1];
  const first = s[0];
  const previous = s.length > 1 ? s[s.length - 2] : undefined;
  return {
    latest,
    first,
    previous,
    change: s.length > 1 ? latest.value - first.value : undefined,
    changeFromPrevious: previous ? latest.value - previous.value : undefined,
  };
}
