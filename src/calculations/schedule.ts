import type {
  ActivitySession,
  Exercise,
  LocalDate,
  PlanDay,
  ScheduleOverride,
  WeekStart,
  WorkoutPlan,
  WorkoutSession,
} from '@/types';
import { addDays, startOfWeek, weekDates, weekIndex } from '@/utils/dates';
import { isNum } from '@/utils/format';
import { sessionVolume } from './strength';

export function plannedDay(
  plan: WorkoutPlan | undefined,
  date: LocalDate,
  weekStart: WeekStart,
  overrides: ScheduleOverride[] | Map<LocalDate, ScheduleOverride>,
): PlanDay | undefined {
  const ov = overrides instanceof Map ? overrides.get(date) : overrides.find((o) => o.localDate === date);
  if (ov) return ov.day;
  return plan?.days[weekIndex(date, weekStart)];
}

export const isTrainingKind = (k?: PlanDay['kind']) => k === 'strength' || k === 'cardio';

export type DayStatus =
  | 'completed'
  | 'in_progress'
  | 'skipped'
  | 'planned' // today or future, not done yet
  | 'missed' // only after the scheduled day has passed
  | 'rest'
  | 'optional'
  | 'extra' // trained on an unscheduled day
  | 'none';

export function dayStatus(p: {
  date: LocalDate;
  today: LocalDate;
  planned?: PlanDay;
  sessions: WorkoutSession[]; // sessions on this date
  activities: ActivitySession[]; // activities on this date
}): DayStatus {
  const { date, today, planned, sessions, activities } = p;
  const done = sessions.some((s) => s.status === 'completed');
  const inProg = sessions.some((s) => s.status === 'in_progress');
  const skipped = sessions.some((s) => s.status === 'skipped');
  const kind = planned?.kind;
  const cardioDone = activities.length > 0;

  if (inProg) return 'in_progress';
  if (kind === 'strength') {
    if (done) return 'completed';
    if (skipped) return 'skipped';
  } else if (kind === 'cardio') {
    if (done || cardioDone) return 'completed';
    if (skipped) return 'skipped';
  } else {
    if (done || cardioDone) return kind === 'optional' ? 'completed' : 'extra';
    if (kind === 'optional') return 'optional';
    if (kind === 'rest') return 'rest';
    return 'none';
  }
  return date < today ? 'missed' : 'planned';
}

export interface WeekTraining {
  dates: LocalDate[];
  statuses: DayStatus[];
  planned: (PlanDay | undefined)[];
  completed: number;
  plannedCount: number;
  target?: number;
  trainingMinutes: number;
  totalVolume: number;
  cardioSessions: number;
  cardioMinutes: number;
}

export function weekTraining(p: {
  date: LocalDate;
  today: LocalDate;
  weekStart: WeekStart;
  plan?: WorkoutPlan;
  overrides: ScheduleOverride[];
  sessions: WorkoutSession[];
  activities: ActivitySession[];
  exercises: Map<string, Exercise>;
  target?: number;
}): WeekTraining {
  const dates = weekDates(p.date, p.weekStart);
  const planned = dates.map((d) => plannedDay(p.plan, d, p.weekStart, p.overrides));
  const statuses = dates.map((d, i) =>
    dayStatus({
      date: d,
      today: p.today,
      planned: planned[i],
      sessions: p.sessions.filter((s) => s.localDate === d),
      activities: p.activities.filter((a) => a.localDate === d),
    }),
  );
  const inWeek = (d: LocalDate) => d >= dates[0] && d <= dates[6];
  const done = p.sessions.filter((s) => s.status === 'completed' && inWeek(s.localDate));
  const acts = p.activities.filter((a) => inWeek(a.localDate));
  const plannedCount = planned.filter((d) => isTrainingKind(d?.kind)).length;
  // Count completed strength sessions plus cardio-day completions (one per day).
  const cardioDaysDone = dates.filter((d, i) => planned[i]?.kind === 'cardio' && statuses[i] === 'completed' && !done.some((s) => s.localDate === d)).length;
  return {
    dates,
    statuses,
    planned,
    completed: done.length + cardioDaysDone,
    plannedCount,
    target: p.target,
    trainingMinutes:
      done.reduce((a, s) => a + (s.durationMin ?? 0), 0) + acts.reduce((a, x) => a + (x.durationMin ?? 0), 0),
    totalVolume: done.reduce((a, s) => a + sessionVolume(s, p.exercises), 0),
    cardioSessions: acts.length,
    cardioMinutes: acts.reduce((a, x) => a + (isNum(x.durationMin) ? x.durationMin : 0), 0),
  };
}

/**
 * Consecutive weeks meeting the weekly goal (target if set, else the planned count).
 * The current week only counts once the goal is met — an unfinished week never breaks the streak.
 */
export function consistencyStreak(p: {
  today: LocalDate;
  weekStart: WeekStart;
  goalFor: (weekStartDate: LocalDate) => number;
  completedFor: (weekStartDate: LocalDate) => number;
  maxWeeks?: number;
}): number {
  let ws = startOfWeek(p.today, p.weekStart);
  let streak = 0;
  const goalNow = p.goalFor(ws);
  if (goalNow > 0 && p.completedFor(ws) >= goalNow) streak++;
  for (let i = 0; i < (p.maxWeeks ?? 104); i++) {
    ws = addDays(ws, -7);
    const goal = p.goalFor(ws);
    if (goal <= 0) break;
    if (p.completedFor(ws) >= goal) streak++;
    else break;
  }
  return streak;
}
