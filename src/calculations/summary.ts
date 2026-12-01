import type { LocalDate } from '@/types';
import { addDays, dateRange, daysBetween, weekIndex } from '@/utils/dates';
import { isNum } from '@/utils/format';
import { mean, sum } from '@/utils/stats';
import { summarizeBalance, withinCalorieRange, type BalanceSummary } from './energy';
import { isTrainingKind, plannedDay } from './schedule';
import { balanceOn, nutritionOn, type Snapshot } from './snapshot';
import { detectPRs, exerciseHistory, isRealPR, sessionVolume, strengthTrend, type TrendStatus } from './strength';
import type { TdeeEstimate } from './tdee';
import { measurementChange, trendWeightOn, weightRate } from './weight';

export interface PeriodSummary {
  start: LocalDate;
  end: LocalDate;
  days: number;
  weight: {
    startAvg?: number;
    endAvg?: number;
    change?: number;
    ratePerWeek?: number;
    ratePctPerWeek?: number;
    weighIns: number;
    waistChange?: number;
    waistLatest?: number;
  };
  nutrition: {
    daysLogged: number;
    avgCalories?: number;
    avgProtein?: number;
    avgCarbs?: number;
    avgFat?: number;
    daysInCalorieRange: number;
    calorieDaysJudged: number;
    proteinDaysHit: number;
    proteinDaysJudged: number;
    calorieTarget?: number;
    proteinTarget?: number;
  };
  energy: BalanceSummary;
  activity: {
    avgSteps?: number;
    stepDays: number;
    daysHitSteps: number;
    totalDistanceKm?: number;
    cardioSessions: number;
    cardioMinutes: number;
  };
  training: {
    completed: number;
    planned: number;
    plannedSoFar: number;
    skipped: number;
    volume: number;
    minutes: number;
    prs: { exerciseId: string; date: LocalDate }[];
    trends: { exerciseId: string; status: TrendStatus; changePct?: number }[];
  };
  recovery: {
    avgSleep?: number;
    avgSleepQuality?: number;
    avgEnergy?: number;
    avgSoreness?: number;
    avgStress?: number;
    avgRhr?: number;
    daysLogged: number;
  };
}

export function periodSummary(s: Snapshot, start: LocalDate, end: LocalDate, tdee: TdeeEstimate): PeriodSummary {
  const dates = dateRange(start, end);
  const settings = s.settings;
  const inRange = (d: LocalDate) => d >= start && d <= end;
  const logs = dates.map((d) => s.logs.get(d));

  // Weight — compare trailing 7-day averages at the start and end of the period.
  const startAvg = trendWeightOn(s.weighIns, addDays(start, -1))?.avg ?? trendWeightOn(s.weighIns, addDays(start, 6))?.avg;
  const endAvg = trendWeightOn(s.weighIns, end)?.avg;
  const rate = weightRate(s.weighIns, end, Math.max(14, dates.length));
  const waistNow = measurementChange(s.measurements, 'waist', undefined, end).latest;
  const waistBefore = measurementChange(s.measurements, 'waist', undefined, addDays(start, -1)).latest;
  const waistFirstIn = measurementChange(s.measurements, 'waist', start, end).first;
  const waistBase = waistBefore ?? (waistFirstIn && waistNow && waistFirstIn.date !== waistNow.date ? waistFirstIn : undefined);

  // Nutrition
  const nut = dates.map((d) => nutritionOn(s, d));
  const logged = nut.filter((n) => isNum(n.calories));
  const calJudged = logged.map((n) => withinCalorieRange(n.calories, settings.calorieTarget)).filter((v) => v !== undefined);
  const pt = settings.macroTargets.protein;
  const protJudged = nut.filter((n) => isNum(n.protein));

  // Activity
  const steps = logs.map((l) => l?.steps).filter(isNum);
  const acts = s.activities.filter((a) => inRange(a.localDate));
  const walkKm = sum(logs.map((l) => l?.walkingKm));
  const actKm = sum(acts.map((a) => a.distanceKm));
  const totalKm = isNum(walkKm) || isNum(actKm) ? (walkKm ?? 0) + (actKm ?? 0) : undefined;

  // Training
  const sessions = s.sessions.filter((x) => inRange(x.localDate));
  const done = sessions.filter((x) => x.status === 'completed');
  const plannedDays = dates.filter((d) => isTrainingKind(plannedDay(s.plan, d, settings.weekStart, s.overrides)?.kind));
  const exIds = [...new Set(done.flatMap((x) => x.exercises.map((e) => e.exerciseId)))];
  const prs: PeriodSummary['training']['prs'] = [];
  const trends: PeriodSummary['training']['trends'] = [];
  for (const id of exIds) {
    const hist = exerciseHistory(s.sessions.filter((x) => x.localDate <= end), id, s.exercises.get(id));
    const flags = detectPRs(hist);
    hist.filter((h) => inRange(h.date) && isRealPR(flags.get(h.sessionId))).forEach((h) => prs.push({ exerciseId: id, date: h.date }));
    const t = strengthTrend(hist);
    if (t.status !== 'insufficient') trends.push({ exerciseId: id, status: t.status, changePct: t.changePct });
  }

  const balances = dates.map((d) => {
    const b = balanceOn(s, d, tdee);
    return { date: d, intake: b.nutrition.calories, expenditure: b.expenditure, balance: b.balance?.balance };
  });

  const recLogs = logs.filter((l) => l && [l.sleepHours, l.energy, l.soreness, l.stress, l.sleepQuality].some(isNum));

  return {
    start,
    end,
    days: dates.length,
    weight: {
      startAvg,
      endAvg,
      change: isNum(startAvg) && isNum(endAvg) ? endAvg - startAvg : undefined,
      ratePerWeek: rate?.kgPerWeek,
      ratePctPerWeek: rate?.pctPerWeek,
      weighIns: s.weighIns.filter((w) => inRange(w.localDate)).length,
      waistChange: waistNow && waistBase && waistNow.date >= start ? waistNow.value - waistBase.value : undefined,
      waistLatest: waistNow?.value,
    },
    nutrition: {
      daysLogged: logged.length,
      avgCalories: mean(logged.map((n) => n.calories)),
      avgProtein: mean(nut.map((n) => n.protein)),
      avgCarbs: mean(nut.map((n) => n.carbs)),
      avgFat: mean(nut.map((n) => n.fat)),
      daysInCalorieRange: calJudged.filter(Boolean).length,
      calorieDaysJudged: calJudged.length,
      proteinDaysHit: isNum(pt) ? protJudged.filter((n) => n.protein! >= pt * 0.95).length : 0,
      proteinDaysJudged: isNum(pt) ? protJudged.length : 0,
      calorieTarget: settings.calorieTarget,
      proteinTarget: pt,
    },
    energy: summarizeBalance(balances),
    activity: {
      avgSteps: mean(steps),
      stepDays: steps.length,
      daysHitSteps: isNum(settings.activityTargets.steps) ? steps.filter((v) => v >= settings.activityTargets.steps!).length : 0,
      totalDistanceKm: totalKm,
      cardioSessions: acts.length,
      cardioMinutes: acts.reduce((a, x) => a + (x.durationMin ?? 0), 0),
    },
    training: {
      completed: done.length,
      planned: plannedDays.length,
      plannedSoFar: plannedDays.filter((d) => d <= s.today).length,
      skipped: sessions.filter((x) => x.status === 'skipped').length,
      volume: done.reduce((a, x) => a + sessionVolume(x, s.exercises), 0),
      minutes: done.reduce((a, x) => a + (x.durationMin ?? 0), 0),
      prs,
      trends,
    },
    recovery: {
      avgSleep: mean(logs.map((l) => l?.sleepHours)),
      avgSleepQuality: mean(logs.map((l) => l?.sleepQuality)),
      avgEnergy: mean(logs.map((l) => l?.energy)),
      avgSoreness: mean(logs.map((l) => l?.soreness)),
      avgStress: mean(logs.map((l) => l?.stress)),
      avgRhr: mean(logs.map((l) => l?.restingHr)),
      daysLogged: recLogs.length,
    },
  };
}

/** The most recent complete week (ending yesterday or the last day of last week). */
export function previousWeekRange(today: LocalDate, weekStart: 0 | 1): { start: LocalDate; end: LocalDate } {
  const idx = weekIndex(today, weekStart);
  const end = addDays(today, -(idx + 1));
  return { start: addDays(end, -6), end };
}

export function rollingRange(end: LocalDate, days: number) {
  return { start: addDays(end, -(days - 1)), end };
}

export const spanDays = (start: LocalDate, end: LocalDate) => daysBetween(start, end) + 1;
