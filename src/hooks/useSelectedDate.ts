import { useCallback, useState } from 'react';
import type { LocalDate } from '@/types';
import { loadPref, savePref } from '@/services/drafts';
import { useToday } from './useToday';

/**
 * Remembers the last date picked for logging, but only for the same calendar day —
 * opening the app tomorrow starts on tomorrow.
 */
export function useSelectedDate(key = 'logDate'): [LocalDate, (d: LocalDate) => void] {
  const today = useToday();
  const [state, setState] = useState<{ date: LocalDate; on: LocalDate }>(() => {
    const p = loadPref<{ date: LocalDate; on: LocalDate } | null>(key, null);
    return p && p.on === today && p.date <= today ? p : { date: today, on: today };
  });
  const date = state.on === today ? state.date : today;
  const set = useCallback(
    (d: LocalDate) => {
      const v = { date: d > today ? today : d, on: today };
      setState(v);
      savePref(key, v);
    },
    [key, today],
  );
  return [date, set];
}
