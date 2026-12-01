import { defaultSettings } from '@/database/defaults';
import { weightSeries } from '@/test/fixtures';
import { addDays, lastNDays } from '@/utils/dates';
import { formulaTdee, mifflinStJeor, resolveTdee, trendTdee } from './tdee';

describe('Mifflin-St Jeor', () => {
  it('matches the published formula', () => {
    // 10*81 + 6.25*175 - 5*30 + 5 = 1758.75
    expect(mifflinStJeor({ weightKg: 81, heightCm: 175, age: 30, sex: 'male' })).toBeCloseTo(1758.75);
    expect(mifflinStJeor({ weightKg: 81, heightCm: 175, age: 30, sex: 'female' })).toBeCloseTo(1592.75);
  });
  it('needs all inputs', () => {
    expect(mifflinStJeor({ weightKg: 81, heightCm: undefined, age: 30, sex: 'male' })).toBeUndefined();
  });
  it('applies the activity multiplier', () => {
    const f = formulaTdee({ age: 30, heightCm: 175, sex: 'male', activityLevel: 'moderate' }, 81)!;
    expect(f.value).toBeCloseTo(1758.75 * 1.55);
  });
});

describe('trend-calibrated TDEE', () => {
  const end = '2026-11-30';
  const start = addDays(end, -27);

  it('recovers expenditure from intake and weight trend', () => {
    // Eating 2000/day while losing 0.5 kg/week → TDEE ≈ 2000 + 0.5*7700/7 = 2550
    const intake = new Map(lastNDays(end, 28).map((d) => [d, 2000]));
    const weighIns = weightSeries(start, 28, 82, -0.5 / 7);
    const r = trendTdee({ intake, weighIns, end });
    expect(r.status).toBe('ok');
    if (r.status === 'ok') {
      expect(r.value).toBeGreaterThan(2500);
      expect(r.value).toBeLessThan(2600);
      expect(r.low).toBeLessThan(r.value);
      expect(r.high).toBeGreaterThan(r.value);
    }
  });

  it('refuses with too few intake days and explains what is needed', () => {
    const intake = new Map(lastNDays(end, 10).map((d) => [d, 2000]));
    const r = trendTdee({ intake, weighIns: weightSeries(start, 28, 82, -0.07), end });
    expect(r.status).toBe('insufficient');
    if (r.status === 'insufficient') expect(r.reason).toMatch(/more days of complete calorie logs/);
  });

  it('refuses when weekly weigh-ins are too sparse', () => {
    const intake = new Map(lastNDays(end, 28).map((d) => [d, 2000]));
    const r = trendTdee({ intake, weighIns: weightSeries(start, 28, 82, -0.07, 7), end });
    expect(r.status).toBe('insufficient');
  });

  it('ignores implausibly low (incomplete) intake days', () => {
    const dates = lastNDays(end, 28);
    const intake = new Map(dates.map((d, i) => [d, i % 4 === 0 ? 300 : 2000]));
    const r = trendTdee({ intake, weighIns: weightSeries(start, 28, 82, 0), end });
    expect(r.status).toBe('ok');
    if (r.status === 'ok') {
      expect(r.avgIntake).toBe(2000);
      expect(r.intakeDays).toBe(21);
    }
  });
});

describe('resolveTdee', () => {
  const s = defaultSettings();
  const formula = formulaTdee({ age: 30, heightCm: 175, sex: 'male', activityLevel: 'moderate' }, 81);
  const trend = { status: 'ok' as const, value: 2400, low: 2250, high: 2550, avgIntake: 2000, weightSlopeKgPerWeek: -0.4, intakeDays: 25, weighInCount: 20, weeksUsed: 4, start: '', end: '' };

  it('manual mode always overrides automatic estimates', () => {
    const r = resolveTdee({ ...s, maintenanceCalories: 2600, calc: { ...s.calc, tdeeMode: 'manual' } }, formula, trend);
    expect(r).toMatchObject({ value: 2600, source: 'manual' });
  });
  it('auto mode prefers the trend estimate when available', () => {
    expect(resolveTdee({ ...s, maintenanceCalories: 2600 }, formula, trend)).toMatchObject({ value: 2400, source: 'trend' });
  });
  it('falls back to the formula, labelled as an estimate with a range', () => {
    const r = resolveTdee(s, formula, { status: 'insufficient', reason: '', intakeDays: 0, weighInCount: 0, needIntakeDays: 18, needWeeks: 3 });
    expect(r.source).toBe('formula');
    expect(r.low).toBeLessThan(r.value!);
  });
  it('reports missing TDEE instead of inventing one', () => {
    const r = resolveTdee(s, undefined, undefined);
    expect(r.source).toBe('none');
    expect(r.value).toBeUndefined();
  });
});
