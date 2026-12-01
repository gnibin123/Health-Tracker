import type {
  ActivitySession,
  DailyLog,
  Exercise,
  ExerciseSet,
  FoodEntry,
  FoodPreset,
  LocalDate,
  Measurement,
  PlanDay,
  ProgressPhoto,
  SessionExercise,
  UserSettings,
  WeighIn,
  WorkoutPlan,
  WorkoutSession,
  WorkoutTemplate,
} from '@/types';
import { nowIso, uid } from '@/utils/id';
import { db, guard } from './db';
import { defaultSettings } from './defaults';

/** Undo handle returned by destructive operations. */
export type Restore = () => Promise<void>;

/** Remove keys whose value is undefined / empty so missing never becomes zero or "". */
export function compact<T extends object>(obj: T): T {
  const out = { ...obj } as Record<string, unknown>;
  for (const k of Object.keys(out)) {
    const v = out[k];
    if (v === undefined || v === null || (typeof v === 'number' && Number.isNaN(v)) || v === '') delete out[k];
  }
  return out as T;
}

// ——— Settings ———

export async function getSettings(): Promise<UserSettings> {
  return (await db.settings.get('user')) ?? defaultSettings();
}

export async function saveSettings(patch: Partial<UserSettings>): Promise<UserSettings> {
  return guard(async () => {
    const cur = await getSettings();
    const next: UserSettings = {
      ...cur,
      ...patch,
      calc: { ...cur.calc, ...patch.calc },
      display: { ...cur.display, ...patch.display },
      macroTargets: patch.macroTargets ? compact(patch.macroTargets) : cur.macroTargets,
      activityTargets: patch.activityTargets ? compact(patch.activityTargets) : cur.activityTargets,
      id: 'user',
      updatedAt: nowIso(),
    };
    await db.settings.put(next);
    return next;
  });
}

// ——— Daily log ———

const DATA_KEYS_IGNORED = new Set(['localDate', 'updatedAt']);

function isEmptyLog(l: DailyLog) {
  return Object.entries(l).every(
    ([k, v]) => DATA_KEYS_IGNORED.has(k) || v === undefined || (Array.isArray(v) && v.length === 0),
  );
}

/**
 * Merge a patch into the day's single log record. Keys set to `undefined` are cleared.
 * Returns the previous record for undo.
 */
export async function upsertDailyLog(localDate: LocalDate, patch: Partial<DailyLog>): Promise<DailyLog | undefined> {
  return guard(() =>
    db.transaction('rw', db.dailyLogs, async () => {
      const prev = await db.dailyLogs.get(localDate);
      const merged = { ...(prev ?? {}), ...patch, localDate } as DailyLog;
      for (const [k, v] of Object.entries(patch)) if (v === undefined) delete (merged as unknown as Record<string, unknown>)[k];
      const next = compact({ ...merged, updatedAt: nowIso() });
      if (isEmptyLog(next)) await db.dailyLogs.delete(localDate);
      else await db.dailyLogs.put(next);
      return prev;
    }),
  );
}

export async function deleteDailyLog(localDate: LocalDate): Promise<Restore> {
  const prev = await db.dailyLogs.get(localDate);
  await guard(() => db.dailyLogs.delete(localDate));
  return async () => {
    if (prev) await db.dailyLogs.put(prev);
  };
}

/** Restore exactly the given previous state (used by undo). */
export async function restoreDailyLog(localDate: LocalDate, prev: DailyLog | undefined) {
  if (prev) await db.dailyLogs.put(prev);
  else await db.dailyLogs.delete(localDate);
}

// ——— Weigh-ins (one per date) ———

export async function getWeighIn(localDate: LocalDate) {
  return db.weighIns.where('localDate').equals(localDate).first();
}

export async function setWeighIn(
  localDate: LocalDate,
  weightKg: number | undefined,
  extra: Partial<Pick<WeighIn, 'timeOfDay' | 'notes'>> = {},
): Promise<WeighIn | undefined> {
  return guard(() =>
    db.transaction('rw', db.weighIns, async () => {
      const prev = await db.weighIns.where('localDate').equals(localDate).first();
      if (weightKg === undefined || !Number.isFinite(weightKg)) {
        if (prev) await db.weighIns.delete(prev.id);
        return prev;
      }
      await db.weighIns.put(compact({ ...prev, ...extra, id: prev?.id ?? uid('w'), localDate, weightKg, updatedAt: nowIso() }));
      return prev;
    }),
  );
}

export async function deleteWeighIn(id: string): Promise<Restore> {
  const prev = await db.weighIns.get(id);
  await guard(() => db.weighIns.delete(id));
  return async () => {
    if (prev) await db.weighIns.put(prev);
  };
}

// ——— Measurements (one record per date) ———

export async function upsertMeasurement(localDate: LocalDate, patch: Partial<Measurement>): Promise<Measurement | undefined> {
  return guard(() =>
    db.transaction('rw', db.measurements, async () => {
      const prev = await db.measurements.where('localDate').equals(localDate).first();
      const merged = { ...(prev ?? {}), ...patch } as Measurement;
      for (const [k, v] of Object.entries(patch)) if (v === undefined) delete (merged as unknown as Record<string, unknown>)[k];
      if (merged.custom) {
        merged.custom = Object.fromEntries(Object.entries(merged.custom).filter(([, v]) => Number.isFinite(v)));
        if (!Object.keys(merged.custom).length) delete merged.custom;
      }
      const next = compact({ ...merged, id: prev?.id ?? uid('m'), localDate, updatedAt: nowIso() });
      const hasData = Object.keys(next).some((k) => !['id', 'localDate', 'updatedAt'].includes(k));
      if (!hasData) {
        if (prev) await db.measurements.delete(prev.id);
      } else await db.measurements.put(next);
      return prev;
    }),
  );
}

export async function deleteMeasurement(id: string): Promise<Restore> {
  const prev = await db.measurements.get(id);
  await guard(() => db.measurements.delete(id));
  return async () => {
    if (prev) await db.measurements.put(prev);
  };
}

// ——— Food ———

export async function addFoodEntry(e: Omit<FoodEntry, 'id' | 'createdAt'>): Promise<FoodEntry> {
  const entry = compact({ ...e, id: uid('f'), createdAt: nowIso() }) as FoodEntry;
  await guard(() => db.foodEntries.put(entry));
  return entry;
}

export async function updateFoodEntry(id: string, patch: Partial<FoodEntry>) {
  await guard(async () => {
    const prev = await db.foodEntries.get(id);
    if (!prev) return;
    const merged = { ...prev, ...patch } as FoodEntry;
    for (const [k, v] of Object.entries(patch)) if (v === undefined) delete (merged as unknown as Record<string, unknown>)[k];
    await db.foodEntries.put(compact(merged));
  });
}

export async function deleteFoodEntry(id: string): Promise<Restore> {
  const prev = await db.foodEntries.get(id);
  await guard(() => db.foodEntries.delete(id));
  return async () => {
    if (prev) await db.foodEntries.put(prev);
  };
}

export async function setNutritionMode(localDate: LocalDate, mode: DailyLog['nutritionMode']) {
  await upsertDailyLog(localDate, { nutritionMode: mode });
}

export async function savePreset(p: Omit<FoodPreset, 'id' | 'updatedAt' | 'useCount'> & { id?: string; useCount?: number }) {
  const preset: FoodPreset = { ...p, id: p.id ?? uid('fp'), useCount: p.useCount ?? 0, updatedAt: nowIso() };
  await guard(() => db.foodPresets.put(preset));
  return preset;
}

export async function deletePreset(id: string): Promise<Restore> {
  const prev = await db.foodPresets.get(id);
  await guard(() => db.foodPresets.delete(id));
  return async () => {
    if (prev) await db.foodPresets.put(prev);
  };
}

/** Add a preset's items as food entries. Switches the day to meal mode if it has no totals. */
export async function logPreset(localDate: LocalDate, mealName: string, preset: FoodPreset, multiplier = 1) {
  return guard(() =>
    db.transaction('rw', db.foodEntries, db.foodPresets, db.dailyLogs, async () => {
      const ids: string[] = [];
      for (const it of preset.items) {
        const scale = (v?: number) => (v === undefined ? undefined : Math.round(v * multiplier * 10) / 10);
        const e = compact({
          id: uid('f'),
          localDate,
          mealName,
          foodName: it.foodName,
          quantity: multiplier === 1 ? it.quantity : `${multiplier} × ${it.quantity ?? 'serving'}`,
          calories: scale(it.calories),
          protein: scale(it.protein),
          carbs: scale(it.carbs),
          fat: scale(it.fat),
          createdAt: nowIso(),
        }) as FoodEntry;
        await db.foodEntries.put(e);
        ids.push(e.id);
      }
      await db.foodPresets.update(preset.id, { useCount: (preset.useCount ?? 0) + 1 });
      const log = await db.dailyLogs.get(localDate);
      if (!log?.nutritionMode && !(log && [log.calories, log.protein, log.carbs, log.fat].some((v) => v !== undefined))) {
        await db.dailyLogs.put({ ...(log ?? {}), localDate, nutritionMode: 'meals', updatedAt: nowIso() } as DailyLog);
      }
      return ids;
    }),
  );
}

/** Copy all food entries from one date's meal (or whole day) to another date. */
export async function repeatMeals(fromDate: LocalDate, toDate: LocalDate, mealName?: string) {
  const src = await db.foodEntries.where('localDate').equals(fromDate).toArray();
  const pick = mealName ? src.filter((e) => e.mealName === mealName) : src;
  const copies = pick.map((e) => ({ ...e, id: uid('f'), localDate: toDate, createdAt: nowIso() }));
  await guard(() => db.foodEntries.bulkPut(copies));
  return copies.length;
}

// ——— Exercises / templates / plans ———

export async function saveExercise(e: Omit<Exercise, 'id'> & { id?: string }) {
  const ex = compact({ ...e, id: e.id ?? uid('ex') }) as Exercise;
  await guard(() => db.exercises.put(ex));
  return ex;
}

export async function saveTemplate(t: Omit<WorkoutTemplate, 'id' | 'updatedAt'> & { id?: string }) {
  const tpl: WorkoutTemplate = { ...t, id: t.id ?? uid('tpl'), updatedAt: nowIso() };
  await guard(() => db.templates.put(tpl));
  return tpl;
}

export async function deleteTemplate(id: string): Promise<Restore> {
  const prev = await db.templates.get(id);
  await guard(() => db.templates.delete(id));
  return async () => {
    if (prev) await db.templates.put(prev);
  };
}

export async function savePlan(p: Omit<WorkoutPlan, 'updatedAt' | 'id'> & { id?: string }) {
  if (p.days.length !== 7) throw new Error('A weekly plan needs exactly 7 days.');
  const plan: WorkoutPlan = { ...p, id: p.id ?? uid('plan'), updatedAt: nowIso() };
  await guard(() => db.plans.put(plan));
  return plan;
}

export async function deletePlan(id: string): Promise<Restore> {
  const prev = await db.plans.get(id);
  await guard(() => db.plans.delete(id));
  return async () => {
    if (prev) await db.plans.put(prev);
  };
}

export async function setOverride(localDate: LocalDate, day: PlanDay | undefined) {
  await guard(async () => {
    if (!day) await db.overrides.delete(localDate);
    else await db.overrides.put({ localDate, day });
  });
}

// ——— Workout sessions ———

export function newSet(prev?: ExerciseSet): ExerciseSet {
  return compact({ id: uid('set'), weight: prev?.weight, reps: prev?.reps, isWarmup: prev?.isWarmup ? true : undefined }) as ExerciseSet;
}

export function sessionExerciseFromTemplate(exerciseId: string, sets = 3, history?: SessionExercise): SessionExercise {
  // Pre-fill from the previous session's working sets where available.
  const prevSets = history?.sets.filter((s) => !s.isWarmup) ?? [];
  return {
    id: uid('se'),
    exerciseId,
    sets: Array.from({ length: Math.max(1, sets) }, (_, i) => {
      const p = prevSets[i] ?? prevSets[prevSets.length - 1];
      return compact({ id: uid('set'), weight: p?.weight, reps: p?.reps }) as ExerciseSet;
    }),
  };
}

/** Most recent completed occurrence of an exercise before a date. */
export async function lastPerformance(exerciseId: string, beforeDate?: LocalDate, excludeSessionId?: string) {
  const sessions = await db.sessions.where('status').equals('completed').toArray();
  const sorted = sessions
    .filter((s) => s.id !== excludeSessionId && (!beforeDate || s.localDate <= beforeDate))
    .sort((a, b) => b.localDate.localeCompare(a.localDate) || (b.endTime ?? '').localeCompare(a.endTime ?? ''));
  for (const s of sorted) {
    const se = s.exercises.find((e) => e.exerciseId === exerciseId && e.sets.length);
    if (se) return { session: s, exercise: se };
  }
  return undefined;
}

export async function startSession(p: { localDate: LocalDate; name: string; template?: WorkoutTemplate }): Promise<WorkoutSession> {
  return guard(async () => {
    const existing = await db.sessions.where('status').equals('in_progress').first();
    if (existing) return existing;
    const exercises: SessionExercise[] = [];
    for (const te of p.template?.exercises ?? []) {
      const last = await lastPerformance(te.exerciseId, p.localDate);
      const se = sessionExerciseFromTemplate(te.exerciseId, te.targetSets ?? 3, last?.exercise);
      if (te.supersetGroup) se.supersetGroup = te.supersetGroup;
      exercises.push(se);
    }
    const s: WorkoutSession = {
      id: uid('ws'),
      localDate: p.localDate,
      templateId: p.template?.id,
      name: p.name,
      status: 'in_progress',
      startTime: nowIso(),
      exercises,
      updatedAt: nowIso(),
    };
    await db.sessions.put(s);
    return s;
  });
}

export async function saveSession(s: WorkoutSession) {
  await guard(() => db.sessions.put({ ...s, updatedAt: nowIso() }));
}

export async function completeSession(s: WorkoutSession, durationMin?: number) {
  const end = new Date();
  const computed = s.startTime ? Math.round((end.getTime() - new Date(s.startTime).getTime()) / 60000) : undefined;
  // Drop sets the user never filled in; keep everything else.
  const exercises = s.exercises
    .map((e) => ({ ...e, sets: e.sets.filter((x) => x.reps !== undefined || x.weight !== undefined) }))
    .filter((e) => e.sets.length);
  const done: WorkoutSession = {
    ...s,
    exercises,
    status: 'completed',
    endTime: s.endTime ?? end.toISOString(),
    durationMin: durationMin ?? s.durationMin ?? (computed !== undefined ? Math.min(computed, 300) : undefined),
    updatedAt: nowIso(),
  };
  await guard(() => db.sessions.put(done));
  return done;
}

export async function skipSession(localDate: LocalDate, name: string, reason?: string, templateId?: string) {
  const s: WorkoutSession = compact({
    id: uid('ws'),
    localDate,
    name,
    templateId,
    status: 'skipped' as const,
    skipReason: reason,
    exercises: [],
    updatedAt: nowIso(),
  });
  await guard(() => db.sessions.put(s));
  return s;
}

export async function deleteSession(id: string): Promise<Restore> {
  const prev = await db.sessions.get(id);
  await guard(() => db.sessions.delete(id));
  return async () => {
    if (prev) await db.sessions.put(prev);
  };
}

/** Save an existing session's exercise list as a reusable template. */
export async function templateFromSession(s: WorkoutSession, name: string) {
  return saveTemplate({
    name,
    exercises: s.exercises.map((e) =>
      compact({ exerciseId: e.exerciseId, targetSets: e.sets.filter((x) => !x.isWarmup).length || e.sets.length, supersetGroup: e.supersetGroup }),
    ),
  });
}

// ——— Activities ———

export async function saveActivity(a: Omit<ActivitySession, 'id' | 'updatedAt'> & { id?: string }) {
  const act = compact({ ...a, id: a.id ?? uid('act'), updatedAt: nowIso() }) as ActivitySession;
  await guard(() => db.activities.put(act));
  return act;
}

export async function deleteActivity(id: string): Promise<Restore> {
  const prev = await db.activities.get(id);
  await guard(() => db.activities.delete(id));
  return async () => {
    if (prev) await db.activities.put(prev);
  };
}

// ——— Photos ———

export async function addPhoto(p: Omit<ProgressPhoto, 'id' | 'createdAt'>) {
  const photo: ProgressPhoto = { ...p, id: uid('ph'), createdAt: nowIso() };
  await guard(() => db.photos.put(photo));
  return photo;
}

export async function deletePhoto(id: string): Promise<Restore> {
  const prev = await db.photos.get(id);
  await guard(() => db.photos.delete(id));
  return async () => {
    if (prev) await db.photos.put(prev);
  };
}

// ——— Danger zone ———

export async function deleteAllData() {
  await guard(() =>
    db.transaction('rw', db.tables, async () => {
      await Promise.all(db.tables.map((t) => t.clear()));
    }),
  );
  // Re-seed library defaults so the app keeps working.
  const { defaultExercises, defaultPlan, defaultPresets, defaultSettings, defaultTemplates } = await import('./defaults');
  await db.transaction('rw', db.tables, async () => {
    await db.settings.put(defaultSettings());
    await db.exercises.bulkPut(defaultExercises());
    await db.templates.bulkPut(defaultTemplates());
    await db.plans.put(defaultPlan());
    await db.foodPresets.bulkPut(defaultPresets());
  });
}
