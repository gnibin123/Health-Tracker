import type { LocalDate } from '@/types';
import { addDays, startOfWeek } from '@/utils/dates';
import { isNum } from '@/utils/format';
import { nutritionOn, checkinDates, type Snapshot } from './snapshot';
import { firstStreakOf } from './streaks';
import { detectPRs, exerciseHistory, isRealPR } from './strength';
import { isTrainingKind, plannedDay } from './schedule';
import { rollingAverage } from './weight';

export type AchievementCategory = 'consistency' | 'training' | 'nutrition' | 'progress';

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  category: AchievementCategory;
  /** Date the achievement was earned, or undefined. Derived purely from logged data. */
  evaluate: (s: Snapshot) => LocalDate | undefined;
  progress?: (s: Snapshot) => { current: number; target: number };
}

/*
 * Rewards consistency only. Nothing here rewards restriction, rapid loss,
 * dehydration or excessive training volume.
 */

const completedDates = (s: Snapshot) =>
  s.sessions.filter((x) => x.status === 'completed').map((x) => x.localDate).sort();

const nthWorkout = (n: number) => (s: Snapshot) => completedDates(s)[n - 1];

function proteinHitDates(s: Snapshot): LocalDate[] {
  const pt = s.settings.macroTargets.protein;
  if (!isNum(pt)) return [];
  const dates = new Set<LocalDate>([...s.logs.keys(), ...s.food.keys()]);
  return [...dates].filter((d) => (nutritionOn(s, d).protein ?? 0) >= pt * 0.95).sort();
}

function stepHitDates(s: Snapshot): LocalDate[] {
  const t = s.settings.activityTargets.steps;
  if (!isNum(t)) return [];
  return [...s.logs.values()].filter((l) => isNum(l.steps) && l.steps >= t).map((l) => l.localDate).sort();
}

function allPRDates(s: Snapshot): LocalDate[] {
  const ids = new Set(s.sessions.flatMap((x) => x.exercises.map((e) => e.exerciseId)));
  const out: LocalDate[] = [];
  for (const id of ids) {
    const h = exerciseHistory(s.sessions, id, s.exercises.get(id));
    const flags = detectPRs(h);
    h.forEach((e) => isRealPR(flags.get(e.sessionId)) && out.push(e.date));
  }
  return out.sort();
}

/** First date the 7-day trend weight was `kg` below the starting weight. */
function trendLossDate(s: Snapshot, kg: number): LocalDate | undefined {
  const start = s.settings.startingWeightKg ?? s.weighIns[0]?.weightKg;
  if (!isNum(start)) return undefined;
  return rollingAverage(s.weighIns).find((p) => p.n >= 3 && start - p.avg >= kg)?.date;
}

function goalReachedDate(s: Snapshot): LocalDate | undefined {
  const goal = s.settings.goalWeightKg;
  const start = s.settings.startingWeightKg ?? s.weighIns[0]?.weightKg;
  if (!isNum(goal) || !isNum(start) || goal === start) return undefined;
  const losing = goal < start;
  return rollingAverage(s.weighIns).find((p) => p.n >= 3 && (losing ? p.avg <= goal : p.avg >= goal))?.date;
}

/** First week-end date completing `n` consecutive weeks that met the training goal. */
function consistentWeeksDate(s: Snapshot, n: number): LocalDate | undefined {
  const dates = completedDates(s);
  if (!dates.length) return undefined;
  const ws0 = startOfWeek(dates[0], s.settings.weekStart);
  let run = 0;
  for (let ws = ws0; ws <= s.today; ws = addDays(ws, 7)) {
    const we = addDays(ws, 6);
    if (we > s.today) break;
    const planned = Array.from({ length: 7 }, (_, i) => plannedDay(s.plan, addDays(ws, i), s.settings.weekStart, s.overrides)).filter((p) =>
      isTrainingKind(p?.kind),
    ).length;
    const goal = s.settings.activityTargets.weeklyWorkouts ?? planned;
    const done = dates.filter((d) => d >= ws && d <= we).length;
    run = goal > 0 && done >= goal ? run + 1 : 0;
    if (run >= n) return we;
  }
  return undefined;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first-checkin',
    title: 'First check-in',
    description: 'Logged your first day.',
    category: 'consistency',
    evaluate: (s) => [...checkinDates(s)].sort()[0],
  },
  {
    id: 'streak-7',
    title: 'Seven-day streak',
    description: 'Checked in seven days in a row.',
    category: 'consistency',
    evaluate: (s) => firstStreakOf(checkinDates(s), 7),
  },
  {
    id: 'streak-30',
    title: '30-day streak',
    description: 'A full month of daily check-ins.',
    category: 'consistency',
    evaluate: (s) => firstStreakOf(checkinDates(s), 30),
  },
  {
    id: 'workouts-1',
    title: 'First workout',
    description: 'Completed your first logged session.',
    category: 'training',
    evaluate: nthWorkout(1),
  },
  {
    id: 'workouts-10',
    title: 'First 10 workouts',
    description: 'Ten sessions in the books.',
    category: 'training',
    evaluate: nthWorkout(10),
    progress: (s) => ({ current: Math.min(10, completedDates(s).length), target: 10 }),
  },
  {
    id: 'workouts-50',
    title: 'First 50 workouts',
    description: 'Fifty completed sessions.',
    category: 'training',
    evaluate: nthWorkout(50),
    progress: (s) => ({ current: Math.min(50, completedDates(s).length), target: 50 }),
  },
  {
    id: 'workouts-100',
    title: '100 workouts',
    description: 'Triple digits.',
    category: 'training',
    evaluate: nthWorkout(100),
    progress: (s) => ({ current: Math.min(100, completedDates(s).length), target: 100 }),
  },
  {
    id: 'consistent-4',
    title: 'Four consistent weeks',
    description: 'Hit your weekly training goal four weeks running.',
    category: 'training',
    evaluate: (s) => consistentWeeksDate(s, 4),
  },
  {
    id: 'first-pr',
    title: 'First personal record',
    description: 'Beat a previous best on any lift.',
    category: 'training',
    evaluate: (s) => allPRDates(s)[0],
  },
  {
    id: 'prs-10',
    title: '10 personal records',
    description: 'Ten genuine PRs across your lifts.',
    category: 'training',
    evaluate: (s) => allPRDates(s)[9],
    progress: (s) => ({ current: Math.min(10, allPRDates(s).length), target: 10 }),
  },
  {
    id: 'protein-7',
    title: 'Protein ×7',
    description: 'Reached your protein target seven times.',
    category: 'nutrition',
    evaluate: (s) => proteinHitDates(s)[6],
    progress: (s) => ({ current: Math.min(7, proteinHitDates(s).length), target: 7 }),
  },
  {
    id: 'protein-30',
    title: 'Protein ×30',
    description: 'Reached your protein target thirty times.',
    category: 'nutrition',
    evaluate: (s) => proteinHitDates(s)[29],
    progress: (s) => ({ current: Math.min(30, proteinHitDates(s).length), target: 30 }),
  },
  {
    id: 'steps-7',
    title: 'Step goal ×7',
    description: 'Hit your daily step goal seven times.',
    category: 'consistency',
    evaluate: (s) => stepHitDates(s)[6],
    progress: (s) => ({ current: Math.min(7, stepHitDates(s).length), target: 7 }),
  },
  {
    id: 'lost-1',
    title: 'First kilo',
    description: 'Seven-day average weight 1 kg below your start.',
    category: 'progress',
    evaluate: (s) => trendLossDate(s, 1),
  },
  {
    id: 'lost-5',
    title: 'First 5 kg',
    description: 'Seven-day average weight 5 kg below your start.',
    category: 'progress',
    evaluate: (s) => trendLossDate(s, 5),
  },
  {
    id: 'goal',
    title: 'Goal weight reached',
    description: 'Your seven-day average reached your goal weight.',
    category: 'progress',
    evaluate: goalReachedDate,
  },
];

export function evaluateAchievements(s: Snapshot) {
  return ACHIEVEMENTS.map((a) => ({ def: a, unlockedOn: a.evaluate(s), progress: a.progress?.(s) }));
}
