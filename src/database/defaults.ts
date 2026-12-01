import type { Equipment, Exercise, FoodPreset, MuscleGroup, UserSettings, WorkoutPlan, WorkoutTemplate } from '@/types';
import { nowIso } from '@/utils/id';

export function defaultSettings(): UserSettings {
  const now = nowIso();
  return {
    id: 'user',
    onboarded: false,
    sex: 'unspecified',
    units: 'metric',
    activityLevel: 'moderate',
    phase: 'cutting',
    macroTargets: {},
    activityTargets: {},
    weekStart: 1,
    calc: {
      tdeeMode: 'auto',
      exerciseCalorieMode: 'included',
      maintenanceBand: 150,
      energyPerKg: 7700,
      deficitWarning: 1000,
      lossRateWarningPct: 1,
      showFatEquivalent: true,
      showReadiness: true,
    },
    display: {
      hiddenMetrics: [],
      supplements: ['Creatine', 'Whey protein', 'Multivitamin'],
      measurementFields: [],
      backupReminderDays: 14,
    },
    activePlanId: 'plan_default',
    createdAt: now,
    updatedAt: now,
  };
}

/** Editable suggestions offered in onboarding. Never applied without confirmation. */
export const SUGGESTED_PROFILE = {
  currentWeightKg: 81,
  heightCm: 175,
  age: 30,
  goalWeightKg: 75,
  calorieTarget: 1850,
  protein: 140,
  carbs: 180,
  fat: 55,
  steps: 10000,
  weeklyWorkouts: 5,
  weeklyCardioSessions: 2,
  sleepHours: 8,
  targetRatePctPerWeek: 0.5,
};

type ExSeed = [id: string, name: string, muscle: MuscleGroup, equipment: Equipment, extra?: Partial<Exercise>];

const EX: ExSeed[] = [
  // Chest
  ['ex_bench_bb', 'Bench press', 'chest', 'barbell'],
  ['ex_bench_smith', 'Bench press', 'chest', 'smith'],
  ['ex_bench_db', 'Dumbbell bench press', 'chest', 'dumbbell'],
  ['ex_incline_bb', 'Incline bench press', 'chest', 'barbell', { variation: 'Incline' }],
  ['ex_incline_db', 'Incline dumbbell press', 'chest', 'dumbbell', { variation: 'Incline' }],
  ['ex_chest_press_m', 'Chest press', 'chest', 'machine'],
  ['ex_cable_fly', 'Cable fly', 'chest', 'cable'],
  ['ex_pec_deck', 'Pec deck', 'chest', 'machine'],
  ['ex_dips', 'Dips', 'chest', 'bodyweight', { bodyweight: true }],
  ['ex_pushup', 'Push-up', 'chest', 'bodyweight', { bodyweight: true }],
  // Shoulders
  ['ex_ohp_bb', 'Overhead press', 'shoulders', 'barbell'],
  ['ex_ohp_db', 'Seated dumbbell shoulder press', 'shoulders', 'dumbbell'],
  ['ex_shoulder_press_m', 'Shoulder press', 'shoulders', 'machine'],
  ['ex_lateral_db', 'Lateral raise', 'shoulders', 'dumbbell'],
  ['ex_lateral_cable', 'Cable lateral raise', 'shoulders', 'cable', { unilateral: true }],
  // Back
  ['ex_deadlift', 'Deadlift', 'back', 'barbell'],
  ['ex_row_bb', 'Barbell row', 'back', 'barbell'],
  ['ex_row_db', 'One-arm dumbbell row', 'back', 'dumbbell', { unilateral: true }],
  ['ex_row_cable', 'Seated cable row', 'back', 'cable'],
  ['ex_row_tbar', 'T-bar row', 'back', 'machine'],
  ['ex_pulldown', 'Lat pulldown', 'lats', 'cable'],
  ['ex_pullup', 'Pull-up', 'lats', 'bodyweight', { bodyweight: true }],
  ['ex_chinup', 'Chin-up', 'lats', 'bodyweight', { bodyweight: true }],
  ['ex_straight_arm', 'Straight-arm pulldown', 'lats', 'cable'],
  ['ex_face_pull', 'Face pull', 'rear_delts', 'cable'],
  ['ex_reverse_fly', 'Reverse pec deck', 'rear_delts', 'machine'],
  ['ex_rear_delt_db', 'Rear delt fly', 'rear_delts', 'dumbbell'],
  ['ex_shrug_db', 'Dumbbell shrug', 'traps', 'dumbbell'],
  ['ex_shrug_bb', 'Barbell shrug', 'traps', 'barbell'],
  // Arms
  ['ex_curl_bb', 'Barbell curl', 'biceps', 'barbell'],
  ['ex_curl_db', 'Dumbbell curl', 'biceps', 'dumbbell'],
  ['ex_hammer', 'Hammer curl', 'biceps', 'dumbbell'],
  ['ex_curl_cable', 'Cable curl', 'biceps', 'cable'],
  ['ex_preacher', 'Preacher curl', 'biceps', 'machine'],
  ['ex_pushdown', 'Triceps pushdown', 'triceps', 'cable'],
  ['ex_oh_ext', 'Overhead triceps extension', 'triceps', 'cable'],
  ['ex_skull', 'Skull crusher', 'triceps', 'barbell'],
  ['ex_cgbp', 'Close-grip bench press', 'triceps', 'barbell'],
  ['ex_wrist_curl', 'Wrist curl', 'forearms', 'dumbbell'],
  ['ex_rev_curl', 'Reverse curl', 'forearms', 'barbell'],
  ['ex_farmer', "Farmer's carry", 'forearms', 'dumbbell'],
  // Legs
  ['ex_squat', 'Back squat', 'quads', 'barbell'],
  ['ex_squat_smith', 'Squat', 'quads', 'smith'],
  ['ex_front_squat', 'Front squat', 'quads', 'barbell'],
  ['ex_leg_press', 'Leg press', 'quads', 'machine'],
  ['ex_hack', 'Hack squat', 'quads', 'machine'],
  ['ex_split_squat', 'Bulgarian split squat', 'quads', 'dumbbell', { unilateral: true }],
  ['ex_lunge', 'Walking lunge', 'quads', 'dumbbell', { unilateral: true }],
  ['ex_leg_ext', 'Leg extension', 'quads', 'machine'],
  ['ex_rdl', 'Romanian deadlift', 'hamstrings', 'barbell'],
  ['ex_leg_curl', 'Leg curl', 'hamstrings', 'machine'],
  ['ex_hip_thrust', 'Hip thrust', 'glutes', 'barbell'],
  ['ex_calf_standing', 'Standing calf raise', 'calves', 'machine'],
  ['ex_calf_seated', 'Seated calf raise', 'calves', 'machine'],
  // Core / full body
  ['ex_plank', 'Plank', 'core', 'bodyweight', { bodyweight: true, notes: 'Log seconds as reps.' }],
  ['ex_hanging_raise', 'Hanging leg raise', 'core', 'bodyweight', { bodyweight: true }],
  ['ex_cable_crunch', 'Cable crunch', 'core', 'cable'],
  ['ex_kb_swing', 'Kettlebell swing', 'full_body', 'kettlebell'],
  ['ex_goblet', 'Goblet squat', 'quads', 'kettlebell'],
  ['ex_burpee', 'Burpee', 'full_body', 'bodyweight', { bodyweight: true }],
];

export function defaultExercises(): Exercise[] {
  return EX.map(([id, name, muscleGroup, equipment, extra]) => ({ id, name, muscleGroup, equipment, ...extra }));
}

const t = (id: string, name: string, ids: [string, number, string][]): WorkoutTemplate => ({
  id,
  name,
  exercises: ids.map(([exerciseId, targetSets, targetReps]) => ({ exerciseId, targetSets, targetReps })),
  updatedAt: nowIso(),
});

export function defaultTemplates(): WorkoutTemplate[] {
  return [
    t('tpl_chest_shoulders', 'Chest & Shoulders', [
      ['ex_bench_bb', 3, '6–8'],
      ['ex_incline_db', 3, '8–10'],
      ['ex_ohp_db', 3, '8–10'],
      ['ex_lateral_db', 3, '12–15'],
      ['ex_cable_fly', 2, '12–15'],
    ]),
    t('tpl_back', 'Back, Lats, Rear Delts & Traps', [
      ['ex_pulldown', 3, '8–10'],
      ['ex_row_bb', 3, '6–8'],
      ['ex_row_cable', 3, '10–12'],
      ['ex_face_pull', 3, '12–15'],
      ['ex_shrug_db', 3, '10–12'],
    ]),
    t('tpl_arms', 'Biceps, Triceps & Forearms', [
      ['ex_curl_bb', 3, '8–10'],
      ['ex_pushdown', 3, '10–12'],
      ['ex_hammer', 3, '10–12'],
      ['ex_oh_ext', 3, '10–12'],
      ['ex_wrist_curl', 2, '12–15'],
    ]),
    t('tpl_conditioning', 'Conditioning / Full Body', [
      ['ex_kb_swing', 4, '15'],
      ['ex_goblet', 3, '12'],
      ['ex_pushup', 3, '10–15'],
      ['ex_farmer', 3, '30–40 m'],
    ]),
    t('tpl_legs', 'Legs', [
      ['ex_squat', 3, '5–8'],
      ['ex_rdl', 3, '8–10'],
      ['ex_leg_press', 3, '10–12'],
      ['ex_leg_curl', 3, '10–12'],
      ['ex_calf_standing', 3, '12–15'],
    ]),
  ];
}

export function defaultPlan(): WorkoutPlan {
  return {
    id: 'plan_default',
    name: 'Five-day split',
    updatedAt: nowIso(),
    days: [
      { id: 'pd1', name: 'Chest & Shoulders', kind: 'strength', templateId: 'tpl_chest_shoulders' },
      { id: 'pd2', name: 'Back, Lats, Rear Delts & Traps', kind: 'strength', templateId: 'tpl_back' },
      { id: 'pd3', name: 'Biceps, Triceps & Forearms', kind: 'strength', templateId: 'tpl_arms' },
      { id: 'pd4', name: 'Conditioning / Full Body', kind: 'cardio', templateId: 'tpl_conditioning' },
      { id: 'pd5', name: 'Legs', kind: 'strength', templateId: 'tpl_legs' },
      { id: 'pd6', name: 'Optional cardio / badminton / swim', kind: 'optional' },
      { id: 'pd7', name: 'Rest', kind: 'rest' },
    ],
  };
}

/**
 * Starter presets. Values are typical examples only — the UI labels them as such and
 * asks you to check them against your own packaging or portions.
 */
export function defaultPresets(): FoodPreset[] {
  const p = (id: string, name: string, quantity: string, calories: number, protein: number, carbs: number, fat: number): FoodPreset => ({
    id,
    name,
    kind: 'food',
    items: [{ foodName: name, quantity, calories, protein, carbs, fat }],
    isExample: true,
    useCount: 0,
    updatedAt: nowIso(),
  });
  return [
    p('fp_whey', 'Whey protein', '1 scoop (30 g)', 120, 24, 3, 1.5),
    p('fp_chicken', 'Chicken breast, cooked', '150 g', 250, 46, 0, 5),
    p('fp_paneer', 'Paneer', '100 g', 290, 18, 4, 22),
    p('fp_chapathi', 'Chapathi', '1 medium', 110, 3, 18, 3),
    p('fp_yogurt', 'Greek yogurt, plain', '170 g', 100, 17, 6, 0.7),
    p('fp_oats', 'Oats, dry', '50 g', 190, 6.5, 33, 3.5),
  ];
}
