import { db } from '@/database/db';
import { getSettings, saveSettings } from '@/database/repo';
import type { Exercise, Measurement, MeasurementKey, UserSettings, WeighIn } from '@/types';
import { addDays } from '@/utils/dates';
import { nowIso, uid } from '@/utils/id';
import { HevyClient, HevyError } from './api';
import { exerciseFromTemplate, latestEvents, mapBodyMeasurement, mapWorkout, matchExercise } from './mapping';
import type { HevyEvent, HevyExerciseTemplate, HevyWorkout } from './types';

export interface HevySyncResult {
  added: number;
  updated: number;
  deleted: number;
  activities: number;
  exercisesCreated: number;
  exercisesLinked: number;
  weighIns: number;
  measurements: number;
}

export const EPOCH = '1970-01-01T00:00:00Z';

export const defaultHevySettings = (): NonNullable<UserSettings['hevy']> => ({ autoSync: true, importBody: true });

let running: Promise<HevySyncResult> | undefined;

/** Run a sync (or join the one already running). */
export function syncHevy(opts: { fetchImpl?: typeof fetch; onProgress?: (msg: string) => void } = {}): Promise<HevySyncResult> {
  running ??= doSync(opts).finally(() => (running = undefined));
  return running;
}

async function doSync({ fetchImpl, onProgress }: { fetchImpl?: typeof fetch; onProgress?: (msg: string) => void }): Promise<HevySyncResult> {
  const settings = await getSettings();
  const hv = { ...defaultHevySettings(), ...settings.hevy };
  if (!hv.apiKey) throw new HevyError('Connect your Hevy account first.');
  const client = new HevyClient(hv.apiKey, fetchImpl);
  const startedAt = nowIso();
  const result: HevySyncResult = { added: 0, updated: 0, deleted: 0, activities: 0, exercisesCreated: 0, exercisesLinked: 0, weighIns: 0, measurements: 0 };

  try {
    onProgress?.('Fetching workouts…');
    const events = latestEvents(await client.workoutEvents(hv.lastSyncAt ?? EPOCH, (p, n) => onProgress?.(`Fetching workouts (${p}/${n})…`)));
    const workouts = events.filter((e): e is Extract<HevyEvent, { type: 'updated' }> => e.type === 'updated').map((e) => e.workout);
    await importWorkouts(client, workouts, events, result, onProgress);

    if (hv.importBody) {
      onProgress?.('Fetching body measurements…');
      const stopBefore = hv.lastSyncAt ? addDays(hv.lastSyncAt.slice(0, 10), -30) : undefined;
      await importBody(await client.bodyMeasurements(stopBefore), result);
    }

    await saveSettings({ hevy: { ...hv, lastSyncAt: startedAt, lastError: undefined } });
    return result;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await saveSettings({ hevy: { ...hv, lastError: msg } }).catch(() => undefined);
    throw e;
  }
}

async function importWorkouts(client: HevyClient, workouts: HevyWorkout[], events: HevyEvent[], result: HevySyncResult, onProgress?: (msg: string) => void) {
  const library = await db.exercises.toArray();
  const linkedIds = new Set(library.map((e) => e.hevyTemplateId).filter(Boolean));

  // Fetch templates only for exercises we haven't linked yet.
  const needed = [...new Set(workouts.flatMap((w) => w.exercises.map((x) => x.exercise_template_id)))].filter((id) => !linkedIds.has(id));
  const templates = new Map<string, HevyExerciseTemplate>();
  for (const [i, id] of needed.entries()) {
    onProgress?.(`Matching exercises (${i + 1}/${needed.length})…`);
    const t = await client.exerciseTemplate(id);
    if (t) templates.set(id, t);
  }

  const toWrite = new Map<string, Exercise>();
  const exerciseIdFor = (x: { title: string; exercise_template_id: string }) => {
    const tid = x.exercise_template_id;
    const pool = [...library, ...toWrite.values()];
    const found = matchExercise(x.title, templates.get(tid), tid, pool);
    if (found) {
      if (!found.hevyTemplateId) {
        const linked = { ...found, hevyTemplateId: tid };
        toWrite.set(linked.id, linked);
        const idx = library.findIndex((e) => e.id === found.id);
        if (idx >= 0) library[idx] = linked;
        result.exercisesLinked++;
      }
      return found.id;
    }
    const created = exerciseFromTemplate(x.title, tid, templates.get(tid));
    toWrite.set(created.id, created);
    library.push(created);
    result.exercisesCreated++;
    return created.id;
  };

  const mapped = workouts.map((w) => mapWorkout(w, exerciseIdFor, templates));
  const deletedIds = events.filter((e): e is Extract<HevyEvent, { type: 'deleted' }> => e.type === 'deleted').map((e) => e.id);

  onProgress?.('Saving…');
  await db.transaction('rw', db.sessions, db.activities, db.exercises, async () => {
    if (toWrite.size) await db.exercises.bulkPut([...toWrite.values()]);
    for (const { session, activities } of mapped) {
      const existing = await db.sessions.get(session.id);
      if (existing) result.updated++;
      else result.added++;
      await db.activities.where('hevyId').equals(session.hevyId!).delete();
      // A workout that was only cardio has no strength exercises — keep the activities only.
      if (session.exercises.length) await db.sessions.put(session);
      else if (existing) await db.sessions.delete(session.id);
      if (activities.length) await db.activities.bulkPut(activities);
      result.activities += activities.length;
    }
    for (const id of deletedIds) {
      const had = await db.sessions.get(`hevy_${id}`);
      await db.sessions.delete(`hevy_${id}`);
      const acts = await db.activities.where('hevyId').equals(id).delete();
      if (had || acts) result.deleted++;
    }
  });
}

const MEASURE_KEYS: (MeasurementKey | 'bodyFatPct')[] = ['waist', 'chest', 'arms', 'forearms', 'hips', 'thighs', 'calves', 'bodyFatPct'];

/**
 * Body data never overwrites what you entered in CUT//TRACK: weigh-ins are only written when the
 * day has none (or the existing one came from Hevy); measurement fields only fill gaps.
 */
async function importBody(items: { date: string; weight_kg?: number | null }[], result: HevySyncResult) {
  await db.transaction('rw', db.weighIns, db.measurements, async () => {
    for (const m of items) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(m.date)) continue;
      const w = typeof m.weight_kg === 'number' && m.weight_kg > 0 ? m.weight_kg : undefined;
      if (w !== undefined) {
        const existing = await db.weighIns.where('localDate').equals(m.date).first();
        if (!existing || existing.source === 'hevy') {
          if (!existing || existing.weightKg !== w) result.weighIns++;
          const rec: WeighIn = { id: existing?.id ?? uid('w'), localDate: m.date, weightKg: w, source: 'hevy', updatedAt: nowIso() };
          await db.weighIns.put(rec);
        }
      }
      const fields = mapBodyMeasurement(m as never);
      if (!Object.keys(fields).length) continue;
      const existing = await db.measurements.where('localDate').equals(m.date).first();
      if (!existing) {
        await db.measurements.put({ id: uid('m'), localDate: m.date, ...fields, source: 'hevy', updatedAt: nowIso() } as Measurement);
        result.measurements++;
        continue;
      }
      const patch: Partial<Measurement> = {};
      for (const k of MEASURE_KEYS) {
        const v = fields[k];
        if (v === undefined) continue;
        if (existing[k] === undefined || (existing.source === 'hevy' && existing[k] !== v)) patch[k] = v;
      }
      if (Object.keys(patch).length) {
        await db.measurements.put({ ...existing, ...patch, updatedAt: nowIso() });
        result.measurements++;
      }
    }
  });
}

/** Validate a key against Hevy and store it. */
export async function connectHevy(apiKey: string, fetchImpl?: typeof fetch) {
  const key = apiKey.trim();
  if (!key) throw new HevyError('Paste your Hevy API key.');
  const user = await new HevyClient(key, fetchImpl).userInfo();
  const s = await getSettings();
  await saveSettings({ hevy: { ...defaultHevySettings(), ...s.hevy, apiKey: key, userName: user.name || user.username, lastError: undefined } });
  return user;
}

/** Remove the key. Imported workouts stay unless `removeData` is true. */
export async function disconnectHevy(removeData = false) {
  const s = await getSettings();
  await saveSettings({ hevy: { autoSync: s.hevy?.autoSync ?? true, importBody: s.hevy?.importBody ?? true } });
  if (removeData) {
    await db.transaction('rw', db.sessions, db.activities, db.weighIns, db.measurements, async () => {
      await db.sessions.where('hevyId').above('').delete();
      await db.activities.where('hevyId').above('').delete();
      await db.weighIns.filter((w) => w.source === 'hevy').delete();
      await db.measurements.filter((m) => m.source === 'hevy').delete();
    });
  }
}

export function describeResult(r: HevySyncResult): string {
  const parts: string[] = [];
  if (r.added) parts.push(`${r.added} new workout${r.added > 1 ? 's' : ''}`);
  if (r.updated) parts.push(`${r.updated} updated`);
  if (r.deleted) parts.push(`${r.deleted} removed`);
  if (r.weighIns) parts.push(`${r.weighIns} weigh-in${r.weighIns > 1 ? 's' : ''}`);
  if (r.measurements) parts.push(`${r.measurements} measurement day${r.measurements > 1 ? 's' : ''}`);
  return parts.length ? `Hevy: ${parts.join(', ')}` : 'Hevy: already up to date';
}
