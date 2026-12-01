import type { LocalDate, WeekStart } from '@/types';

const pad = (n: number) => String(n).padStart(2, '0');

/** Format a Date as the user's *local* calendar date. Never uses UTC getters. */
export function toLocalDate(d: Date = new Date()): LocalDate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const today = (): LocalDate => toLocalDate(new Date());

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isLocalDate(s: unknown): s is LocalDate {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const d = parseLocalDate(s);
  return toLocalDate(d) === s;
}

/** Parse YYYY-MM-DD into a local Date at noon (noon avoids DST edge cases). */
export function parseLocalDate(s: LocalDate): Date {
  const m = DATE_RE.exec(s);
  if (!m) throw new Error(`Invalid local date: ${s}`);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0);
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const d = parseLocalDate(date);
  d.setDate(d.getDate() + days);
  return toLocalDate(d);
}

/** Whole calendar days from a to b (b - a). */
export function daysBetween(a: LocalDate, b: LocalDate): number {
  const ms = parseLocalDate(b).getTime() - parseLocalDate(a).getTime();
  return Math.round(ms / 86_400_000);
}

/** Inclusive list of dates from start to end. */
export function dateRange(start: LocalDate, end: LocalDate): LocalDate[] {
  const out: LocalDate[] = [];
  if (start > end) return out;
  let cur = start;
  while (cur <= end) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

/** The last `n` dates ending on (and including) `end`. */
export function lastNDays(end: LocalDate, n: number): LocalDate[] {
  return dateRange(addDays(end, -(n - 1)), end);
}

export function weekday(date: LocalDate): number {
  return parseLocalDate(date).getDay();
}

export function startOfWeek(date: LocalDate, weekStart: WeekStart = 1): LocalDate {
  const wd = weekday(date);
  const diff = (wd - weekStart + 7) % 7;
  return addDays(date, -diff);
}

/** Index of the date within the user's week (0 = first day of week). */
export function weekIndex(date: LocalDate, weekStart: WeekStart = 1): number {
  return (weekday(date) - weekStart + 7) % 7;
}

export function weekDates(date: LocalDate, weekStart: WeekStart = 1): LocalDate[] {
  const s = startOfWeek(date, weekStart);
  return dateRange(s, addDays(s, 6));
}

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function weekdayNames(weekStart: WeekStart = 1, long = false): string[] {
  const src = long ? DAY_LONG : DAY_SHORT;
  return Array.from({ length: 7 }, (_, i) => src[(i + weekStart) % 7]);
}

export function formatDate(date: LocalDate, style: 'short' | 'long' | 'day' | 'weekday' = 'short'): string {
  const d = parseLocalDate(date);
  switch (style) {
    case 'day':
      return `${d.getDate()} ${MONTH_SHORT[d.getMonth()]}`;
    case 'weekday':
      return `${DAY_SHORT[d.getDay()]} ${d.getDate()}`;
    case 'long':
      return `${DAY_LONG[d.getDay()]}, ${d.getDate()} ${MONTH_SHORT[d.getMonth()]} ${d.getFullYear()}`;
    default:
      return `${d.getDate()} ${MONTH_SHORT[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
  }
}

export function relativeDayLabel(date: LocalDate, ref: LocalDate = today()): string {
  const diff = daysBetween(ref, date);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  return formatDate(date, 'long');
}

export function greeting(d: Date = new Date()): string {
  const h = d.getHours();
  if (h < 5) return 'Late night';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}
