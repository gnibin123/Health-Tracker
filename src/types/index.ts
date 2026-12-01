/**
 * Core domain types for CUT//TRACK.
 *
 * Conventions
 * - All daily records use `localDate` in YYYY-MM-DD (the user's local calendar date).
 * - All stored measurements are canonical metric: kg, cm, km, minutes, hours.
 *   Unit conversion happens only at the UI edge (see utils/units.ts).
 * - Optional numeric fields are `undefined` when missing. Zero is a real value.
 */

export type LocalDate = string; // YYYY-MM-DD

export type UnitSystem = 'metric' | 'imperial';
export type Sex = 'male' | 'female' | 'unspecified';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type Phase = 'cutting' | 'maintenance' | 'recomposition' | 'bulking';
export type WeekStart = 0 | 1; // 0 = Sunday, 1 = Monday
export type NutritionMode = 'totals' | 'meals';

/** How expenditure is estimated. Manual always wins when selected. */
export type TdeeMode = 'auto' | 'manual';
/**
 * `included`: TDEE already reflects normal exercise; exercise calories are shown but never added.
 * `add_logged`: TDEE is treated as a non-exercise baseline and logged exercise calories are added.
 */
export type ExerciseCalorieMode = 'included' | 'add_logged';

export interface MacroTargets {
  protein?: number; // g
  carbs?: number; // g
  fat?: number; // g
  fiber?: number; // g
}

export interface ActivityTargets {
  steps?: number;
  weeklyWorkouts?: number;
  weeklyCardioSessions?: number;
  weeklyCardioMinutes?: number;
  sleepHours?: number;
  waterLiters?: number;
}

export interface CalculationPreferences {
  tdeeMode: TdeeMode;
  exerciseCalorieMode: ExerciseCalorieMode;
  /** ± kcal around expenditure considered "around maintenance". */
  maintenanceBand: number;
  /** kcal per kg of body-weight change used for theoretical conversions. */
  energyPerKg: number;
  /** Warn when the 7-day average estimated deficit exceeds this (kcal/day). */
  deficitWarning: number;
  /** Warn when the weekly weight-loss rate exceeds this % of body weight. */
  lossRateWarningPct: number;
  showFatEquivalent: boolean;
  showReadiness: boolean;
}

export interface DisplayPreferences {
  /** Daily-log sections/metrics the user has hidden. */
  hiddenMetrics: string[];
  supplements: string[];
  measurementFields: string[]; // custom measurement names
  lastBackupAt?: string; // ISO timestamp
  backupReminderDays: number;
}

/** Optional, user-initiated Hevy sync. The API key never leaves this device except to Hevy. */
export interface HevySettings {
  apiKey?: string;
  userName?: string;
  autoSync: boolean;
  importBody: boolean;
  /** ISO time the last successful sync *started* — used as `since` for the next one. */
  lastSyncAt?: string;
  lastError?: string;
}

export interface UserSettings {
  id: 'user';
  onboarded: boolean;
  name?: string;
  age?: number;
  heightCm?: number;
  sex: Sex;
  units: UnitSystem;
  activityLevel: ActivityLevel;
  phase: Phase;
  startingWeightKg?: number;
  goalWeightKg?: number;
  targetRatePctPerWeek?: number; // preferred loss rate, % body weight / week
  maintenanceCalories?: number; // manual TDEE
  calorieTarget?: number;
  macroTargets: MacroTargets;
  activityTargets: ActivityTargets;
  weekStart: WeekStart;
  calc: CalculationPreferences;
  display: DisplayPreferences;
  activePlanId?: string;
  hevy?: HevySettings;
  createdAt: string;
  updatedAt: string;
}

export interface DailyLog {
  localDate: LocalDate; // primary key — one record per day
  nutritionMode?: NutritionMode;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  fiber?: number;
  waterL?: number;
  steps?: number;
  walkingKm?: number;
  activeCalories?: number;
  sleepHours?: number;
  sleepQuality?: number; // 1–5
  energy?: number; // 1–5
  soreness?: number; // 1–5
  stress?: number; // 1–5
  restingHr?: number;
  hrv?: number;
  supplements?: string[]; // names taken
  alcoholUnits?: number;
  cheatMeal?: boolean;
  notes?: string;
  updatedAt: string;
}

export type WeighInTime = 'morning' | 'midday' | 'evening';

export interface WeighIn {
  id: string;
  localDate: LocalDate; // unique — one weigh-in per day
  weightKg: number;
  timeOfDay?: WeighInTime;
  notes?: string;
  /** Where the value came from. Absent = entered in CUT//TRACK. */
  source?: 'hevy';
  updatedAt: string;
}

export const MEASUREMENT_KEYS = [
  'waist',
  'chest',
  'arms',
  'forearms',
  'hips',
  'thighs',
  'calves',
] as const;
export type MeasurementKey = (typeof MEASUREMENT_KEYS)[number];

export interface Measurement {
  id: string;
  localDate: LocalDate; // unique
  waist?: number; // cm
  chest?: number;
  arms?: number;
  forearms?: number;
  hips?: number;
  thighs?: number;
  calves?: number;
  bodyFatPct?: number;
  custom?: Record<string, number>;
  source?: 'hevy';
  updatedAt: string;
}

export interface FoodEntry {
  id: string;
  localDate: LocalDate;
  mealName: string; // Breakfast, Lunch …
  foodName: string;
  quantity?: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  createdAt: string;
}

export interface FoodPresetItem {
  foodName: string;
  quantity?: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

export interface FoodPreset {
  id: string;
  name: string;
  kind: 'food' | 'meal';
  items: FoodPresetItem[];
  /** True for starter presets — values are examples to edit against your own labels. */
  isExample?: boolean;
  useCount: number;
  updatedAt: string;
}

export type Equipment =
  | 'barbell'
  | 'dumbbell'
  | 'machine'
  | 'cable'
  | 'smith'
  | 'bodyweight'
  | 'kettlebell'
  | 'band'
  | 'other';

export type MuscleGroup =
  | 'chest'
  | 'shoulders'
  | 'back'
  | 'lats'
  | 'traps'
  | 'rear_delts'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'calves'
  | 'core'
  | 'full_body';

export interface Exercise {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  equipment: Equipment;
  variation?: string;
  /** Load entered per side; volume counts both sides. */
  unilateral?: boolean;
  /** External load is optional added weight (e.g. pull-ups). */
  bodyweight?: boolean;
  notes?: string;
  archived?: boolean;
  isCustom?: boolean;
  /** Linked Hevy exercise template. */
  hevyTemplateId?: string;
}

export interface TemplateExercise {
  exerciseId: string;
  targetSets?: number;
  targetReps?: string; // e.g. "8–10"
  supersetGroup?: string;
  notes?: string;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  exercises: TemplateExercise[];
  updatedAt: string;
}

export type PlanDayKind = 'strength' | 'cardio' | 'optional' | 'rest';

export interface PlanDay {
  id: string;
  name: string;
  kind: PlanDayKind;
  templateId?: string;
}

export interface WorkoutPlan {
  id: string;
  name: string;
  /** Exactly 7 entries, index 0 = first day of the user's week. */
  days: PlanDay[];
  updatedAt: string;
}

/** A one-off change to what is scheduled on a date (reschedule / move / rest). */
export interface ScheduleOverride {
  localDate: LocalDate;
  day: PlanDay;
}

export interface ExerciseSet {
  id: string;
  weight?: number; // kg, external load (per side for unilateral)
  reps?: number;
  rpe?: number;
  rir?: number;
  isWarmup?: boolean;
  done?: boolean;
  restSec?: number;
  notes?: string;
}

export interface SessionExercise {
  id: string;
  exerciseId: string;
  supersetGroup?: string;
  notes?: string;
  sets: ExerciseSet[];
}

export type SessionStatus = 'in_progress' | 'completed' | 'skipped';

export interface WorkoutSession {
  id: string;
  localDate: LocalDate;
  templateId?: string;
  name: string;
  status: SessionStatus;
  startTime?: string; // ISO
  endTime?: string; // ISO
  durationMin?: number;
  exercises: SessionExercise[];
  notes?: string;
  skipReason?: string;
  /** Set when the session was imported from Hevy (Hevy workout id). */
  hevyId?: string;
  updatedAt: string;
}

export type ActivityType =
  | 'walking'
  | 'running'
  | 'cycling'
  | 'badminton'
  | 'swimming'
  | 'hiit'
  | 'incline_walking'
  | 'other';

export type Intensity = 'easy' | 'moderate' | 'hard';

export interface ActivitySession {
  id: string;
  localDate: LocalDate;
  type: ActivityType;
  customType?: string;
  durationMin?: number;
  distanceKm?: number;
  intensity?: Intensity;
  calories?: number;
  notes?: string;
  hevyId?: string;
  updatedAt: string;
}

export type PhotoCategory = 'front' | 'side' | 'back';

export interface ProgressPhoto {
  id: string;
  localDate: LocalDate;
  category: PhotoCategory;
  blob: Blob;
  thumb: Blob;
  mime: string;
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: string;
}

export interface AchievementRecord {
  id: string; // achievement key
  unlockedOn: LocalDate;
  seen: boolean;
}

export interface MetaRecord {
  key: string;
  value: unknown;
}
