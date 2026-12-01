/** Hevy public API shapes (https://api.hevyapp.com/docs.json). Only the fields we use. */
export type HevySetType = 'normal' | 'warmup' | 'dropset' | 'failure';

export interface HevySet {
  index: number;
  type: HevySetType;
  weight_kg?: number | null;
  reps?: number | null;
  distance_meters?: number | null;
  duration_seconds?: number | null;
  rpe?: number | null;
  custom_metric?: number | null;
}

export interface HevyExercise {
  index: number;
  title: string;
  notes?: string | null;
  exercise_template_id: string;
  superset_id?: number | null;
  sets: HevySet[];
}

export interface HevyWorkout {
  id: string;
  title: string;
  routine_id?: string | null;
  description?: string | null;
  start_time: string;
  end_time: string;
  updated_at: string;
  created_at: string;
  exercises: HevyExercise[];
}

export type HevyEvent = { type: 'updated'; workout: HevyWorkout } | { type: 'deleted'; id: string; deleted_at: string };

export type HevyMuscle =
  | 'abdominals' | 'shoulders' | 'biceps' | 'triceps' | 'forearms' | 'quadriceps' | 'hamstrings' | 'calves' | 'glutes'
  | 'abductors' | 'adductors' | 'lats' | 'upper_back' | 'traps' | 'lower_back' | 'chest' | 'cardio' | 'neck' | 'full_body' | 'other';

export type HevyEquipment = 'none' | 'barbell' | 'dumbbell' | 'kettlebell' | 'machine' | 'plate' | 'resistance_band' | 'suspension' | 'other';

export interface HevyExerciseTemplate {
  id: string;
  title: string;
  type: string; // weight_reps | reps_only | bodyweight_reps | bodyweight_assisted_reps | duration | weight_duration | distance_duration | short_distance_weight
  primary_muscle_group: HevyMuscle;
  secondary_muscle_groups?: HevyMuscle[];
  equipment: HevyEquipment;
  is_custom: boolean;
}

export interface HevyBodyMeasurement {
  date: string; // YYYY-MM-DD
  weight_kg?: number | null;
  fat_percent?: number | null;
  chest_cm?: number | null;
  left_bicep_cm?: number | null;
  right_bicep_cm?: number | null;
  left_forearm_cm?: number | null;
  right_forearm_cm?: number | null;
  waist?: number | null;
  hips?: number | null;
  left_thigh?: number | null;
  right_thigh?: number | null;
  left_calf?: number | null;
  right_calf?: number | null;
}

export interface HevyUserInfo {
  id: string;
  username?: string;
  name?: string;
  is_pro?: boolean;
}
