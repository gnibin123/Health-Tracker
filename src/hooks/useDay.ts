import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/database/db';
import type { LocalDate } from '@/types';

/** Live records for one date. `undefined` while loading. */
export function useDay(date: LocalDate) {
  return useLiveQuery(async () => {
    const [log, weighIn, measurement, food, activities] = await Promise.all([
      db.dailyLogs.get(date),
      db.weighIns.where('localDate').equals(date).first(),
      db.measurements.where('localDate').equals(date).first(),
      db.foodEntries.where('localDate').equals(date).toArray(),
      db.activities.where('localDate').equals(date).toArray(),
    ]);
    return { log, weighIn, measurement, food, activities };
  }, [date]);
}
