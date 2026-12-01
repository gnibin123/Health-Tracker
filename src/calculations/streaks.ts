import type { LocalDate } from '@/types';
import { addDays } from '@/utils/dates';

/**
 * Current daily streak. Today not being logged *yet* does not break the streak:
 * we count back from today if logged, otherwise from yesterday.
 */
export function currentStreak(logged: Set<LocalDate>, today: LocalDate): number {
  let d = logged.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (logged.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export function longestStreak(logged: Set<LocalDate>): { length: number; end?: LocalDate } {
  const dates = [...logged].sort();
  let best = 0;
  let bestEnd: LocalDate | undefined;
  let run = 0;
  let prev: LocalDate | undefined;
  for (const d of dates) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    if (run > best) {
      best = run;
      bestEnd = d;
    }
    prev = d;
  }
  return { length: best, end: bestEnd };
}

/** First date on which a streak of `length` days was completed. */
export function firstStreakOf(logged: Set<LocalDate>, length: number): LocalDate | undefined {
  const dates = [...logged].sort();
  let run = 0;
  let prev: LocalDate | undefined;
  for (const d of dates) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    if (run >= length) return d;
    prev = d;
  }
  return undefined;
}
