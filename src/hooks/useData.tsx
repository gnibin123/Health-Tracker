import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/database/db';
import { buildSnapshot, trendTdeeFor, tdeeFor, type Snapshot } from '@/calculations/snapshot';
import type { TdeeEstimate, TrendTdeeResult } from '@/calculations/tdee';
import { useSettings } from './useSettings';
import { useToday } from './useToday';

interface DataCtxValue {
  snap: Snapshot;
  tdee: TdeeEstimate;
  trend: TrendTdeeResult;
}

const DataCtx = createContext<DataCtxValue | null>(null);

/**
 * Loads the whole (small, single-user) dataset once and keeps it live.
 * Every analytics view derives from this snapshot through pure functions.
 */
export function DataProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const settings = useSettings();
  const today = useToday();
  const raw = useLiveQuery(async () => {
    const [logs, weighIns, measurements, food, sessions, activities, exercises, plans, overrides] = await Promise.all([
      db.dailyLogs.toArray(),
      db.weighIns.toArray(),
      db.measurements.toArray(),
      db.foodEntries.toArray(),
      db.sessions.toArray(),
      db.activities.toArray(),
      db.exercises.toArray(),
      db.plans.toArray(),
      db.overrides.toArray(),
    ]);
    return { logs, weighIns, measurements, food, sessions, activities, exercises, plans, overrides };
  }, []);

  const value = useMemo(() => {
    if (!raw) return null;
    const snap = buildSnapshot({ ...raw, settings, today });
    const trend = trendTdeeFor(snap);
    return { snap, trend, tdee: tdeeFor(snap, trend) };
  }, [raw, settings, today]);

  if (!value) return <>{fallback}</>;
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>;
}

export function useData(): DataCtxValue {
  const v = useContext(DataCtx);
  if (!v) throw new Error('useData must be used inside DataProvider');
  return v;
}
