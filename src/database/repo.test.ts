import Dexie from 'dexie';
import { CURRENT_SCHEMA_VERSION, CutTrackDB, SCHEMA_V1, db } from './db';
import * as repo from './repo';
import { applyBackup, buildBackup, readBackupFile, validateBackup } from '@/services/backup';
import { dayNutrition } from '@/calculations/energy';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('daily log', () => {
  it('adds, edits and deletes a log', async () => {
    await repo.upsertDailyLog('2026-12-01', { calories: 1800 });
    expect((await db.dailyLogs.get('2026-12-01'))?.calories).toBe(1800);
    await repo.upsertDailyLog('2026-12-01', { calories: 1900, protein: 140 });
    expect(await db.dailyLogs.get('2026-12-01')).toMatchObject({ calories: 1900, protein: 140 });
    const restore = await repo.deleteDailyLog('2026-12-01');
    expect(await db.dailyLogs.get('2026-12-01')).toBeUndefined();
    await restore();
    expect((await db.dailyLogs.get('2026-12-01'))?.protein).toBe(140);
  });
  it('saves partial logs and keeps missing values missing', async () => {
    await repo.upsertDailyLog('2026-12-01', { steps: 0, sleepHours: undefined });
    const l = await db.dailyLogs.get('2026-12-01');
    expect(l?.steps).toBe(0);
    expect('sleepHours' in (l ?? {})).toBe(false);
    expect(l?.calories).toBeUndefined();
  });
  it('clears a field when set to undefined, and removes empty records', async () => {
    await repo.upsertDailyLog('2026-12-01', { calories: 1800 });
    await repo.upsertDailyLog('2026-12-01', { calories: undefined });
    expect(await db.dailyLogs.get('2026-12-01')).toBeUndefined();
  });
  it('logs past dates without touching other days', async () => {
    await repo.upsertDailyLog('2026-11-20', { calories: 2000 });
    await repo.upsertDailyLog('2026-12-01', { calories: 1800 });
    expect(await db.dailyLogs.count()).toBe(2);
    expect((await db.dailyLogs.get('2026-11-20'))?.calories).toBe(2000);
  });
  it('never creates duplicate records for the same date', async () => {
    await repo.upsertDailyLog('2026-12-01', { calories: 1800 });
    await repo.upsertDailyLog('2026-12-01', { protein: 120 });
    await repo.setWeighIn('2026-12-01', 81);
    await repo.setWeighIn('2026-12-01', 80.6);
    await repo.upsertMeasurement('2026-12-01', { waist: 90 });
    await repo.upsertMeasurement('2026-12-01', { chest: 100 });
    expect(await db.dailyLogs.count()).toBe(1);
    expect(await db.weighIns.count()).toBe(1);
    expect((await repo.getWeighIn('2026-12-01'))?.weightKg).toBe(80.6);
    expect(await db.measurements.count()).toBe(1);
    expect(await db.measurements.toArray()).toMatchObject([{ waist: 90, chest: 100 }]);
  });
  it('rejects a duplicate weigh-in date at the database level', async () => {
    await repo.setWeighIn('2026-12-01', 81);
    await expect(db.weighIns.add({ id: 'dupe', localDate: '2026-12-01', weightKg: 80, updatedAt: '' })).rejects.toThrow();
  });
});

describe('nutrition modes', () => {
  it('switches between totals and meals without double counting', async () => {
    await repo.upsertDailyLog('2026-12-01', { calories: 1800, protein: 150 });
    await repo.addFoodEntry({ localDate: '2026-12-01', mealName: 'Lunch', foodName: 'Rice', calories: 400, protein: 8 });
    await repo.addFoodEntry({ localDate: '2026-12-01', mealName: 'Dinner', foodName: 'Chicken', calories: 300, protein: 50 });
    const entries = await db.foodEntries.where('localDate').equals('2026-12-01').toArray();
    let log = await db.dailyLogs.get('2026-12-01');
    expect(dayNutrition(log, entries).calories).toBe(1800);
    await repo.setNutritionMode('2026-12-01', 'meals');
    log = await db.dailyLogs.get('2026-12-01');
    expect(dayNutrition(log, entries)).toMatchObject({ calories: 700, protein: 58, source: 'meals' });
  });
  it('logs a preset and sets meal mode on an empty day', async () => {
    const preset = (await db.foodPresets.get('fp_whey'))!;
    await repo.logPreset('2026-12-02', 'Snack', preset, 2);
    const entries = await db.foodEntries.where('localDate').equals('2026-12-02').toArray();
    expect(entries[0].protein).toBe(48);
    expect((await db.dailyLogs.get('2026-12-02'))?.nutritionMode).toBe('meals');
    expect((await db.foodPresets.get('fp_whey'))?.useCount).toBe(1);
  });
  it('repeats a meal onto another day', async () => {
    await repo.addFoodEntry({ localDate: '2026-12-01', mealName: 'Breakfast', foodName: 'Oats', calories: 300 });
    expect(await repo.repeatMeals('2026-12-01', '2026-12-02', 'Breakfast')).toBe(1);
    expect(await db.foodEntries.where('localDate').equals('2026-12-02').count()).toBe(1);
  });
});

describe('workouts', () => {
  it('starts from a template, adds sets, completes, and edits later', async () => {
    const tpl = (await db.templates.get('tpl_chest_shoulders'))!;
    const s = await repo.startSession({ localDate: '2026-12-01', name: tpl.name, template: tpl });
    expect(s.status).toBe('in_progress');
    expect(s.exercises).toHaveLength(5);
    s.exercises[0].sets = [
      { id: 'a', weight: 60, reps: 10 },
      { id: 'b', weight: 60, reps: 9 },
      { id: 'c', weight: 65, reps: 7 },
    ];
    s.exercises.push(repo.sessionExerciseFromTemplate('ex_dips', 2));
    s.exercises[5].sets[0] = { ...s.exercises[5].sets[0], reps: 12 };
    await repo.saveSession(s);
    const done = await repo.completeSession((await db.sessions.get(s.id))!, 55);
    expect(done.status).toBe('completed');
    expect(done.durationMin).toBe(55);
    // Empty template sets are dropped, filled ones kept.
    expect(done.exercises.map((e) => e.exerciseId)).toEqual(['ex_bench_bb', 'ex_dips']);
    // Edit a previous session
    done.exercises[0].sets[2].reps = 8;
    await repo.saveSession(done);
    expect((await db.sessions.get(s.id))!.exercises[0].sets[2].reps).toBe(8);
  });
  it('restores an in-progress workout instead of starting a second one', async () => {
    const a = await repo.startSession({ localDate: '2026-12-01', name: 'A' });
    const b = await repo.startSession({ localDate: '2026-12-01', name: 'B' });
    expect(b.id).toBe(a.id);
    // Simulate a refresh: a brand-new connection still finds it.
    db.close();
    await db.open();
    expect((await db.sessions.where('status').equals('in_progress').first())?.id).toBe(a.id);
  });
  it('pre-fills from previous performance', async () => {
    const s1 = await repo.startSession({ localDate: '2026-11-24', name: 'Legs' });
    s1.exercises = [{ id: 'x', exerciseId: 'ex_squat', sets: [{ id: 's', weight: 100, reps: 5 }] }];
    await repo.completeSession(s1);
    const tpl = (await db.templates.get('tpl_legs'))!;
    const s2 = await repo.startSession({ localDate: '2026-12-01', name: 'Legs', template: tpl });
    expect(s2.exercises[0].sets[0]).toMatchObject({ weight: 100, reps: 5 });
  });
  it('saves a session as a template', async () => {
    const s = await repo.startSession({ localDate: '2026-12-01', name: 'Custom' });
    s.exercises = [{ id: 'x', exerciseId: 'ex_squat', sets: [{ id: '1', weight: 100, reps: 5 }, { id: '2', weight: 100, reps: 5, isWarmup: true }] }];
    const t = await repo.templateFromSession(s, 'My legs');
    expect((await db.templates.get(t.id))?.exercises).toEqual([{ exerciseId: 'ex_squat', targetSets: 1 }]);
  });
  it('records skipped sessions with a reason', async () => {
    await repo.skipSession('2026-12-01', 'Legs', 'Travel');
    expect((await db.sessions.toArray())[0]).toMatchObject({ status: 'skipped', skipReason: 'Travel' });
  });
});

describe('backup', () => {
  it('exports and re-imports a full backup', async () => {
    await repo.upsertDailyLog('2026-12-01', { calories: 1800 });
    await repo.setWeighIn('2026-12-01', 80.5);
    const { backup } = await buildBackup();
    const json = JSON.stringify(backup);
    await repo.deleteAllData();
    expect(await db.weighIns.count()).toBe(0);
    const res = await readBackupFile(new Blob([json], { type: 'application/json' }), 'b.json');
    expect(res.ok).toBe(true);
    await applyBackup(res.backup!, 'replace');
    expect((await repo.getWeighIn('2026-12-01'))?.weightKg).toBe(80.5);
    expect((await db.dailyLogs.get('2026-12-01'))?.calories).toBe(1800);
  });
  it('rejects invalid backups without modifying the database', async () => {
    await repo.setWeighIn('2026-12-01', 80);
    const bad = { app: 'cut-track', schemaVersion: 2, data: { weighIns: [{ id: 'x', localDate: '2026-13-45', weightKg: 'heavy' }] } };
    const res = validateBackup(bad);
    expect(res.ok).toBe(false);
    expect(res.errors.join(' ')).toMatch(/invalid localDate/);
    expect((await repo.getWeighIn('2026-12-01'))?.weightKg).toBe(80);
    expect(validateBackup({ hello: 'world' }).ok).toBe(false);
    expect((await readBackupFile(new Blob(['not json']), 'x.json')).errors[0]).toMatch(/not valid JSON/);
  });
  it('rejects backups from a newer schema', () => {
    expect(validateBackup({ app: 'cut-track', schemaVersion: 99, data: {} }).errors.join()).toMatch(/newer version/);
  });
  it('rejects duplicate dates in a backup', () => {
    const res = validateBackup({ app: 'cut-track', schemaVersion: 2, data: { weighIns: [{ id: 'a', localDate: '2026-12-01', weightKg: 80 }, { id: 'b', localDate: '2026-12-01', weightKg: 81 }] } });
    expect(res.errors.join()).toMatch(/duplicate/);
  });
  it('merges without duplicating per-date records', async () => {
    await repo.setWeighIn('2026-12-01', 80);
    const res = validateBackup({ app: 'cut-track', schemaVersion: 2, data: { weighIns: [{ id: 'other', localDate: '2026-12-01', weightKg: 79, updatedAt: '' }] } });
    await applyBackup(res.backup!, 'merge');
    expect(await db.weighIns.count()).toBe(1);
    expect((await repo.getWeighIn('2026-12-01'))?.weightKg).toBe(79);
  });
});

describe('schema migration', () => {
  it('upgrades a v1 database without losing data', async () => {
    const name = 'migrate-test';
    await Dexie.delete(name);
    const v1 = new Dexie(name);
    v1.version(1).stores(SCHEMA_V1);
    await v1.open();
    await v1.table('weighIns').put({ id: 'w1', localDate: '2026-01-01', weightKg: 82, updatedAt: '' });
    await v1.table('sessions').put({
      id: 's1',
      localDate: '2026-01-02',
      name: 'Old',
      status: 'completed',
      startTime: '2026-01-02T10:00:00.000Z',
      exercises: [{ exerciseId: 'ex_squat', sets: [{ weight: '100', reps: '5' }] }],
    });
    v1.close();

    const upgraded = new CutTrackDB(name);
    await upgraded.open();
    expect(upgraded.verno).toBe(CURRENT_SCHEMA_VERSION);
    expect((await upgraded.weighIns.get('w1'))?.weightKg).toBe(82);
    const s = (await upgraded.sessions.get('s1'))!;
    expect(s.updatedAt).toBe('2026-01-02T10:00:00.000Z');
    expect(s.exercises[0].id).toBeTruthy();
    expect(s.exercises[0].sets[0]).toMatchObject({ weight: 100, reps: 5 });
    expect(s.exercises[0].sets[0].id).toBeTruthy();
    expect(await upgraded.meta.get('migration:v2')).toBeDefined();
    upgraded.close();
  });
});
