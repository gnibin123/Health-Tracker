import { db } from '@/database/db';
import { defaultPlan, defaultTemplates } from '@/database/defaults';
import type { ActivitySession, DailyLog, FoodEntry, Measurement, WeighIn, WorkoutSession } from '@/types';
import { addDays, today as getToday, weekIndex } from '@/utils/dates';
import { nowIso, uid } from '@/utils/id';

/** Small deterministic PRNG so sample data is the same every time. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/**
 * Fills an empty database with eight weeks of plausible sample data so the app can be
 * explored. Labelled as sample data in the UI and removable with "Delete all data".
 */
export async function loadSampleData(weeks = 8) {
  const r = rng(42);
  const noise = (amp: number) => (r() - 0.5) * 2 * amp;
  const today = getToday();
  const start = addDays(today, -(weeks * 7));
  const plan = defaultPlan();
  const templates = new Map(defaultTemplates().map((t) => [t.id, t]));
  const baseLoads: Record<string, number> = {
    ex_bench_bb: 62.5, ex_incline_db: 22, ex_ohp_db: 18, ex_lateral_db: 8, ex_cable_fly: 15,
    ex_pulldown: 55, ex_row_bb: 60, ex_row_cable: 50, ex_face_pull: 20, ex_shrug_db: 28,
    ex_curl_bb: 30, ex_pushdown: 25, ex_hammer: 14, ex_oh_ext: 20, ex_wrist_curl: 12,
    ex_kb_swing: 20, ex_goblet: 20, ex_pushup: 0, ex_farmer: 26,
    ex_squat: 85, ex_rdl: 80, ex_leg_press: 140, ex_leg_curl: 40, ex_calf_standing: 60,
  };

  const logs: DailyLog[] = [];
  const weighIns: WeighIn[] = [];
  const food: FoodEntry[] = [];
  const sessions: WorkoutSession[] = [];
  const activities: ActivitySession[] = [];
  const measurements: Measurement[] = [];

  for (let i = 0; i <= weeks * 7; i++) {
    const d = addDays(start, i);
    const isToday = d === today;
    const trend = 82.4 - (0.42 / 7) * i;
    if (r() > 0.15) weighIns.push({ id: uid('w'), localDate: d, weightKg: Math.round((trend + noise(0.45)) * 10) / 10, timeOfDay: 'morning', updatedAt: nowIso() });
    if (i % 7 === 0) measurements.push({ id: uid('m'), localDate: d, waist: Math.round((91 - i * 0.045 + noise(0.3)) * 10) / 10, chest: 104 + noise(0.4), arms: 36.5 + noise(0.2), updatedAt: nowIso() });
    if (isToday) {
      logs.push({ localDate: d, nutritionMode: 'meals', sleepHours: 7.25, energy: 4, steps: 4200, supplements: ['Creatine'], updatedAt: nowIso() });
      food.push(
        { id: uid('f'), localDate: d, mealName: 'Breakfast', foodName: 'Oats with whey', quantity: '1 bowl', calories: 430, protein: 34, carbs: 52, fat: 8, createdAt: nowIso() },
        { id: uid('f'), localDate: d, mealName: 'Lunch', foodName: 'Chicken, rice and salad', quantity: '1 plate', calories: 620, protein: 52, carbs: 68, fat: 14, createdAt: nowIso() },
      );
      continue;
    }
    const mealDay = i % 5 === 0;
    const cal = Math.round(1850 + noise(220) + (weekIndex(d, 1) >= 5 ? 180 : 0));
    const log: DailyLog = {
      localDate: d,
      steps: Math.round(9800 + noise(3500)),
      sleepHours: Math.round((7.2 + noise(0.9)) * 4) / 4,
      sleepQuality: Math.min(5, Math.max(1, Math.round(3.6 + noise(1.2)))),
      energy: Math.min(5, Math.max(1, Math.round(3.7 + noise(1.1)))),
      soreness: Math.min(5, Math.max(1, Math.round(2.3 + noise(1.2)))),
      stress: Math.min(5, Math.max(1, Math.round(2.4 + noise(1)))),
      restingHr: Math.round(60 + noise(3)),
      waterL: Math.round((2.6 + noise(0.6)) * 10) / 10,
      supplements: r() > 0.1 ? ['Creatine', 'Whey protein'] : ['Creatine'],
      updatedAt: nowIso(),
    };
    if (mealDay) {
      log.nutritionMode = 'meals';
      const meals: [string, string, number, number, number, number][] = [
        ['Breakfast', 'Greek yogurt and oats', 380, 30, 45, 7],
        ['Lunch', 'Paneer wrap', 610, 32, 58, 26],
        ['Snack', 'Whey protein', 120, 24, 3, 2],
        ['Dinner', 'Chicken curry with chapathi', 720, 55, 70, 20],
      ];
      for (const [mealName, foodName, kc, p, c, f] of meals) food.push({ id: uid('f'), localDate: d, mealName, foodName, calories: kc + Math.round(noise(40)), protein: p, carbs: c, fat: f, createdAt: nowIso() });
    } else {
      Object.assign(log, { nutritionMode: 'totals', calories: cal, protein: Math.round(138 + noise(22)), carbs: Math.round(185 + noise(35)), fat: Math.round(56 + noise(10)), fiber: Math.round(27 + noise(6)) });
    }
    logs.push(log);

    const day = plan.days[weekIndex(d, 1)];
    const week = Math.floor(i / 7);
    if ((day.kind === 'strength' || day.kind === 'cardio') && r() > 0.08) {
      const tpl = day.templateId ? templates.get(day.templateId) : undefined;
      const startTime = new Date(`${d}T18:00:00`).toISOString();
      sessions.push({
        id: uid('ws'),
        localDate: d,
        templateId: tpl?.id,
        name: day.name,
        status: 'completed',
        startTime,
        endTime: new Date(new Date(startTime).getTime() + 58 * 60000).toISOString(),
        durationMin: Math.round(52 + noise(10)),
        updatedAt: nowIso(),
        exercises: (tpl?.exercises ?? []).map((te) => {
          const base = baseLoads[te.exerciseId] ?? 20;
          const load = base === 0 ? undefined : Math.round((base * (1 + week * 0.012)) / 2.5) * 2.5;
          return {
            id: uid('se'),
            exerciseId: te.exerciseId,
            sets: [
              ...(te.exerciseId === 'ex_bench_bb' || te.exerciseId === 'ex_squat' ? [{ id: uid('set'), weight: load ? Math.round(load * 0.6) : undefined, reps: 10, isWarmup: true }] : []),
              ...Array.from({ length: te.targetSets ?? 3 }, (_, k) => ({ id: uid('set'), weight: load, reps: Math.max(5, Math.round(9 - k + noise(1))), rpe: 7 + k })),
            ],
          };
        }),
      });
    } else if (day.kind === 'strength' || day.kind === 'cardio') {
      sessions.push({ id: uid('ws'), localDate: d, name: day.name, status: 'skipped', skipReason: 'Busy day', exercises: [], updatedAt: nowIso() });
    }
    if (day.kind === 'optional' && r() > 0.35) {
      const type = r() > 0.5 ? 'badminton' : 'swimming';
      activities.push({ id: uid('act'), localDate: d, type, durationMin: Math.round(45 + noise(15)), intensity: 'moderate', calories: Math.round(320 + noise(60)), updatedAt: nowIso() });
    }
    if (r() > 0.75) activities.push({ id: uid('act'), localDate: d, type: 'walking', durationMin: 35, distanceKm: 3.2, intensity: 'easy', updatedAt: nowIso() });
  }

  // Never overwrite anything the user already logged.
  const [wDates, lDates, mDates, fDates] = await Promise.all([
    db.weighIns.toArray().then((x) => new Set(x.map((w) => w.localDate))),
    db.dailyLogs.toArray().then((x) => new Set(x.map((l) => l.localDate))),
    db.measurements.toArray().then((x) => new Set(x.map((m) => m.localDate))),
    db.foodEntries.toArray().then((x) => new Set(x.map((f) => f.localDate))),
  ]);
  await db.transaction('rw', [db.dailyLogs, db.weighIns, db.foodEntries, db.sessions, db.activities, db.measurements, db.meta], async () => {
    await db.dailyLogs.bulkPut(logs.filter((l) => !lDates.has(l.localDate)));
    await db.weighIns.bulkPut(weighIns.filter((w) => !wDates.has(w.localDate)));
    await db.foodEntries.bulkPut(food.filter((f) => !fDates.has(f.localDate) && !lDates.has(f.localDate)));
    await db.sessions.bulkPut(sessions);
    await db.activities.bulkPut(activities);
    await db.measurements.bulkPut(measurements.filter((m) => !mDates.has(m.localDate)));
    await db.meta.put({ key: 'sampleData', value: { loadedAt: nowIso() } });
  });
}

/** True when there is little enough data that sample data can be offered without confusion. */
export async function isDatabaseEmpty() {
  const [logs, weighIns, sessions, food] = await Promise.all([db.dailyLogs.count(), db.weighIns.count(), db.sessions.count(), db.foodEntries.count()]);
  return logs === 0 && sessions === 0 && food === 0 && weighIns <= 1;
}
