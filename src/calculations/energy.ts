import type { DailyLog, ExerciseCalorieMode, FoodEntry, NutritionMode } from '@/types';
import { isNum } from '@/utils/format';
import { mean, sum } from '@/utils/stats';

export interface DayNutrition {
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  fiber?: number;
  /** Which entry mode supplied these numbers. */
  source: NutritionMode | 'none';
  mode: NutritionMode;
  mealCount: number;
}

const hasTotals = (log?: DailyLog) =>
  !!log && [log.calories, log.protein, log.carbs, log.fat].some(isNum);

/** Pick the day's source of truth. Explicit choice wins; otherwise meals if only meals exist. */
export function resolveNutritionMode(log: DailyLog | undefined, entries: FoodEntry[]): NutritionMode {
  if (log?.nutritionMode) return log.nutritionMode;
  if (entries.length > 0 && !hasTotals(log)) return 'meals';
  return 'totals';
}

export function sumFoodEntries(entries: FoodEntry[]) {
  return {
    calories: sum(entries.map((e) => e.calories)),
    protein: sum(entries.map((e) => e.protein)),
    carbs: sum(entries.map((e) => e.carbs)),
    fat: sum(entries.map((e) => e.fat)),
  };
}

/**
 * Nutrition for one day from exactly one source — never totals + meals added together.
 * Fiber is only recorded at day level, so it is read from the log in both modes.
 */
export function dayNutrition(log: DailyLog | undefined, entries: FoodEntry[]): DayNutrition {
  const mode = resolveNutritionMode(log, entries);
  if (mode === 'meals') {
    const t = sumFoodEntries(entries);
    return { ...t, fiber: log?.fiber, source: entries.length ? 'meals' : 'none', mode, mealCount: entries.length };
  }
  const any = hasTotals(log);
  return {
    calories: log?.calories,
    protein: log?.protein,
    carbs: log?.carbs,
    fat: log?.fat,
    fiber: log?.fiber,
    source: any ? 'totals' : 'none',
    mode,
    mealCount: entries.length,
  };
}

export type BalanceState = 'deficit' | 'maintenance' | 'surplus';

export interface EnergyBalance {
  intake: number;
  expenditure: number;
  /** intake − expenditure. Negative = estimated deficit. */
  balance: number;
  state: BalanceState;
}

export function classifyBalance(balance: number, band = 150): BalanceState {
  if (balance < -band) return 'deficit';
  if (balance > band) return 'surplus';
  return 'maintenance';
}

/** Estimated daily expenditure. Exercise calories are only added in the explicit `add_logged` mode. */
export function dailyExpenditure(
  tdee: number | undefined,
  mode: ExerciseCalorieMode,
  exerciseCalories: number | undefined,
): { value?: number; exerciseAdded: number } {
  if (!isNum(tdee)) return { value: undefined, exerciseAdded: 0 };
  if (mode === 'add_logged' && isNum(exerciseCalories) && exerciseCalories > 0) {
    return { value: tdee + exerciseCalories, exerciseAdded: exerciseCalories };
  }
  return { value: tdee, exerciseAdded: 0 };
}

export function energyBalance(intake: number | undefined, expenditure: number | undefined, band = 150): EnergyBalance | undefined {
  if (!isNum(intake) || !isNum(expenditure)) return undefined;
  const balance = intake - expenditure;
  return { intake, expenditure, balance, state: classifyBalance(balance, band) };
}

/** Calories left against the *intake target*. Not the same thing as a deficit. */
export function remainingAgainstTarget(target: number | undefined, consumed: number | undefined): number | undefined {
  if (!isNum(target)) return undefined;
  return target - (isNum(consumed) ? consumed : 0);
}

export interface BalanceDay {
  date: string;
  intake?: number;
  expenditure?: number;
  balance?: number;
}

export interface BalanceSummary {
  daysWithData: number;
  cumulative?: number;
  avgIntake?: number;
  avgBalance?: number;
}

export function summarizeBalance(days: BalanceDay[]): BalanceSummary {
  const withData = days.filter((d) => isNum(d.balance));
  return {
    daysWithData: withData.length,
    cumulative: sum(withData.map((d) => d.balance)),
    avgIntake: mean(days.map((d) => d.intake)),
    avgBalance: mean(withData.map((d) => d.balance)),
  };
}

/** Theoretical fat-mass equivalent of an energy balance. A conversion, not a measurement. */
export function fatEquivalentKg(balance: number | undefined, energyPerKg = 7700): number | undefined {
  if (!isNum(balance)) return undefined;
  return balance / energyPerKg;
}

export interface MacroProgress {
  consumed?: number;
  target?: number;
  remaining?: number;
  pct?: number; // 0–1+, undefined without target
}

export function macroProgress(consumed: number | undefined, target: number | undefined): MacroProgress {
  if (!isNum(target) || target <= 0) return { consumed, target: undefined };
  const c = isNum(consumed) ? consumed : undefined;
  return { consumed: c, target, remaining: target - (c ?? 0), pct: c === undefined ? 0 : c / target };
}

/** Share of calories from each macro (4/4/9 kcal per g). */
export function macroDistribution(p?: number, c?: number, f?: number) {
  if (!isNum(p) && !isNum(c) && !isNum(f)) return undefined;
  const pk = (p ?? 0) * 4;
  const ck = (c ?? 0) * 4;
  const fk = (f ?? 0) * 9;
  const total = pk + ck + fk;
  if (total <= 0) return undefined;
  return { protein: pk / total, carbs: ck / total, fat: fk / total, totalKcal: total };
}

/** Within ±tolerance of a calorie target (default ±10%). */
export function withinCalorieRange(intake: number | undefined, target: number | undefined, tolerance = 0.1): boolean | undefined {
  if (!isNum(intake) || !isNum(target) || target <= 0) return undefined;
  return Math.abs(intake - target) <= target * tolerance;
}
