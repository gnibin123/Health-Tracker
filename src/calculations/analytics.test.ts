import { activity, log, meas, session, set, settings, snap, weightSeries, wi } from '@/test/fixtures';
import { addDays, lastNDays } from '@/utils/dates';
import { evaluateAchievements } from './achievements';
import { dailyCoach, periodInsights, plateauInsight } from './insights';
import { analyzeRecomposition } from './recomposition';
import { readiness, recoveryObservations } from './recovery';
import { consistencyStreak, dayStatus, weekTraining } from './schedule';
import { balanceOn, checkinDates, tdeeFor } from './snapshot';
import { currentStreak, longestStreak } from './streaks';
import { periodSummary } from './summary';

const TODAY = '2026-12-01'; // Tuesday

describe('weekly summary', () => {
  it('summarises a full week of data', () => {
    const dates = lastNDays('2026-11-30', 7);
    const s = snap({
      today: TODAY,
      logs: dates.map((d, i) => log(d, { calories: 1850 + (i % 2 ? 50 : -50), protein: i < 6 ? 145 : 100, steps: 11000, sleepHours: 7.5, energy: 4, soreness: 2 })),
      weighIns: weightSeries('2026-11-17', 14, 81, -0.05),
      sessions: dates.slice(0, 5).map((d) => session(d, 'ex_bench_bb', [set(60, 8)])),
    });
    const sum = periodSummary(s, dates[0], dates[6], tdeeFor(s));
    expect(sum.nutrition.daysLogged).toBe(7);
    expect(sum.nutrition.avgCalories).toBeCloseTo(1850 - 50 / 7, 0);
    expect(sum.nutrition.proteinDaysHit).toBe(6);
    expect(sum.nutrition.daysInCalorieRange).toBe(7);
    expect(sum.weight.change).toBeLessThan(0);
    expect(sum.training.completed).toBe(5);
    expect(sum.activity.avgSteps).toBe(11000);
    expect(sum.recovery.avgSleep).toBe(7.5);

    const ins = periodInsights(sum, s.settings);
    expect(ins.map((i) => i.text).join(' ')).toMatch(/protein goal on 6 of 7/);
    expect(ins.some((i) => /seven-day average weight decreased/.test(i.text))).toBe(true);
  });

  it('handles missing data without fabricating values', () => {
    const s = snap({ today: TODAY });
    const sum = periodSummary(s, '2026-11-24', '2026-11-30', tdeeFor(s));
    expect(sum.nutrition.avgCalories).toBeUndefined();
    expect(sum.weight.change).toBeUndefined();
    expect(sum.recovery.avgSleep).toBeUndefined();
    const ins = periodInsights(sum, s.settings);
    expect(ins.find((i) => i.id === 'need-calories')).toBeDefined();
    expect(ins.find((i) => i.id === 'need-weighins')).toBeDefined();
    expect(ins.find((i) => i.id === 'cal-diff')).toBeUndefined();
  });

  it('summarises 30 days (monthly)', () => {
    const dates = lastNDays('2026-11-30', 30);
    const s = snap({ today: TODAY, logs: dates.map((d) => log(d, { calories: 2000 })), weighIns: weightSeries(dates[0], 30, 82, -0.05) });
    const sum = periodSummary(s, dates[0], dates[29], tdeeFor(s));
    expect(sum.days).toBe(30);
    expect(sum.nutrition.avgCalories).toBe(2000);
    expect(periodInsights(sum, s.settings).find((i) => i.id === 'cal-diff')?.text).toMatch(/150 kcal higher/);
  });

  it('warns about unusually fast weight loss', () => {
    const s = snap({ today: TODAY, weighIns: weightSeries('2026-11-03', 28, 85, -1.5 / 7) });
    const sum = periodSummary(s, '2026-11-24', '2026-11-30', tdeeFor(s));
    expect(periodInsights(sum, s.settings).find((i) => i.id === 'loss-fast')?.tone).toBe('caution');
  });

  it('detects a three-week plateau while cutting', () => {
    const s = snap({ today: TODAY, weighIns: weightSeries(addDays(TODAY, -20), 21, 80, 0) });
    expect(plateauInsight(s)?.id).toBe('plateau');
  });
});

describe('daily coach', () => {
  it('nudges protein when calories are on target', () => {
    const s = snap({ today: TODAY, logs: [log(TODAY, { calories: 1800, protein: 110 })], weighIns: [wi(TODAY, 80)] });
    const tips = dailyCoach(s, balanceOn(s, TODAY, tdeeFor(s)), 12);
    expect(tips[0].text).toBe('Your calorie intake is on target. You still need 30 g protein to reach your goal.');
  });
  it('prompts a first check-in with no data', () => {
    const s = snap({ today: TODAY });
    expect(dailyCoach(s, balanceOn(s, TODAY, tdeeFor(s)))[0].id).toBe('start');
  });
  it('is recovering on a rest day and names the next session', () => {
    // Default plan: index 6 (Sunday with Monday start) is Rest; Monday is Chest & Shoulders.
    const sunday = '2026-12-06';
    const s = snap({ today: sunday, weighIns: [wi(sunday, 80)] });
    const tips = dailyCoach(s, balanceOn(s, sunday, tdeeFor(s)), 10);
    expect(tips.some((t) => /recovering today.*Chest & Shoulders tomorrow/.test(t.text))).toBe(true);
  });
});

describe('energy balance via snapshot', () => {
  it('uses manual TDEE and never adds exercise in included mode', () => {
    const s = snap({
      today: TODAY,
      settings: settings({ maintenanceCalories: 2450, calc: { tdeeMode: 'manual' } as never }),
      logs: [log(TODAY, { calories: 1640, activeCalories: 500 })],
    });
    const b = balanceOn(s, TODAY, tdeeFor(s));
    expect(b.expenditure).toBe(2450);
    expect(b.balance?.balance).toBe(-810);
    expect(b.exerciseCalories).toBe(500);
  });
  it('adds logged exercise only in add_logged mode', () => {
    const s = snap({
      today: TODAY,
      settings: settings({ maintenanceCalories: 2100, calc: { tdeeMode: 'manual', exerciseCalorieMode: 'add_logged' } as never }),
      logs: [log(TODAY, { calories: 1800 })],
      activities: [activity(TODAY, { calories: 300 })],
    });
    expect(balanceOn(s, TODAY, tdeeFor(s)).expenditure).toBe(2400);
  });
});

describe('schedule & streaks', () => {
  it('does not mark a session missed until its day has passed', () => {
    const planned = { id: 'x', name: 'Legs', kind: 'strength' as const };
    expect(dayStatus({ date: TODAY, today: TODAY, planned, sessions: [], activities: [] })).toBe('planned');
    expect(dayStatus({ date: addDays(TODAY, -1), today: TODAY, planned, sessions: [], activities: [] })).toBe('missed');
  });
  it('never penalises rest days', () => {
    expect(dayStatus({ date: addDays(TODAY, -1), today: TODAY, planned: { id: 'r', name: 'Rest', kind: 'rest' }, sessions: [], activities: [] })).toBe('rest');
  });
  it('summarises a training week', () => {
    const s = snap({ today: TODAY });
    const w = weekTraining({ date: TODAY, today: TODAY, weekStart: 1, plan: s.plan, overrides: [], sessions: [session('2026-11-30', 'ex_bench_bb', [set(60, 10)], { durationMin: 50 })], activities: [], exercises: s.exercises, target: 5 });
    expect(w.plannedCount).toBe(5);
    expect(w.completed).toBe(1);
    expect(w.totalVolume).toBe(600);
    expect(w.trainingMinutes).toBe(50);
    expect(w.statuses[0]).toBe('completed');
    expect(w.statuses[1]).toBe('planned');
  });
  it('counts consistency streak without breaking on an unfinished week', () => {
    const n = consistencyStreak({ today: TODAY, weekStart: 1, goalFor: () => 3, completedFor: (ws) => (ws === '2026-11-30' ? 1 : 3), maxWeeks: 3 });
    expect(n).toBe(3);
  });
  it('computes check-in streaks', () => {
    const set_ = new Set(['2026-11-28', '2026-11-29', '2026-11-30']);
    expect(currentStreak(set_, TODAY)).toBe(3); // today not yet logged
    expect(currentStreak(new Set([...set_, TODAY]), TODAY)).toBe(4);
    expect(currentStreak(new Set(['2026-11-25']), TODAY)).toBe(0);
    expect(longestStreak(set_).length).toBe(3);
  });
});

describe('recomposition', () => {
  const lifts = (dates: string[], weights: number[]) => dates.map((d, i) => session(d, 'ex_bench_bb', [set(weights[i], 8)]));
  it('reports insufficient data with what is missing', () => {
    const r = analyzeRecomposition(snap({ today: TODAY }));
    expect(r.status).toBe('insufficient');
    expect(r.missing.length).toBeGreaterThan(0);
  });
  it('detects potential recomposition', () => {
    const s = snap({
      today: TODAY,
      weighIns: weightSeries(addDays(TODAY, -27), 28, 80, 0),
      measurements: [meas(addDays(TODAY, -25), { waist: 88 }), meas(TODAY, { waist: 86.5 })],
      sessions: lifts([addDays(TODAY, -20), addDays(TODAY, -13), addDays(TODAY, -6), TODAY], [60, 61, 62.5, 63]),
    });
    expect(analyzeRecomposition(s).status).toBe('recomposition');
  });
  it('detects fat-loss progress', () => {
    const s = snap({
      today: TODAY,
      weighIns: weightSeries(addDays(TODAY, -27), 28, 82, -0.07),
      measurements: [meas(addDays(TODAY, -25), { waist: 90 }), meas(TODAY, { waist: 88 })],
    });
    expect(analyzeRecomposition(s).status).toBe('fat_loss');
  });
  it('flags a possible strength concern on rapid loss with declining lifts', () => {
    const d = [addDays(TODAY, -20), addDays(TODAY, -13), addDays(TODAY, -6), TODAY];
    const s = snap({
      today: TODAY,
      weighIns: weightSeries(addDays(TODAY, -27), 28, 85, -0.2),
      measurements: [meas(addDays(TODAY, -25), { waist: 90 }), meas(TODAY, { waist: 87 })],
      sessions: [...lifts(d, [80, 75, 72, 68]), ...d.map((x, i) => session(x, 'ex_squat', [set([100, 95, 90, 85][i], 5)]))],
    });
    expect(analyzeRecomposition(s).status).toBe('strength_concern');
  });
});

describe('recovery', () => {
  it('observes decreased sleep and elevated soreness', () => {
    const logs = new Map(
      lastNDays(TODAY, 14).map((d, i) => [d, log(d, { sleepHours: i < 7 ? 8 : 6.5, soreness: i >= 11 ? 4 : 2 })]),
    );
    const obs = recoveryObservations(logs, TODAY);
    expect(obs.find((o) => o.id === 'sleep-down')).toBeDefined();
    expect(obs.find((o) => o.id === 'soreness-high')).toBeDefined();
  });
  it('requires at least 3 inputs for readiness and discloses them', () => {
    expect(readiness(log(TODAY, { sleepHours: 8, energy: 5 }))).toBeUndefined();
    const r = readiness(log(TODAY, { sleepHours: 8, energy: 5, soreness: 1 }))!;
    expect(r.score).toBe(100);
    expect(r.inputs.map((i) => i.label)).toEqual(['Sleep', 'Energy', 'Soreness']);
  });
});

describe('achievements', () => {
  it('unlocks from real data only and never for restriction', () => {
    const dates = lastNDays(TODAY, 7);
    const s = snap({ today: TODAY, weighIns: dates.map((d) => wi(d, 80)), logs: dates.map((d) => log(d, { protein: 150 })) });
    const res = new Map(evaluateAchievements(s).map((a) => [a.def.id, a.unlockedOn]));
    expect(res.get('streak-7')).toBe(TODAY);
    expect(res.get('protein-7')).toBe(TODAY);
    expect(res.get('workouts-1')).toBeUndefined();
    expect(checkinDates(s).size).toBe(7);
  });
  it('awards weight milestones from the 7-day trend, not a single weigh-in', () => {
    const s = snap({ today: TODAY, weighIns: [wi('2026-11-01', 81), wi('2026-11-02', 79.5)] });
    expect(new Map(evaluateAchievements(s).map((a) => [a.def.id, a.unlockedOn])).get('lost-1')).toBeUndefined();
  });
});
