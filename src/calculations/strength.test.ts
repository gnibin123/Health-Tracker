import { defaultExercises } from '@/database/defaults';
import { session, set } from '@/test/fixtures';
import { detectPRs, epley1RM, exerciseHistory, exerciseVolume, isRealPR, setVolume, strengthTrend, summarizeExercise } from './strength';

const exById = new Map(defaultExercises().map((e) => [e.id, e]));

describe('volume', () => {
  it('sums reps × load over working sets', () => {
    const sets = [set(60, 10), set(60, 9), set(65, 7)];
    expect(exerciseVolume(sets)).toBe(600 + 540 + 455);
  });
  it('excludes warm-ups by default', () => {
    const sets = [set(40, 10, { isWarmup: true }), set(60, 10)];
    expect(exerciseVolume(sets)).toBe(600);
    expect(exerciseVolume(sets, undefined, true)).toBe(1000);
  });
  it('counts both sides for unilateral exercises', () => {
    expect(setVolume(set(20, 10), exById.get('ex_row_db'))).toBe(400);
  });
  it('gives unloaded bodyweight sets zero external volume', () => {
    expect(setVolume(set(undefined, 12), exById.get('ex_pullup'))).toBe(0);
    expect(setVolume(set(10, 8), exById.get('ex_pullup'))).toBe(80);
  });
});

describe('Epley 1RM', () => {
  it('computes weight × (1 + reps/30)', () => {
    expect(epley1RM(100, 5)).toBeCloseTo(116.67, 1);
    expect(epley1RM(100, 1)).toBe(100);
  });
  it('is undefined outside sensible rep ranges', () => {
    expect(epley1RM(60, 15)).toBeUndefined();
    expect(epley1RM(60, 0)).toBeUndefined();
    expect(epley1RM(undefined, 5)).toBeUndefined();
  });
});

describe('comparable history', () => {
  it('never mixes barbell and Smith machine bench', () => {
    const sessions = [session('2026-11-01', 'ex_bench_bb', [set(60, 8)]), session('2026-11-03', 'ex_bench_smith', [set(80, 8)])];
    const h = exerciseHistory(sessions, 'ex_bench_bb');
    expect(h).toHaveLength(1);
    expect(h[0].topWeight).toBe(60);
  });
  it('ignores in-progress and skipped sessions', () => {
    const sessions = [session('2026-11-01', 'ex_bench_bb', [set(60, 8)], { status: 'in_progress' }), session('2026-11-02', 'ex_bench_bb', [], { status: 'skipped' })];
    expect(exerciseHistory(sessions, 'ex_bench_bb')).toHaveLength(0);
  });
});

describe('strength trend', () => {
  const mk = (weights: number[]) => exerciseHistory(weights.map((w, i) => session(`2026-11-${String(i + 1).padStart(2, '0')}`, 'ex_bench_bb', [set(w, 8)])), 'ex_bench_bb');
  it('needs at least 3 comparable sessions', () => {
    expect(strengthTrend(mk([60, 62])).status).toBe('insufficient');
  });
  it('detects improving, maintaining and declining', () => {
    expect(strengthTrend(mk([60, 62.5, 65, 67.5])).status).toBe('improving');
    expect(strengthTrend(mk([60, 60, 60.5, 60])).status).toBe('maintaining');
    expect(strengthTrend(mk([70, 67.5, 65, 62.5])).status).toBe('declining');
  });
  it('is not flipped by a single bad session', () => {
    expect(strengthTrend(mk([60, 61, 62, 58])).status).not.toBe('declining');
  });
});

describe('personal records', () => {
  it('flags genuine PRs but never the first session', () => {
    const h = exerciseHistory(
      [session('2026-11-01', 'ex_squat', [set(100, 5)]), session('2026-11-04', 'ex_squat', [set(100, 5)]), session('2026-11-08', 'ex_squat', [set(105, 5)])],
      'ex_squat',
    );
    const prs = detectPRs(h);
    expect(prs.get(h[0].sessionId)).toBeUndefined();
    expect(isRealPR(prs.get(h[1].sessionId))).toBe(false);
    expect(prs.get(h[2].sessionId)).toMatchObject({ weight: true, e1rm: true });
  });
  it('summarises latest/previous/best', () => {
    const h = exerciseHistory([session('2026-11-01', 'ex_squat', [set(100, 5)]), session('2026-11-04', 'ex_squat', [set(95, 8)])], 'ex_squat');
    const s = summarizeExercise(h);
    expect(s).toMatchObject({ latestWeight: 95, previousWeight: 100, bestWeight: 100, bestReps: 8, sessions: 2 });
    expect(s.totalVolume).toBe(500 + 760);
  });
});
