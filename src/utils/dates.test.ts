import { addDays, dateRange, daysBetween, isLocalDate, startOfWeek, toLocalDate, weekIndex } from './dates';

describe('local dates', () => {
  it('formats with local getters, not UTC', () => {
    // 23:30 local on 1 Mar must stay 1 Mar regardless of timezone offset.
    expect(toLocalDate(new Date(2026, 2, 1, 23, 30))).toBe('2026-03-01');
    expect(toLocalDate(new Date(2026, 2, 1, 0, 5))).toBe('2026-03-01');
  });
  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });
  it('counts days between dates across DST changes', () => {
    expect(daysBetween('2026-03-01', '2026-04-01')).toBe(31);
    expect(daysBetween('2026-10-20', '2026-11-05')).toBe(16);
    expect(dateRange('2026-01-30', '2026-02-02')).toEqual(['2026-01-30', '2026-01-31', '2026-02-01', '2026-02-02']);
  });
  it('validates YYYY-MM-DD strictly', () => {
    expect(isLocalDate('2026-02-29')).toBe(false);
    expect(isLocalDate('2026-1-5')).toBe(false);
    expect(isLocalDate('2026-12-01')).toBe(true);
  });
  it('respects the configured week start', () => {
    // 2026-12-02 is a Wednesday
    expect(startOfWeek('2026-12-02', 1)).toBe('2026-11-30');
    expect(startOfWeek('2026-12-02', 0)).toBe('2026-11-29');
    expect(weekIndex('2026-11-30', 1)).toBe(0);
    expect(weekIndex('2026-12-06', 1)).toBe(6);
  });
});
