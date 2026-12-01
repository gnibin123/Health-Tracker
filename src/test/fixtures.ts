import { buildSnapshot } from '@/calculations/snapshot';
import { defaultExercises, defaultPlan, defaultSettings } from '@/database/defaults';
import type { ActivitySession, DailyLog, ExerciseSet, FoodEntry, Measurement, UserSettings, WeighIn, WorkoutSession } from '@/types';
import { addDays } from '@/utils/dates';

let n = 0;
export const wi = (localDate: string, weightKg: number): WeighIn => ({ id: `w${n++}`, localDate, weightKg, updatedAt: '' });
export const log = (localDate: string, p: Partial<DailyLog> = {}): DailyLog => ({ localDate, updatedAt: '', ...p });
export const meas = (localDate: string, p: Partial<Measurement>): Measurement => ({ id: `m${n++}`, localDate, updatedAt: '', ...p });
export const food = (localDate: string, p: Partial<FoodEntry>): FoodEntry => ({ id: `f${n++}`, localDate, mealName: 'Lunch', foodName: 'x', createdAt: '', ...p });
export const set = (weight: number | undefined, reps: number, extra: Partial<ExerciseSet> = {}): ExerciseSet => ({ id: `s${n++}`, weight, reps, ...extra });
export const session = (localDate: string, exerciseId: string, sets: ExerciseSet[], extra: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id: `ws${n++}`,
  localDate,
  name: 'S',
  status: 'completed',
  exercises: [{ id: `se${n++}`, exerciseId, sets }],
  updatedAt: '',
  ...extra,
});
export const activity = (localDate: string, p: Partial<ActivitySession> = {}): ActivitySession => ({ id: `a${n++}`, localDate, type: 'walking', updatedAt: '', ...p });

export function settings(p: Partial<UserSettings> = {}): UserSettings {
  const d = defaultSettings();
  return {
    ...d,
    onboarded: true,
    age: 30,
    heightCm: 175,
    sex: 'male',
    startingWeightKg: 81,
    goalWeightKg: 75,
    calorieTarget: 1850,
    macroTargets: { protein: 140, carbs: 180, fat: 55 },
    activityTargets: { steps: 10000, weeklyWorkouts: 5, sleepHours: 8 },
    ...p,
    calc: { ...d.calc, ...p.calc },
  };
}

export function snap(p: Partial<Parameters<typeof buildSnapshot>[0]> & { today: string }) {
  return buildSnapshot({
    settings: settings(),
    logs: [],
    weighIns: [],
    measurements: [],
    food: [],
    sessions: [],
    activities: [],
    exercises: defaultExercises(),
    plans: [defaultPlan()],
    overrides: [],
    ...p,
  });
}

/** Linear weight series: one weigh-in per day from start for `days` days. */
export function weightSeries(start: string, days: number, startKg: number, kgPerDay: number, every = 1): WeighIn[] {
  const out: WeighIn[] = [];
  for (let i = 0; i < days; i += every) out.push(wi(addDays(start, i), Math.round((startKg + kgPerDay * i) * 100) / 100));
  return out;
}
