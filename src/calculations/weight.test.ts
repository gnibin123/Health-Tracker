import { meas, wi, weightSeries } from '@/test/fixtures';
import { measurementChange, rollingAverage, trendWeightOn, weeksToGoal, weightOverview, weightRate } from './weight';

describe('rolling average', () => {
  it('averages the trailing 7 calendar days, skipping missing days', () => {
    const ws = [wi('2026-11-01', 80), wi('2026-11-03', 82), wi('2026-11-07', 81)];
    const pts = rollingAverage(ws, 7, '2026-11-01', '2026-11-09');
    expect(pts.find((p) => p.date === '2026-11-07')).toMatchObject({ avg: 81, n: 3 });
    // 2026-11-02 has no weigh-in but is still inside the window of 11-01
    expect(pts.find((p) => p.date === '2026-11-02')).toMatchObject({ avg: 80, n: 1 });
    // By 11-09, 11-01 and 11-03 … 11-03 still in window (11-03..11-09)
    expect(pts.find((p) => p.date === '2026-11-09')).toMatchObject({ avg: 81.5, n: 2 });
  });
  it('returns nothing for no data', () => {
    expect(rollingAverage([])).toEqual([]);
    expect(trendWeightOn([], '2026-11-01')).toBeUndefined();
  });
});

describe('weight rate', () => {
  it('needs enough spread-out weigh-ins', () => {
    expect(weightRate([wi('2026-11-01', 80), wi('2026-11-02', 79.8)], '2026-11-02')).toBeUndefined();
    expect(weightRate(weightSeries('2026-11-01', 5, 80, -0.1), '2026-11-05')).toBeUndefined(); // span < 10 days
  });
  it('fits a line in kg/week and % body weight', () => {
    const r = weightRate(weightSeries('2026-11-01', 28, 80, -0.5 / 7), '2026-11-28')!;
    expect(r.kgPerWeek).toBeCloseTo(-0.5, 2);
    expect(r.pctPerWeek).toBeLessThan(0);
  });
});

describe('weight overview', () => {
  it('computes change from start and remaining to goal using the trend', () => {
    const ws = weightSeries('2026-11-01', 14, 81, -0.1);
    const o = weightOverview(ws, '2026-11-14', 81, 75);
    expect(o.totalChange).toBeLessThan(0);
    expect(o.remainingToGoal).toBeGreaterThan(0);
    expect(o.progressPct).toBeGreaterThan(0);
    expect(o.progressPct).toBeLessThan(1);
  });
  it('estimates weeks to goal only when moving towards it', () => {
    expect(weeksToGoal(4, { kgPerWeek: -0.5, points: 10, spanDays: 20 })).toBe(8);
    expect(weeksToGoal(4, { kgPerWeek: 0.2, points: 10, spanDays: 20 })).toBeUndefined();
  });
});

describe('measurements', () => {
  it('reports change between first and latest in range', () => {
    const ms = [meas('2026-11-01', { waist: 90 }), meas('2026-11-08', { chest: 100 }), meas('2026-11-15', { waist: 88.5 })];
    const c = measurementChange(ms, 'waist');
    expect(c.change).toBeCloseTo(-1.5);
    expect(c.latest?.date).toBe('2026-11-15');
  });
  it('supports custom measurements', () => {
    const ms = [meas('2026-11-01', { custom: { neck: 40 } }), meas('2026-11-10', { custom: { neck: 39 } })];
    expect(measurementChange(ms, 'custom:neck').change).toBe(-1);
  });
});
