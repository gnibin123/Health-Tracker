import Dexie, { type EntityTable, type Transaction } from 'dexie';
import type {
  AchievementRecord,
  ActivitySession,
  DailyLog,
  Exercise,
  FoodEntry,
  FoodPreset,
  Measurement,
  MetaRecord,
  ProgressPhoto,
  ScheduleOverride,
  UserSettings,
  WeighIn,
  WorkoutPlan,
  WorkoutSession,
  WorkoutTemplate,
} from '@/types';
import { uid } from '@/utils/id';
import { seedDatabase } from './seed';

export const DB_NAME = 'cut-track';

/**
 * Schema history — never edit an old version; add a new one with an upgrade().
 *  v1: initial schema.
 *  v2: indexes sessions by updatedAt; upgrade backfills set/exercise ids and
 *      normalises legacy numeric strings so no logged data is lost.
 *  v3: indexes Hevy ids (sessions, activities, exercises) for the optional Hevy sync.
 *      No data changes — existing records simply have no Hevy id.
 */
export const SCHEMA_V1 = {
  settings: 'id',
  dailyLogs: 'localDate',
  weighIns: 'id, &localDate',
  measurements: 'id, &localDate',
  foodEntries: 'id, localDate',
  foodPresets: 'id, name, kind',
  exercises: 'id, name, muscleGroup, equipment',
  templates: 'id, name',
  plans: 'id',
  overrides: 'localDate',
  sessions: 'id, localDate, status, templateId',
  activities: 'id, localDate, type',
  photos: 'id, localDate, category',
  achievements: 'id',
  meta: 'key',
};

export const SCHEMA_V2 = { ...SCHEMA_V1, sessions: 'id, localDate, status, templateId, updatedAt' };

export const SCHEMA_V3 = {
  ...SCHEMA_V2,
  sessions: 'id, localDate, status, templateId, updatedAt, hevyId',
  activities: 'id, localDate, type, hevyId',
  exercises: 'id, name, muscleGroup, equipment, hevyTemplateId',
};

export const CURRENT_SCHEMA_VERSION = 3;

export class CutTrackDB extends Dexie {
  settings!: EntityTable<UserSettings, 'id'>;
  dailyLogs!: EntityTable<DailyLog, 'localDate'>;
  weighIns!: EntityTable<WeighIn, 'id'>;
  measurements!: EntityTable<Measurement, 'id'>;
  foodEntries!: EntityTable<FoodEntry, 'id'>;
  foodPresets!: EntityTable<FoodPreset, 'id'>;
  exercises!: EntityTable<Exercise, 'id'>;
  templates!: EntityTable<WorkoutTemplate, 'id'>;
  plans!: EntityTable<WorkoutPlan, 'id'>;
  overrides!: EntityTable<ScheduleOverride, 'localDate'>;
  sessions!: EntityTable<WorkoutSession, 'id'>;
  activities!: EntityTable<ActivitySession, 'id'>;
  photos!: EntityTable<ProgressPhoto, 'id'>;
  achievements!: EntityTable<AchievementRecord, 'id'>;
  meta!: EntityTable<MetaRecord, 'key'>;

  constructor(name = DB_NAME) {
    super(name);
    this.version(1).stores(SCHEMA_V1);
    this.version(2)
      .stores(SCHEMA_V2)
      .upgrade(migrateToV2);
    this.version(3)
      .stores(SCHEMA_V3)
      .upgrade((tx) => tx.table('meta').put({ key: 'migration:v3', value: { at: new Date().toISOString() } }));
    this.on('populate', (tx) => seedDatabase(tx));
  }
}

const toNum = (v: unknown): number | undefined => {
  if (v === null || v === undefined || v === '') return undefined;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : undefined;
};

/** v1 → v2: backfill ids and numeric types in workout sessions. Logs the migration in meta. */
export async function migrateToV2(tx: Transaction) {
  let touched = 0;
  await tx
    .table('sessions')
    .toCollection()
    .modify((s: Record<string, unknown>) => {
      touched++;
      s.updatedAt = (s.updatedAt as string) ?? (s.endTime as string) ?? (s.startTime as string) ?? new Date().toISOString();
      s.exercises = ((s.exercises as Record<string, unknown>[]) ?? []).map((e) => ({
        ...e,
        id: (e.id as string) ?? uid('se'),
        sets: ((e.sets as Record<string, unknown>[]) ?? []).map((set) => ({
          ...set,
          id: (set.id as string) ?? uid('set'),
          weight: toNum(set.weight),
          reps: toNum(set.reps),
          rpe: toNum(set.rpe),
          rir: toNum(set.rir),
        })),
      }));
    });
  await tx.table('meta').put({ key: 'migration:v2', value: { at: new Date().toISOString(), sessions: touched } });
}

export const db = new CutTrackDB();

export class StorageError extends Error {
  constructor(
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'StorageError';
  }
}

/** Turn low-level IndexedDB failures into messages a person can act on. */
export function describeDbError(err: unknown): string {
  const e = err as { name?: string; inner?: { name?: string }; message?: string };
  const name = e?.inner?.name ?? e?.name;
  if (name === 'QuotaExceededError')
    return 'Browser storage is full. Export a backup, then delete old progress photos to free space.';
  if (name === 'VersionError') return 'This data was saved by a newer version of CUT//TRACK. Reload to update the app.';
  if (name === 'InvalidStateError' || name === 'MissingAPIError')
    return 'Local storage is unavailable. Private browsing modes can block it — open CUT//TRACK in a normal window.';
  if (name === 'ConstraintError') return 'A record for this date already exists.';
  return e?.message ? `Couldn't save: ${e.message}` : "Couldn't save your data.";
}

export async function guard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw new StorageError(describeDbError(err), err);
  }
}
