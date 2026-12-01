import { food, log } from '@/test/fixtures';
import { classifyBalance, dailyExpenditure, dayNutrition, energyBalance, fatEquivalentKg, macroDistribution, macroProgress, remainingAgainstTarget, resolveNutritionMode, summarizeBalance, withinCalorieRange } from './energy';

describe('energy balance', () => {
  it('reports a deficit as negative balance', () => {
    const b = energyBalance(1640, 2450)!;
    expect(b.balance).toBe(-810);
    expect(b.state).toBe('deficit');
  });
  it('reports a surplus', () => {
    expect(energyBalance(2800, 2450)!.state).toBe('surplus');
  });
  it('treats small differences as maintenance', () => {
    expect(classifyBalance(-100, 150)).toBe('maintenance');
    expect(classifyBalance(150, 150)).toBe('maintenance');
    expect(classifyBalance(151, 150)).toBe('surplus');
  });
  it('returns undefined without expenditure or intake (never assumes zero)', () => {
    expect(energyBalance(1800, undefined)).toBeUndefined();
    expect(energyBalance(undefined, 2400)).toBeUndefined();
  });
  it('keeps remaining-against-target separate from the deficit', () => {
    expect(remainingAgainstTarget(1850, 1640)).toBe(210);
    expect(energyBalance(1640, 2450)!.balance).toBe(-810);
    expect(remainingAgainstTarget(undefined, 1640)).toBeUndefined();
    expect(remainingAgainstTarget(1850, undefined)).toBe(1850);
  });
});

describe('exercise calories are not double counted', () => {
  it('does not add exercise calories when TDEE already includes activity', () => {
    expect(dailyExpenditure(2450, 'included', 400)).toEqual({ value: 2450, exerciseAdded: 0 });
  });
  it('adds them only in explicit add_logged mode', () => {
    expect(dailyExpenditure(2100, 'add_logged', 400)).toEqual({ value: 2500, exerciseAdded: 400 });
    expect(dailyExpenditure(2100, 'add_logged', undefined)).toEqual({ value: 2100, exerciseAdded: 0 });
  });
  it('has no expenditure without a TDEE', () => {
    expect(dailyExpenditure(undefined, 'included', 300).value).toBeUndefined();
  });
});

describe('nutrition source of truth', () => {
  const entries = [food('2026-12-01', { calories: 500, protein: 40, carbs: 50, fat: 10 }), food('2026-12-01', { calories: 700, protein: 50 })];
  it('uses daily totals in totals mode', () => {
    const n = dayNutrition(log('2026-12-01', { calories: 1800, protein: 150 }), []);
    expect(n).toMatchObject({ calories: 1800, protein: 150, source: 'totals' });
    expect(n.carbs).toBeUndefined();
  });
  it('sums meal entries in meals mode', () => {
    const n = dayNutrition(log('2026-12-01', { nutritionMode: 'meals' }), entries);
    expect(n).toMatchObject({ calories: 1200, protein: 90, carbs: 50, fat: 10, source: 'meals' });
  });
  it('never adds totals and meals together', () => {
    const l = log('2026-12-01', { calories: 1800, protein: 150, nutritionMode: 'totals' });
    expect(dayNutrition(l, entries).calories).toBe(1800);
    expect(dayNutrition({ ...l, nutritionMode: 'meals' }, entries).calories).toBe(1200);
  });
  it('auto-selects meals only when there are entries and no totals', () => {
    expect(resolveNutritionMode(undefined, entries)).toBe('meals');
    expect(resolveNutritionMode(log('2026-12-01', { calories: 100 }), entries)).toBe('totals');
    expect(resolveNutritionMode(undefined, [])).toBe('totals');
  });
  it('reports no source for an empty day', () => {
    expect(dayNutrition(undefined, []).source).toBe('none');
    expect(dayNutrition(undefined, []).calories).toBeUndefined();
  });
  it('keeps zero as a real value', () => {
    expect(dayNutrition(log('2026-12-01', { calories: 0 }), []).calories).toBe(0);
  });
});

describe('macros', () => {
  it('computes progress and remaining', () => {
    expect(macroProgress(110, 140)).toEqual({ consumed: 110, target: 140, remaining: 30, pct: 110 / 140 });
    expect(macroProgress(undefined, 140)).toMatchObject({ remaining: 140, pct: 0 });
    expect(macroProgress(50, undefined).target).toBeUndefined();
  });
  it('computes calorie distribution with 4/4/9', () => {
    const d = macroDistribution(100, 100, 44.444)!;
    expect(d.protein).toBeCloseTo(400 / 1200, 2);
    expect(d.fat).toBeCloseTo(400 / 1200, 2);
  });
  it('judges calorie adherence within ±10%', () => {
    expect(withinCalorieRange(1900, 1850)).toBe(true);
    expect(withinCalorieRange(2100, 1850)).toBe(false);
    expect(withinCalorieRange(undefined, 1850)).toBeUndefined();
  });
});

describe('balance summary & fat equivalent', () => {
  it('sums only days with data', () => {
    const s = summarizeBalance([
      { date: 'a', intake: 1800, expenditure: 2400, balance: -600 },
      { date: 'b' },
      { date: 'c', intake: 2000, expenditure: 2400, balance: -400 },
    ]);
    expect(s).toMatchObject({ daysWithData: 2, cumulative: -1000, avgBalance: -500, avgIntake: 1900 });
  });
  it('converts with the stated assumption', () => {
    expect(fatEquivalentKg(-7700)).toBe(-1);
    expect(fatEquivalentKg(-3850, 7700)).toBe(-0.5);
  });
});
