import type {
  ActivitySession,
  DailyLog,
  Exercise,
  FoodEntry,
  LocalDate,
  Measurement,
  ScheduleOverride,
  UserSettings,
  WeighIn,
  WorkoutPlan,
  WorkoutSession,
} from '@/types';
import { addDays } from '@/utils/dates';
import { isNum } from '@/utils/format';
import { sum } from '@/utils/stats';
import { dailyExpenditure, dayNutrition, energyBalance, type DayNutrition, type EnergyBalance } from './energy';
import { formulaTdee, resolveTdee, trendTdee, type TdeeEstimate, type TrendTdeeResult } from './tdee';
import { trendWeightOn, sortByDate } from './weight';

/** Everything the analytics layer needs, loaded once and passed to pure functions. */
export interface Snapshot {
  settings: UserSettings;
  today: LocalDate;
  logs: Map<LocalDate, DailyLog>;
  weighIns: WeighIn[]; // sorted by date
  measurements: Measurement[]; // sorted by date
  food: Map<LocalDate, FoodEntry[]>;
  sessions: WorkoutSession[];
  activities: ActivitySession[];
  exercises: Map<string, Exercise>;
  plan?: WorkoutPlan;
  overrides: ScheduleOverride[];
}

export function buildSnapshot(p: {
  settings: UserSettings;
  today: LocalDate;
  logs: DailyLog[];
  weighIns: WeighIn[];
  measurements: Measurement[];
  food: FoodEntry[];
  sessions: WorkoutSession[];
  activities: ActivitySession[];
  exercises: Exercise[];
  plans: WorkoutPlan[];
  overrides: ScheduleOverride[];
}): Snapshot {
  const food = new Map<LocalDate, FoodEntry[]>();
  for (const f of p.food) {
    const arr = food.get(f.localDate) ?? [];
    arr.push(f);
    food.set(f.localDate, arr);
  }
  return {
    settings: p.settings,
    today: p.today,
    logs: new Map(p.logs.map((l) => [l.localDate, l])),
    weighIns: sortByDate(p.weighIns),
    measurements: sortByDate(p.measurements),
    food,
    sessions: p.sessions,
    activities: p.activities,
    exercises: new Map(p.exercises.map((e) => [e.id, e])),
    plan: p.plans.find((x) => x.id === p.settings.activePlanId) ?? p.plans[0],
    overrides: p.overrides,
  };
}

export function nutritionOn(s: Snapshot, date: LocalDate): DayNutrition {
  return dayNutrition(s.logs.get(date), s.food.get(date) ?? []);
}

export function intakeMap(s: Snapshot): Map<LocalDate, number> {
  const dates = new Set<LocalDate>([...s.logs.keys(), ...s.food.keys()]);
  const m = new Map<LocalDate, number>();
  for (const d of dates) {
    const c = nutritionOn(s, d).calories;
    if (isNum(c)) m.set(d, c);
  }
  return m;
}

/** Exercise calories for a day: the logged daily active total if present, else the sum of activity sessions. */
export function exerciseCaloriesOn(s: Snapshot, date: LocalDate): number | undefined {
  const log = s.logs.get(date);
  if (isNum(log?.activeCalories)) return log!.activeCalories;
  return sum(s.activities.filter((a) => a.localDate === date).map((a) => a.calories));
}

export function trendTdeeFor(s: Snapshot): TrendTdeeResult {
  return trendTdee({
    intake: intakeMap(s),
    weighIns: s.weighIns,
    end: addDays(s.today, -1),
    energyPerKg: s.settings.calc.energyPerKg,
  });
}

export function currentWeight(s: Snapshot): number | undefined {
  const latest = s.weighIns.filter((w) => w.localDate <= s.today).at(-1);
  if (!latest) return s.settings.startingWeightKg;
  return trendWeightOn(s.weighIns, latest.localDate)?.avg ?? latest.weightKg;
}

export function tdeeFor(s: Snapshot, trend?: TrendTdeeResult): TdeeEstimate {
  const formula = formulaTdee(s.settings, currentWeight(s));
  return resolveTdee(s.settings, formula, trend ?? trendTdeeFor(s));
}

export interface DayBalance {
  date: LocalDate;
  nutrition: DayNutrition;
  exerciseCalories?: number;
  expenditure?: number;
  exerciseAdded: number;
  balance?: EnergyBalance;
}

export function balanceOn(s: Snapshot, date: LocalDate, tdee: TdeeEstimate): DayBalance {
  const nutrition = nutritionOn(s, date);
  const exerciseCalories = exerciseCaloriesOn(s, date);
  const exp = dailyExpenditure(tdee.value, s.settings.calc.exerciseCalorieMode, exerciseCalories);
  return {
    date,
    nutrition,
    exerciseCalories,
    expenditure: exp.value,
    exerciseAdded: exp.exerciseAdded,
    balance: energyBalance(nutrition.calories, exp.value, s.settings.calc.maintenanceBand),
  };
}

const logHasData = (l: DailyLog) =>
  Object.entries(l).some(([k, v]) => !['localDate', 'updatedAt', 'nutritionMode'].includes(k) && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0));

/** Dates with any check-in data — weigh-in, daily metric, food, workout or activity. */
export function checkinDates(s: Snapshot): Set<LocalDate> {
  const set = new Set<LocalDate>();
  s.weighIns.forEach((w) => set.add(w.localDate));
  s.logs.forEach((l) => logHasData(l) && set.add(l.localDate));
  s.food.forEach((arr, d) => arr.length && set.add(d));
  s.sessions.forEach((x) => x.status === 'completed' && set.add(x.localDate));
  s.activities.forEach((a) => set.add(a.localDate));
  s.measurements.forEach((m) => set.add(m.localDate));
  return set;
}
