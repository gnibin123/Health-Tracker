import type { ActivityLevel, LocalDate, Sex, UserSettings, WeighIn } from '@/types';
import { addDays, daysBetween, lastNDays } from '@/utils/dates';
import { isNum } from '@/utils/format';
import { linearRegression, mean } from '@/utils/stats';

export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export const ACTIVITY_LABELS: Record<ActivityLevel, { label: string; hint: string }> = {
  sedentary: { label: 'Mostly sitting', hint: 'Desk job, little walking' },
  light: { label: 'Lightly active', hint: 'Some walking, 1–3 workouts/week' },
  moderate: { label: 'Moderately active', hint: 'On your feet often, 3–5 workouts/week' },
  active: { label: 'Very active', hint: 'Physical job or hard training 6–7 days' },
  very_active: { label: 'Extremely active', hint: 'Athlete-level volume' },
};

/** Mifflin-St Jeor resting energy. Unspecified sex uses the midpoint of the two constants. */
export function mifflinStJeor(p: { weightKg?: number; heightCm?: number; age?: number; sex: Sex }): number | undefined {
  const { weightKg, heightCm, age, sex } = p;
  if (!isNum(weightKg) || !isNum(heightCm) || !isNum(age)) return undefined;
  if (weightKg <= 0 || heightCm <= 0 || age <= 0) return undefined;
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  const sexConst = sex === 'male' ? 5 : sex === 'female' ? -161 : -78;
  return base + sexConst;
}

export interface FormulaTdee {
  value: number;
  bmr: number;
  multiplier: number;
  sexAssumed: boolean;
}

export function formulaTdee(settings: Pick<UserSettings, 'age' | 'heightCm' | 'sex' | 'activityLevel'>, weightKg?: number): FormulaTdee | undefined {
  const bmr = mifflinStJeor({ weightKg, heightCm: settings.heightCm, age: settings.age, sex: settings.sex });
  if (bmr === undefined) return undefined;
  const multiplier = ACTIVITY_MULTIPLIERS[settings.activityLevel] ?? 1.375;
  return { value: bmr * multiplier, bmr, multiplier, sexAssumed: settings.sex === 'unspecified' };
}

export interface TrendTdeeInput {
  /** Daily intake by date (only days with logged calories). */
  intake: Map<LocalDate, number>;
  weighIns: WeighIn[];
  /** Last day of the window (normally yesterday — today is incomplete). */
  end: LocalDate;
  windowDays?: number;
  energyPerKg?: number;
  /** Days below this intake are treated as incomplete logging and ignored. */
  minPlausibleIntake?: number;
}

export type TrendTdeeResult =
  | {
      status: 'ok';
      value: number;
      low: number;
      high: number;
      avgIntake: number;
      weightSlopeKgPerWeek: number;
      intakeDays: number;
      weighInCount: number;
      weeksUsed: number;
      start: LocalDate;
      end: LocalDate;
    }
  | { status: 'insufficient'; reason: string; intakeDays: number; weighInCount: number; needIntakeDays: number; needWeeks: number };

export const TREND_MIN_INTAKE_DAYS = 18;
export const TREND_MIN_WEEKS = 3;

/**
 * Estimate expenditure from what you ate versus how your weight trend moved.
 * Uses weekly weight averages (not single weigh-ins) and ignores implausibly
 * low intake days, which usually mean a partly logged day.
 */
export function trendTdee(input: TrendTdeeInput): TrendTdeeResult {
  const windowDays = input.windowDays ?? 28;
  const energyPerKg = input.energyPerKg ?? 7700;
  const minIntake = input.minPlausibleIntake ?? 800;
  const dates = lastNDays(input.end, windowDays);
  const start = dates[0];

  const usableIntake = dates.map((d) => input.intake.get(d)).filter((v): v is number => isNum(v) && v >= minIntake);
  const inWindow = input.weighIns.filter((w) => w.localDate >= start && w.localDate <= input.end);

  // Weekly blocks, oldest first. Each needs >= 2 weigh-ins to be trustworthy.
  const blocks: { x: number; y: number }[] = [];
  for (let b = 0; b < Math.floor(windowDays / 7); b++) {
    const bStart = addDays(start, b * 7);
    const bEnd = addDays(bStart, 6);
    const ws = inWindow.filter((w) => w.localDate >= bStart && w.localDate <= bEnd);
    if (ws.length >= 2) {
      blocks.push({
        x: mean(ws.map((w) => daysBetween(start, w.localDate)))!,
        y: mean(ws.map((w) => w.weightKg))!,
      });
    }
  }

  if (usableIntake.length < TREND_MIN_INTAKE_DAYS || blocks.length < TREND_MIN_WEEKS) {
    const parts: string[] = [];
    if (usableIntake.length < TREND_MIN_INTAKE_DAYS)
      parts.push(`${TREND_MIN_INTAKE_DAYS - usableIntake.length} more days of complete calorie logs`);
    if (blocks.length < TREND_MIN_WEEKS)
      parts.push(`weigh-ins at least twice a week for ${TREND_MIN_WEEKS - blocks.length} more week${TREND_MIN_WEEKS - blocks.length === 1 ? '' : 's'}`);
    return {
      status: 'insufficient',
      reason: `Needs ${parts.join(' and ')} in the last ${windowDays} days.`,
      intakeDays: usableIntake.length,
      weighInCount: inWindow.length,
      needIntakeDays: TREND_MIN_INTAKE_DAYS,
      needWeeks: TREND_MIN_WEEKS,
    };
  }

  const reg = linearRegression(blocks)!;
  const avgIntake = mean(usableIntake)!;
  const value = avgIntake - reg.slope * energyPerKg;

  // Uncertainty: weight-trend noise (slope SE) combined with ±5% logging error.
  const slopeErr = (reg.slopeSE ?? Math.abs(reg.slope) * 0.5 + 0.01) * energyPerKg;
  const logErr = avgIntake * 0.05;
  const err = Math.max(100, Math.sqrt(slopeErr ** 2 + logErr ** 2));

  return {
    status: 'ok',
    value: round10(value),
    low: round10(value - err),
    high: round10(value + err),
    avgIntake,
    weightSlopeKgPerWeek: reg.slope * 7,
    intakeDays: usableIntake.length,
    weighInCount: inWindow.length,
    weeksUsed: blocks.length,
    start,
    end: input.end,
  };
}

const round10 = (v: number) => Math.round(v / 10) * 10;

export type TdeeSource = 'manual' | 'trend' | 'formula' | 'none';

export interface TdeeEstimate {
  value?: number;
  low?: number;
  high?: number;
  source: TdeeSource;
  label: string;
  explanation: string;
}

/**
 * Resolve the expenditure estimate to use. Order:
 *   manual mode → manual value (always wins);
 *   auto mode → trend-calibrated when enough data, else formula, else manual value as fallback.
 */
export function resolveTdee(
  settings: Pick<UserSettings, 'calc' | 'maintenanceCalories'>,
  formula: FormulaTdee | undefined,
  trend: TrendTdeeResult | undefined,
): TdeeEstimate {
  const manual = settings.maintenanceCalories;
  if (settings.calc.tdeeMode === 'manual' && isNum(manual)) {
    return {
      value: manual,
      source: 'manual',
      label: 'Your maintenance estimate',
      explanation: 'You set this value manually. It overrides automatic estimates.',
    };
  }
  if (trend?.status === 'ok') {
    return {
      value: trend.value,
      low: trend.low,
      high: trend.high,
      source: 'trend',
      label: 'Trend-calibrated estimate',
      explanation: `Based on ${trend.intakeDays} days of intake and ${trend.weeksUsed} weekly weight averages. Likely range ${trend.low}–${trend.high} kcal.`,
    };
  }
  if (formula) {
    const v = Math.round(formula.value / 10) * 10;
    return {
      value: v,
      low: Math.round((v * 0.9) / 10) * 10,
      high: Math.round((v * 1.1) / 10) * 10,
      source: 'formula',
      label: 'Formula estimate',
      explanation: `Mifflin-St Jeor × ${formula.multiplier} activity factor${formula.sexAssumed ? ' (sex not set, midpoint used)' : ''}. A starting point — typically within ±10%.`,
    };
  }
  if (isNum(manual)) {
    return {
      value: manual,
      source: 'manual',
      label: 'Your maintenance estimate',
      explanation: 'Using your entered maintenance calories.',
    };
  }
  return {
    source: 'none',
    label: 'No estimate yet',
    explanation: 'Add your age, height and weight, or enter your maintenance calories in Settings.',
  };
}
