import type { ActivitySession, ActivityType, Equipment, Exercise, ExerciseSet, Measurement, MuscleGroup, SessionExercise, WorkoutSession } from '@/types';
import { toLocalDate } from '@/utils/dates';
import type { HevyBodyMeasurement, HevyEquipment, HevyExercise, HevyExerciseTemplate, HevyMuscle, HevyWorkout } from './types';

/*
 * Pure conversions from Hevy's API shapes to CUT//TRACK records.
 * Conventions:
 * - Stable ids (`hevy_<workoutId>`) so re-syncing updates records instead of duplicating them.
 * - Hevy stores kg; we store kg. Missing values stay undefined.
 * - Warm-up sets keep `isWarmup` (excluded from volume); drop/failure sets count as working sets.
 * - Exercises that are pure cardio (distance/duration, or the cardio muscle group) become activity sessions.
 */

export const MUSCLE_MAP: Record<HevyMuscle, MuscleGroup> = {
  abdominals: 'core',
  shoulders: 'shoulders',
  biceps: 'biceps',
  triceps: 'triceps',
  forearms: 'forearms',
  quadriceps: 'quads',
  hamstrings: 'hamstrings',
  calves: 'calves',
  glutes: 'glutes',
  abductors: 'glutes',
  adductors: 'quads',
  lats: 'lats',
  upper_back: 'back',
  traps: 'traps',
  lower_back: 'back',
  chest: 'chest',
  cardio: 'full_body',
  neck: 'traps',
  full_body: 'full_body',
  other: 'full_body',
};

const EQUIPMENT_MAP: Record<HevyEquipment, Equipment> = {
  none: 'bodyweight',
  barbell: 'barbell',
  dumbbell: 'dumbbell',
  kettlebell: 'kettlebell',
  machine: 'machine',
  plate: 'other',
  resistance_band: 'band',
  suspension: 'bodyweight',
  other: 'other',
};

/** Equipment named in Hevy titles like "Lat Pulldown (Cable)" — more precise than the API category (cable → machine). */
const TITLE_EQUIPMENT: [RegExp, Equipment][] = [
  [/smith/i, 'smith'],
  [/barbell|ez bar|trap bar/i, 'barbell'],
  [/dumbbell/i, 'dumbbell'],
  [/cable/i, 'cable'],
  [/machine|plate loaded/i, 'machine'],
  [/kettlebell/i, 'kettlebell'],
  [/band/i, 'band'],
  [/bodyweight|weighted|assisted/i, 'bodyweight'],
];

export function splitTitle(title: string): { base: string; hint?: string } {
  const m = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(title.trim());
  return m ? { base: m[1].trim(), hint: m[2].trim() } : { base: title.trim() };
}

export function equipmentFor(title: string, tpl?: HevyExerciseTemplate): Equipment {
  const { hint } = splitTitle(title);
  if (hint) for (const [re, eq] of TITLE_EQUIPMENT) if (re.test(hint)) return eq;
  return tpl ? EQUIPMENT_MAP[tpl.equipment] ?? 'other' : 'other';
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Find the library exercise a Hevy template should feed into: an exercise already linked to it,
 * or an unlinked one with the same name and the same equipment. Never merges different equipment.
 */
export function matchExercise(title: string, tpl: HevyExerciseTemplate | undefined, templateId: string, library: Exercise[]): Exercise | undefined {
  const linked = library.find((e) => e.hevyTemplateId === templateId);
  if (linked) return linked;
  const { base } = splitTitle(title);
  const eq = equipmentFor(title, tpl);
  return library.find((e) => !e.hevyTemplateId && !e.archived && e.equipment === eq && (norm(e.name) === norm(base) || norm(e.name) === norm(title)));
}

export function exerciseFromTemplate(title: string, templateId: string, tpl?: HevyExerciseTemplate): Exercise {
  const equipment = equipmentFor(title, tpl);
  return {
    id: `hevy_ex_${templateId}`,
    name: title.trim(),
    muscleGroup: tpl ? MUSCLE_MAP[tpl.primary_muscle_group] ?? 'full_body' : 'full_body',
    equipment,
    bodyweight: equipment === 'bodyweight' || tpl?.type === 'bodyweight_reps' || tpl?.type === 'bodyweight_assisted_reps' || undefined,
    isCustom: true,
    hevyTemplateId: templateId,
  };
}

/** Pure cardio: a distance/duration exercise, or anything in the cardio muscle group with no reps logged. */
export function isCardioExercise(ex: HevyExercise, tpl?: HevyExerciseTemplate): boolean {
  if (tpl?.type === 'distance_duration') return true;
  const noReps = ex.sets.every((s) => s.reps == null && s.weight_kg == null);
  const timed = ex.sets.some((s) => s.duration_seconds != null || s.distance_meters != null);
  if (tpl?.primary_muscle_group === 'cardio' && noReps) return true;
  return !tpl && noReps && timed && ex.sets.some((s) => s.distance_meters != null);
}

export function activityTypeFor(title: string): { type: ActivityType; customType?: string } {
  const t = title.toLowerCase();
  if (/incline/.test(t) && /walk|treadmill/.test(t)) return { type: 'incline_walking' };
  if (/walk/.test(t)) return { type: 'walking' };
  if (/run|jog|treadmill/.test(t)) return { type: 'running' };
  if (/cycl|bike|spin/.test(t)) return { type: 'cycling' };
  if (/swim/.test(t)) return { type: 'swimming' };
  if (/hiit|interval/.test(t)) return { type: 'hiit' };
  if (/badminton/.test(t)) return { type: 'badminton' };
  return { type: 'other', customType: title.trim() };
}

const num = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

function mapSets(w: HevyWorkout, ex: HevyExercise): ExerciseSet[] {
  return [...ex.sets]
    .sort((a, b) => a.index - b.index)
    .map((s) => {
      let reps = num(s.reps);
      let notes: string | undefined;
      if (reps === undefined && num(s.duration_seconds) !== undefined) {
        reps = Math.round(s.duration_seconds!);
        notes = 'seconds';
      } else if (reps === undefined && num(s.distance_meters) !== undefined) {
        reps = Math.round(s.distance_meters!);
        notes = 'meters';
      }
      if (s.type === 'dropset') notes = notes ? `${notes}, drop set` : 'Drop set';
      if (s.type === 'failure') notes = notes ? `${notes}, to failure` : 'To failure';
      const set: ExerciseSet = { id: `hevy_${w.id}_${ex.index}_${s.index}`, done: true };
      const weight = num(s.weight_kg);
      if (weight !== undefined && weight > 0) set.weight = weight;
      if (reps !== undefined) set.reps = reps;
      const rpe = num(s.rpe);
      if (rpe !== undefined) set.rpe = rpe;
      if (s.type === 'warmup') set.isWarmup = true;
      if (notes) set.notes = notes;
      return set;
    });
}

export interface MappedWorkout {
  session: WorkoutSession;
  activities: ActivitySession[];
}

/**
 * Convert one Hevy workout. `exerciseIdFor` resolves (or creates) the local exercise for a template.
 * The local date comes from the workout start in the device's time zone.
 */
export function mapWorkout(w: HevyWorkout, exerciseIdFor: (ex: HevyExercise) => string, templates: Map<string, HevyExerciseTemplate>, now = new Date().toISOString()): MappedWorkout {
  const start = new Date(w.start_time);
  const end = new Date(w.end_time);
  const localDate = toLocalDate(start);
  const minutes = Number.isFinite(end.getTime() - start.getTime()) ? Math.max(0, Math.round((end.getTime() - start.getTime()) / 60000)) : undefined;
  const exercises: SessionExercise[] = [];
  const activities: ActivitySession[] = [];

  for (const ex of [...w.exercises].sort((a, b) => a.index - b.index)) {
    const tpl = templates.get(ex.exercise_template_id);
    if (isCardioExercise(ex, tpl)) {
      const dur = ex.sets.reduce((a, s) => a + (num(s.duration_seconds) ?? 0), 0);
      const dist = ex.sets.reduce((a, s) => a + (num(s.distance_meters) ?? 0), 0);
      const act: ActivitySession = { id: `hevy_${w.id}_act_${ex.index}`, localDate, ...activityTypeFor(ex.title), hevyId: w.id, updatedAt: now };
      if (dur > 0) act.durationMin = Math.round(dur / 60);
      if (dist > 0) act.distanceKm = Math.round(dist) / 1000;
      if (ex.notes) act.notes = ex.notes;
      activities.push(act);
      continue;
    }
    const se: SessionExercise = { id: `hevy_${w.id}_${ex.index}`, exerciseId: exerciseIdFor(ex), sets: mapSets(w, ex) };
    if (ex.superset_id != null) se.supersetGroup = `hevy_ss_${w.id}_${ex.superset_id}`;
    if (ex.notes) se.notes = ex.notes;
    exercises.push(se);
  }

  const session: WorkoutSession = {
    id: `hevy_${w.id}`,
    hevyId: w.id,
    localDate,
    name: w.title?.trim() || 'Hevy workout',
    status: 'completed',
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    exercises,
    updatedAt: now,
  };
  if (minutes !== undefined) session.durationMin = minutes;
  if (w.description) session.notes = w.description;
  return { session, activities };
}

const avg = (...xs: (number | null | undefined)[]) => {
  const v = xs.map(num).filter((x): x is number => x !== undefined && x > 0);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : undefined;
};

/** Hevy body measurement → our measurement fields (left/right averaged). Weight is handled separately. */
export function mapBodyMeasurement(m: HevyBodyMeasurement): Partial<Measurement> {
  const out: Partial<Measurement> = {};
  const set = <K extends keyof Measurement>(k: K, v: number | undefined) => {
    if (v !== undefined && v > 0) (out as Record<string, unknown>)[k] = v;
  };
  set('waist', num(m.waist));
  set('chest', num(m.chest_cm));
  set('hips', num(m.hips));
  set('arms', avg(m.left_bicep_cm, m.right_bicep_cm));
  set('forearms', avg(m.left_forearm_cm, m.right_forearm_cm));
  set('thighs', avg(m.left_thigh, m.right_thigh));
  set('calves', avg(m.left_calf, m.right_calf));
  set('bodyFatPct', num(m.fat_percent));
  return out;
}

/** Keep only the newest event per workout (events arrive newest first). */
export function latestEvents<T extends { type: string; id?: string; workout?: { id: string } }>(events: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const e of events) {
    const id = e.type === 'deleted' ? e.id : e.workout?.id;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(e);
  }
  return out;
}
