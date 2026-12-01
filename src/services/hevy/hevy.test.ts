import Dexie from 'dexie';
import { db, CutTrackDB, SCHEMA_V2 } from '@/database/db';
import * as repo from '@/database/repo';
import { buildBackup, applyBackup, validateBackup } from '@/services/backup';
import { exerciseHistory } from '@/calculations/strength';
import { equipmentFor, isCardioExercise, latestEvents, mapBodyMeasurement, mapWorkout, matchExercise, splitTitle } from './mapping';
import { connectHevy, disconnectHevy, syncHevy } from './sync';
import type { HevyBodyMeasurement, HevyEvent, HevyExerciseTemplate, HevyWorkout } from './types';
import { defaultExercises } from '@/database/defaults';

// ——— Fixtures shaped like https://api.hevyapp.com/docs.json ———
const TEMPLATES: Record<string, HevyExerciseTemplate> = {
  T_BENCH: { id: 'T_BENCH', title: 'Bench Press (Barbell)', type: 'weight_reps', primary_muscle_group: 'chest', equipment: 'barbell', is_custom: false },
  T_PULL: { id: 'T_PULL', title: 'Lat Pulldown (Cable)', type: 'weight_reps', primary_muscle_group: 'lats', equipment: 'machine', is_custom: false },
  T_HACK: { id: 'T_HACK', title: 'Hack Squat (Machine)', type: 'weight_reps', primary_muscle_group: 'quadriceps', equipment: 'machine', is_custom: false },
  T_RUN: { id: 'T_RUN', title: 'Treadmill', type: 'distance_duration', primary_muscle_group: 'cardio', equipment: 'machine', is_custom: false },
  T_SQ: { id: 'T_SQ', title: 'Squat (Barbell)', type: 'weight_reps', primary_muscle_group: 'quadriceps', equipment: 'barbell', is_custom: false },
};

const workout = (id: string, start: string, exercises: HevyWorkout['exercises'], title = 'Push'): HevyWorkout => ({
  id,
  title,
  description: null,
  start_time: start,
  end_time: new Date(new Date(start).getTime() + 62 * 60000).toISOString(),
  updated_at: start,
  created_at: start,
  exercises,
});

const W1 = workout('w1', '2026-11-20T18:00:00Z', [
  {
    index: 0,
    title: 'Bench Press (Barbell)',
    notes: 'Felt strong',
    exercise_template_id: 'T_BENCH',
    superset_id: null,
    sets: [
      { index: 0, type: 'warmup', weight_kg: 40, reps: 10, rpe: null },
      { index: 1, type: 'normal', weight_kg: 60, reps: 10, rpe: 8 },
      { index: 2, type: 'normal', weight_kg: 60, reps: 9, rpe: 8.5 },
      { index: 3, type: 'failure', weight_kg: 65, reps: 7, rpe: 10 },
    ],
  },
  { index: 1, title: 'Lat Pulldown (Cable)', exercise_template_id: 'T_PULL', superset_id: 0, sets: [{ index: 0, type: 'normal', weight_kg: 50, reps: 12 }] },
  { index: 2, title: 'Hack Squat (Machine)', exercise_template_id: 'T_HACK', superset_id: 0, sets: [{ index: 0, type: 'normal', weight_kg: 100, reps: 8 }] },
  { index: 3, title: 'Treadmill', exercise_template_id: 'T_RUN', sets: [{ index: 0, type: 'normal', distance_meters: 2500, duration_seconds: 900 }] },
]);
const W2 = workout('w2', '2026-11-24T17:30:00Z', [
  { index: 0, title: 'Bench Press (Barbell)', exercise_template_id: 'T_BENCH', sets: [{ index: 0, type: 'normal', weight_kg: 62.5, reps: 10 }] },
  { index: 1, title: 'Squat (Barbell)', exercise_template_id: 'T_SQ', sets: [{ index: 0, type: 'normal', weight_kg: 100, reps: 5 }] },
]);

function mockHevy(state: { events: HevyEvent[]; body?: HevyBodyMeasurement[]; status?: number }) {
  const calls: string[] = [];
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(url.pathname + url.search);
    expect((init?.headers as Record<string, string>)['api-key']).toBe('KEY');
    if (state.status) return json({ error: 'x' }, state.status);
    if (url.pathname === '/v1/user/info') return json({ data: { id: 'u1', name: 'Test User', is_pro: true } });
    if (url.pathname === '/v1/workouts/events') {
      const page = Number(url.searchParams.get('page'));
      const size = Number(url.searchParams.get('pageSize'));
      const ev = state.events.slice((page - 1) * size, page * size);
      return json({ page, page_count: Math.max(1, Math.ceil(state.events.length / size)), events: ev });
    }
    if (url.pathname.startsWith('/v1/exercise_templates/')) {
      const t = TEMPLATES[decodeURIComponent(url.pathname.split('/').pop()!)];
      return t ? json(t) : json({}, 404);
    }
    if (url.pathname === '/v1/body_measurements') {
      const page = Number(url.searchParams.get('page'));
      const all = state.body ?? [];
      return json({ page, page_count: Math.max(1, Math.ceil(all.length / 10)), body_measurements: all.slice((page - 1) * 10, page * 10) });
    }
    return json({}, 404);
  }) as typeof fetch;
  return { impl, calls };
}

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('Hevy mapping', () => {
  it('reads equipment from the title before the API category', () => {
    expect(splitTitle('Lat Pulldown (Cable)')).toEqual({ base: 'Lat Pulldown', hint: 'Cable' });
    expect(equipmentFor('Lat Pulldown (Cable)', TEMPLATES.T_PULL)).toBe('cable');
    expect(equipmentFor('Bench Press (Smith Machine)')).toBe('smith');
    expect(equipmentFor('Pull Up', { ...TEMPLATES.T_PULL, equipment: 'none' })).toBe('bodyweight');
  });
  it('matches library exercises only with the same equipment', () => {
    const lib = defaultExercises();
    expect(matchExercise('Bench Press (Barbell)', TEMPLATES.T_BENCH, 'T_BENCH', lib)?.id).toBe('ex_bench_bb');
    expect(matchExercise('Bench Press (Smith Machine)', undefined, 'T_X', lib)?.id).toBe('ex_bench_smith');
    expect(matchExercise('Lat Pulldown (Cable)', TEMPLATES.T_PULL, 'T_PULL', lib)?.id).toBe('ex_pulldown');
    expect(matchExercise('Squat (Barbell)', TEMPLATES.T_SQ, 'T_SQ', lib)).toBeUndefined();
  });
  it('maps sets, warm-ups, supersets and cardio', () => {
    const { session, activities } = mapWorkout(W1, (x) => `id_${x.exercise_template_id}`, new Map(Object.entries(TEMPLATES)), 'NOW');
    expect(session).toMatchObject({ id: 'hevy_w1', hevyId: 'w1', status: 'completed', durationMin: 62, name: 'Push' });
    expect(session.localDate).toBe(new Date('2026-11-20T18:00:00Z').toLocaleDateString('sv-SE'));
    const bench = session.exercises[0];
    expect(bench.sets[0]).toMatchObject({ weight: 40, reps: 10, isWarmup: true });
    expect(bench.sets[3]).toMatchObject({ weight: 65, reps: 7, rpe: 10, notes: 'To failure' });
    expect(bench.sets[1].isWarmup).toBeUndefined();
    expect(bench.notes).toBe('Felt strong');
    expect(session.exercises[1].supersetGroup).toBe(session.exercises[2].supersetGroup);
    expect(session.exercises).toHaveLength(3);
    expect(activities).toEqual([{ id: 'hevy_w1_act_3', localDate: session.localDate, type: 'running', hevyId: 'w1', durationMin: 15, distanceKm: 2.5, updatedAt: 'NOW' }]);
    expect(isCardioExercise(W1.exercises[3], TEMPLATES.T_RUN)).toBe(true);
  });
  it('keeps missing body values missing and averages left/right', () => {
    expect(mapBodyMeasurement({ date: '2026-11-01', waist: 86, left_bicep_cm: 36, right_bicep_cm: 37, fat_percent: null })).toEqual({ waist: 86, arms: 36.5 });
  });
  it('keeps only the newest event per workout', () => {
    const ev: HevyEvent[] = [{ type: 'deleted', id: 'w1', deleted_at: 'x' }, { type: 'updated', workout: W1 }, { type: 'updated', workout: W2 }];
    expect(latestEvents(ev).map((e) => e.type)).toEqual(['deleted', 'updated']);
  });
});

describe('Hevy sync', () => {
  it('rejects a bad key without storing it', async () => {
    const { impl } = mockHevy({ events: [], status: 401 });
    await expect(connectHevy('KEY', impl)).rejects.toThrow(/rejected the API key/);
    expect((await repo.getSettings()).hevy?.apiKey).toBeUndefined();
  });

  it('imports workouts into strength history alongside in-app sessions', async () => {
    const { impl, calls } = mockHevy({ events: [{ type: 'updated', workout: W2 }, { type: 'updated', workout: W1 }] });
    await connectHevy('KEY', impl);
    // An in-app bench session on another day.
    const own = await repo.startSession({ localDate: '2026-11-27', name: 'Mine' });
    own.exercises = [{ id: 'x', exerciseId: 'ex_bench_bb', sets: [{ id: 's', weight: 65, reps: 8 }] }];
    await repo.completeSession(own);

    const r = await syncHevy({ fetchImpl: impl });
    expect(r).toMatchObject({ added: 2, updated: 0, activities: 1, exercisesLinked: 3, exercisesCreated: 1 });
    expect(calls.some((c) => c.startsWith('/v1/workouts/events?page=1&pageSize=10&since=1970-01-01T00%3A00%3A00Z'))).toBe(true);
    // Barbell bench from Hevy feeds the same exercise as in-app logging.
    const hist = exerciseHistory(await db.sessions.toArray(), 'ex_bench_bb');
    expect(hist.map((h) => h.topWeight)).toEqual([65, 62.5, 65]);
    expect(hist[0].volume).toBe(600 + 540 + 455); // warm-up excluded
    expect((await db.exercises.get('ex_pulldown'))?.hevyTemplateId).toBe('T_PULL');
    expect((await db.exercises.get('ex_hack'))?.hevyTemplateId).toBe('T_HACK');
    // Not in the library ("Back squat" is a different name) → created as a custom exercise.
    expect(await db.exercises.get('hevy_ex_T_SQ')).toMatchObject({ name: 'Squat (Barbell)', equipment: 'barbell', muscleGroup: 'quads', isCustom: true, hevyTemplateId: 'T_SQ' });
    expect(await db.activities.where('hevyId').equals('w1').count()).toBe(1);
    expect((await repo.getSettings()).hevy?.lastSyncAt).toBeDefined();
  });

  it('applies later edits and deletions incrementally without duplicating', async () => {
    const state = { events: [{ type: 'updated', workout: W1 }, { type: 'updated', workout: W2 }] as HevyEvent[] };
    const { impl, calls } = mockHevy(state);
    await connectHevy('KEY', impl);
    await syncHevy({ fetchImpl: impl });
    const since = (await repo.getSettings()).hevy!.lastSyncAt!;

    const edited = { ...W2, title: 'Push (edited)' };
    state.events = [{ type: 'updated', workout: edited }, { type: 'deleted', id: 'w1', deleted_at: '2026-11-30T00:00:00Z' }];
    calls.length = 0;
    const r = await syncHevy({ fetchImpl: impl });
    expect(r).toMatchObject({ added: 0, updated: 1, deleted: 1 });
    expect(calls.find((c) => c.includes('/events'))).toContain(`since=${encodeURIComponent(since)}`);
    expect(calls.filter((c) => c.includes('exercise_templates'))).toHaveLength(0); // already linked
    expect(await db.sessions.count()).toBe(1);
    expect((await db.sessions.get('hevy_w2'))?.name).toBe('Push (edited)');
    expect(await db.activities.count()).toBe(0);
  });

  it('never overwrites weigh-ins or measurements entered in CUT//TRACK', async () => {
    await repo.setWeighIn('2026-11-20', 80.4);
    await repo.upsertMeasurement('2026-11-20', { waist: 88 });
    const { impl } = mockHevy({
      events: [],
      body: [
        { date: '2026-11-21', weight_kg: 80.1, waist: 87.5 },
        { date: '2026-11-20', weight_kg: 81, waist: 90, chest_cm: 102 },
      ],
    });
    await connectHevy('KEY', impl);
    const r = await syncHevy({ fetchImpl: impl });
    expect(r).toMatchObject({ weighIns: 1, measurements: 2 });
    expect((await repo.getWeighIn('2026-11-20'))?.weightKg).toBe(80.4);
    expect((await repo.getWeighIn('2026-11-21'))).toMatchObject({ weightKg: 80.1, source: 'hevy' });
    const m20 = await db.measurements.where('localDate').equals('2026-11-20').first();
    expect(m20).toMatchObject({ waist: 88, chest: 102 }); // gap filled, own value kept
    expect(m20?.source).toBeUndefined();
    expect(await db.weighIns.count()).toBe(2);
  });

  it('reports errors and remembers them', async () => {
    const { impl } = mockHevy({ events: [] });
    await connectHevy('KEY', impl);
    const failing = mockHevy({ events: [], status: 429 }).impl;
    await expect(syncHevy({ fetchImpl: failing })).rejects.toThrow(/limiting requests/);
    expect((await repo.getSettings()).hevy?.lastError).toMatch(/limiting/);
  });

  it('disconnect keeps or removes imported data on request', async () => {
    const { impl } = mockHevy({ events: [{ type: 'updated', workout: W1 }], body: [{ date: '2026-11-21', weight_kg: 80 }] });
    await connectHevy('KEY', impl);
    await syncHevy({ fetchImpl: impl });
    await disconnectHevy(false);
    expect((await repo.getSettings()).hevy?.apiKey).toBeUndefined();
    expect(await db.sessions.count()).toBe(1);
    await disconnectHevy(true);
    expect(await db.sessions.count()).toBe(0);
    expect(await db.activities.count()).toBe(0);
    expect(await db.weighIns.count()).toBe(0);
  });
});

describe('Hevy and backups', () => {
  it('never writes the API key into a backup and keeps the device key on import', async () => {
    const { impl } = mockHevy({ events: [] });
    await connectHevy('KEY', impl);
    const { backup } = await buildBackup();
    expect(JSON.stringify(backup)).not.toContain('"apiKey"');
    const res = validateBackup(JSON.parse(JSON.stringify(backup)));
    await applyBackup(res.backup!, 'replace');
    expect((await repo.getSettings()).hevy?.apiKey).toBe('KEY');
  });
});

describe('schema v3 migration', () => {
  it('upgrades a v2 database and indexes Hevy ids', async () => {
    const name = 'migrate-v3';
    await Dexie.delete(name);
    const v2 = new Dexie(name);
    v2.version(2).stores(SCHEMA_V2);
    await v2.open();
    await v2.table('sessions').put({ id: 's1', localDate: '2026-01-02', name: 'Old', status: 'completed', exercises: [], updatedAt: 'x' });
    v2.close();
    const up = new CutTrackDB(name);
    await up.open();
    expect(up.verno).toBe(3);
    expect((await up.sessions.get('s1'))?.name).toBe('Old');
    expect(await up.sessions.where('hevyId').equals('nope').count()).toBe(0);
    expect(await up.meta.get('migration:v3')).toBeDefined();
    up.close();
  });
});
