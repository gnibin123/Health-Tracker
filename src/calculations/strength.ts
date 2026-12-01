import type { Exercise, ExerciseSet, LocalDate, SessionExercise, WorkoutSession } from '@/types';
import { isNum } from '@/utils/format';
import { linearRegression, mean } from '@/utils/stats';

/*
 * Conventions
 * - Volume = Σ reps × external load over working sets (warm-ups excluded by default).
 * - Unilateral exercises: load and reps are entered for ONE side; volume counts both sides (× 2).
 * - Bodyweight exercises: only added external load counts toward volume. Unloaded sets
 *   are tracked by reps instead, and performance trends use total reps.
 * - Comparisons only happen within the same exercise record; barbell vs Smith machine
 *   bench are separate exercises in the library.
 * - Estimated 1RM uses Epley and is only computed for 1–12 reps.
 */

export const E1RM_MAX_REPS = 12;

export function epley1RM(weight: number | undefined, reps: number | undefined): number | undefined {
  if (!isNum(weight) || !isNum(reps) || weight <= 0 || reps < 1 || reps > E1RM_MAX_REPS) return undefined;
  if (reps === 1) return weight;
  return weight * (1 + reps / 30);
}

export const isWorkingSet = (s: ExerciseSet) => !s.isWarmup && isNum(s.reps) && s.reps > 0;

export function setVolume(s: ExerciseSet, ex?: Pick<Exercise, 'unilateral'>): number {
  if (!isNum(s.reps) || !isNum(s.weight) || s.reps <= 0 || s.weight <= 0) return 0;
  return s.reps * s.weight * (ex?.unilateral ? 2 : 1);
}

export function exerciseVolume(sets: ExerciseSet[], ex?: Pick<Exercise, 'unilateral'>, includeWarmups = false): number {
  return sets.filter((s) => (includeWarmups ? isNum(s.reps) && s.reps > 0 : isWorkingSet(s))).reduce((a, s) => a + setVolume(s, ex), 0);
}

export interface ExerciseSessionStats {
  date: LocalDate;
  sessionId: string;
  workingSets: number;
  topWeight?: number;
  bestE1rm?: number;
  bestReps?: number;
  totalReps: number;
  volume: number;
}

export function sessionExerciseStats(
  date: LocalDate,
  sessionId: string,
  items: SessionExercise[],
  ex?: Exercise,
): ExerciseSessionStats {
  const sets = items.flatMap((i) => i.sets).filter(isWorkingSet);
  const weights = sets.map((s) => s.weight).filter((w): w is number => isNum(w) && w > 0);
  const e1rms = sets.map((s) => epley1RM(s.weight, s.reps)).filter(isNum);
  return {
    date,
    sessionId,
    workingSets: sets.length,
    topWeight: weights.length ? Math.max(...weights) : undefined,
    bestE1rm: e1rms.length ? Math.max(...e1rms) : undefined,
    bestReps: sets.length ? Math.max(...sets.map((s) => s.reps!)) : undefined,
    totalReps: sets.reduce((a, s) => a + (s.reps ?? 0), 0),
    volume: exerciseVolume(sets, ex),
  };
}

/** One entry per completed session that contains working sets of this exercise, oldest first. */
export function exerciseHistory(sessions: WorkoutSession[], exerciseId: string, ex?: Exercise): ExerciseSessionStats[] {
  return sessions
    .filter((s) => s.status === 'completed')
    .map((s) => ({ s, items: s.exercises.filter((e) => e.exerciseId === exerciseId) }))
    .filter(({ items }) => items.some((i) => i.sets.some(isWorkingSet)))
    .map(({ s, items }) => sessionExerciseStats(s.localDate, s.id, items, ex))
    .sort((a, b) => a.date.localeCompare(b.date) || a.sessionId.localeCompare(b.sessionId));
}

/** Performance metric used for trends: e1RM when loaded, otherwise total reps. */
export function performanceMetric(h: ExerciseSessionStats): number | undefined {
  if (isNum(h.bestE1rm)) return h.bestE1rm;
  if (h.totalReps > 0) return h.totalReps;
  return undefined;
}

export type TrendStatus = 'improving' | 'maintaining' | 'declining' | 'insufficient';

export interface StrengthTrend {
  status: TrendStatus;
  changePct?: number;
  sessions: number;
  basis: 'e1rm' | 'reps';
}

/**
 * Trend over the last `lookback` comparable sessions (min 3). Fits a line through the
 * performance metric and reports the fitted change across the window as a %.
 * ±2.5% counts as maintaining, so one good or bad day doesn't flip the status.
 */
export function strengthTrend(history: ExerciseSessionStats[], lookback = 4, threshold = 0.025): StrengthTrend {
  const basis = history.some((h) => isNum(h.bestE1rm)) ? 'e1rm' : 'reps';
  const pts = history
    .map((h) => (basis === 'e1rm' ? h.bestE1rm : h.totalReps > 0 ? h.totalReps : undefined))
    .filter(isNum)
    .slice(-lookback);
  if (pts.length < 3) return { status: 'insufficient', sessions: pts.length, basis };
  const reg = linearRegression(pts.map((y, x) => ({ x, y })))!;
  const avg = mean(pts)!;
  const changePct = avg > 0 ? (reg.slope * (pts.length - 1)) / avg : 0;
  let status: TrendStatus = 'maintaining';
  if (changePct > threshold) status = 'improving';
  else if (changePct < -threshold && pts[pts.length - 1] < pts[0]) status = 'declining';
  return { status, changePct, sessions: pts.length, basis };
}

export interface PRFlags {
  weight?: boolean;
  e1rm?: boolean;
  volume?: boolean;
  reps?: boolean; // only for unloaded bodyweight work
}

/** PRs compared against all *earlier* sessions. The first session is a baseline, not a PR. */
export function detectPRs(history: ExerciseSessionStats[]): Map<string, PRFlags> {
  const out = new Map<string, PRFlags>();
  let bestW: number | undefined;
  let bestE: number | undefined;
  let bestV: number | undefined;
  let bestR: number | undefined;
  history.forEach((h, i) => {
    const f: PRFlags = {};
    if (i > 0) {
      if (isNum(h.topWeight) && isNum(bestW) && h.topWeight > bestW) f.weight = true;
      if (isNum(h.bestE1rm) && isNum(bestE) && h.bestE1rm > bestE + 0.01) f.e1rm = true;
      if (h.volume > 0 && isNum(bestV) && h.volume > bestV) f.volume = true;
      if (!isNum(h.topWeight) && isNum(h.bestReps) && isNum(bestR) && h.bestReps > bestR) f.reps = true;
    }
    if (f.weight || f.e1rm || f.volume || f.reps) out.set(h.sessionId, f);
    if (isNum(h.topWeight)) bestW = Math.max(bestW ?? 0, h.topWeight);
    if (isNum(h.bestE1rm)) bestE = Math.max(bestE ?? 0, h.bestE1rm);
    if (h.volume > 0) bestV = Math.max(bestV ?? 0, h.volume);
    if (isNum(h.bestReps) && !isNum(h.topWeight)) bestR = Math.max(bestR ?? 0, h.bestReps);
  });
  return out;
}

export const isRealPR = (f?: PRFlags) => !!f && (f.weight || f.e1rm || f.reps);

export interface ExerciseSummary {
  sessions: number;
  latestWeight?: number;
  previousWeight?: number;
  bestWeight?: number;
  bestReps?: number;
  bestE1rm?: number;
  totalVolume: number;
  latestVolume?: number;
  lastDate?: LocalDate;
  trend: StrengthTrend;
}

export function summarizeExercise(history: ExerciseSessionStats[]): ExerciseSummary {
  const last = history[history.length - 1];
  const prev = history[history.length - 2];
  const ws = history.map((h) => h.topWeight).filter(isNum);
  const es = history.map((h) => h.bestE1rm).filter(isNum);
  const rs = history.map((h) => h.bestReps).filter(isNum);
  return {
    sessions: history.length,
    latestWeight: last?.topWeight,
    previousWeight: prev?.topWeight,
    bestWeight: ws.length ? Math.max(...ws) : undefined,
    bestReps: rs.length ? Math.max(...rs) : undefined,
    bestE1rm: es.length ? Math.max(...es) : undefined,
    totalVolume: history.reduce((a, h) => a + h.volume, 0),
    latestVolume: last?.volume,
    lastDate: last?.date,
    trend: strengthTrend(history),
  };
}

/** Total working volume for a whole session. */
export function sessionVolume(session: WorkoutSession, exercises: Map<string, Exercise>): number {
  return session.exercises.reduce((a, se) => a + exerciseVolume(se.sets, exercises.get(se.exerciseId)), 0);
}

export function sessionWorkingSets(session: WorkoutSession): number {
  return session.exercises.reduce((a, se) => a + se.sets.filter(isWorkingSet).length, 0);
}

export function trendSentence(name: string, t: StrengthTrend): string {
  const metric = t.basis === 'e1rm' ? 'estimated strength' : 'total reps';
  switch (t.status) {
    case 'improving':
      return `${name}: ${metric} has increased over your last ${t.sessions} comparable sessions.`;
    case 'maintaining':
      return `${name}: performance has remained relatively stable over ${t.sessions} sessions.`;
    case 'declining':
      return `${name}: ${metric} has declined across ${t.sessions} sessions. Consider reviewing recovery and training load.`;
    default:
      return `${name}: log ${3 - t.sessions} more session${3 - t.sessions === 1 ? '' : 's'} to see a trend.`;
  }
}
