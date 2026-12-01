import { db } from '@/database/db';
import { dayNutrition } from '@/calculations/energy';
import { exerciseVolume } from '@/calculations/strength';
import type { DailyLog, FoodEntry } from '@/types';

export function toCsv(rows: (string | number | boolean | undefined | null)[][]): string {
  return rows
    .map((r) =>
      r
        .map((v) => {
          if (v === undefined || v === null) return '';
          const s = String(v);
          return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(','),
    )
    .join('\r\n');
}

/** One row per day: weight + nutrition (from the day's single source) + lifestyle. Missing stays blank. */
export async function dailyCsv(): Promise<string> {
  const [logs, weighIns, food] = await Promise.all([db.dailyLogs.toArray(), db.weighIns.toArray(), db.foodEntries.toArray()]);
  const byDate = new Map<string, { log?: DailyLog; weight?: number; food: FoodEntry[] }>();
  const get = (d: string) => byDate.get(d) ?? (byDate.set(d, { food: [] }), byDate.get(d)!);
  logs.forEach((l) => (get(l.localDate).log = l));
  weighIns.forEach((w) => (get(w.localDate).weight = w.weightKg));
  food.forEach((f) => get(f.localDate).food.push(f));
  const header = ['date', 'weight_kg', 'nutrition_source', 'calories', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'water_l', 'steps', 'walking_km', 'active_kcal', 'sleep_h', 'sleep_quality', 'energy', 'soreness', 'stress', 'resting_hr', 'hrv', 'supplements', 'alcohol_units', 'cheat_meal', 'notes'];
  const rows = [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, { log, weight, food }]) => {
      const n = dayNutrition(log, food);
      return [date, weight, n.source === 'none' ? '' : n.source, n.calories, n.protein, n.carbs, n.fat, n.fiber, log?.waterL, log?.steps, log?.walkingKm, log?.activeCalories, log?.sleepHours, log?.sleepQuality, log?.energy, log?.soreness, log?.stress, log?.restingHr, log?.hrv, log?.supplements?.join('; '), log?.alcoholUnits, log?.cheatMeal ? 'yes' : '', log?.notes];
    });
  return toCsv([header, ...rows]);
}

export async function workoutsCsv(): Promise<string> {
  const [sessions, exercises] = await Promise.all([db.sessions.toArray(), db.exercises.toArray()]);
  const exMap = new Map(exercises.map((e) => [e.id, e]));
  const header = ['date', 'session', 'status', 'duration_min', 'exercise', 'equipment', 'set', 'warmup', 'weight_kg', 'reps', 'rpe', 'rir', 'exercise_volume_kg', 'notes'];
  const rows: (string | number | undefined)[][] = [];
  for (const s of [...sessions].sort((a, b) => a.localDate.localeCompare(b.localDate))) {
    if (!s.exercises.length) rows.push([s.localDate, s.name, s.status, s.durationMin, '', '', '', '', '', '', '', '', '', s.skipReason ?? s.notes]);
    for (const se of s.exercises) {
      const ex = exMap.get(se.exerciseId);
      const vol = exerciseVolume(se.sets, ex);
      se.sets.forEach((set, i) => rows.push([s.localDate, s.name, s.status, s.durationMin, ex?.name ?? se.exerciseId, ex?.equipment, i + 1, set.isWarmup ? 'yes' : '', set.weight, set.reps, set.rpe, set.rir, i === 0 ? vol : '', set.notes]));
    }
  }
  return toCsv([header, ...rows]);
}

export async function measurementsCsv(): Promise<string> {
  const ms = (await db.measurements.toArray()).sort((a, b) => a.localDate.localeCompare(b.localDate));
  const custom = [...new Set(ms.flatMap((m) => Object.keys(m.custom ?? {})))];
  const header = ['date', 'waist_cm', 'chest_cm', 'arms_cm', 'forearms_cm', 'hips_cm', 'thighs_cm', 'calves_cm', 'body_fat_pct', ...custom.map((c) => `${c}_cm`)];
  return toCsv([header, ...ms.map((m) => [m.localDate, m.waist, m.chest, m.arms, m.forearms, m.hips, m.thighs, m.calves, m.bodyFatPct, ...custom.map((c) => m.custom?.[c])])]);
}
