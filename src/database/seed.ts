import type { Transaction } from 'dexie';
import { defaultExercises, defaultPlan, defaultPresets, defaultSettings, defaultTemplates } from './defaults';

/** Runs once when the database is first created. */
export async function seedDatabase(tx: Transaction) {
  await tx.table('settings').put(defaultSettings());
  await tx.table('exercises').bulkPut(defaultExercises());
  await tx.table('templates').bulkPut(defaultTemplates());
  await tx.table('plans').put(defaultPlan());
  await tx.table('foodPresets').bulkPut(defaultPresets());
  await tx.table('meta').put({ key: 'createdAt', value: new Date().toISOString() });
}
