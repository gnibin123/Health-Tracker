import { addDays } from '@/utils/dates';
import { isNum } from '@/utils/format';
import type { Snapshot } from './snapshot';
import { exerciseHistory, strengthTrend } from './strength';
import { measurementChange, weightRate } from './weight';

export type RecompStatus = 'recomposition' | 'fat_loss' | 'strength_concern' | 'gaining' | 'unclear' | 'insufficient';

export interface RecompAnalysis {
  status: RecompStatus;
  title: string;
  detail: string;
  windowDays: number;
  signals: {
    weightRateKgPerWeek?: number;
    weightRatePct?: number;
    waistChangeCm?: number;
    bodyFatChange?: number;
    lifts: { improving: number; maintaining: number; declining: number };
  };
  missing: string[];
}

/**
 * Reads several trends together. These are trend interpretations, not body-composition
 * measurements or medical assessments.
 */
export function analyzeRecomposition(s: Snapshot, windowDays = 28): RecompAnalysis {
  const end = s.today;
  const start = addDays(end, -(windowDays - 1));
  const rate = weightRate(s.weighIns, end, windowDays);
  const waist = measurementChange(s.measurements, 'waist', start, end);
  const bf = measurementChange(s.measurements, 'bodyFatPct', start, end);

  const lifts = { improving: 0, maintaining: 0, declining: 0 };
  const recentIds = new Set(
    s.sessions.filter((x) => x.status === 'completed' && x.localDate >= start).flatMap((x) => x.exercises.map((e) => e.exerciseId)),
  );
  for (const id of recentIds) {
    const t = strengthTrend(exerciseHistory(s.sessions.filter((x) => x.localDate <= end), id, s.exercises.get(id)));
    if (t.status !== 'insufficient') lifts[t.status]++;
  }
  const liftsKnown = lifts.improving + lifts.maintaining + lifts.declining;

  const signals = {
    weightRateKgPerWeek: rate?.kgPerWeek,
    weightRatePct: rate?.pctPerWeek,
    waistChangeCm: waist.change,
    bodyFatChange: bf.change,
    lifts,
  };

  const missing: string[] = [];
  if (!rate) missing.push('at least 4 weigh-ins spread over 10+ days');
  if (!isNum(waist.change)) missing.push('two waist measurements in the last 4 weeks');
  if (!liftsKnown) missing.push('3+ logged sessions of the same lift');

  if (!rate || (!isNum(waist.change) && !liftsKnown)) {
    return {
      status: 'insufficient',
      title: 'Not enough data yet',
      detail: `To read your body-composition trend, add ${missing.join(', ')}.`,
      windowDays,
      signals,
      missing,
    };
  }

  const kgw = rate.kgPerWeek;
  const pct = rate.pctPerWeek ?? 0;
  const waistDown = isNum(waist.change) && waist.change <= -0.5;
  const waistUp = isNum(waist.change) && waist.change >= 0.5;
  const strengthOk = liftsKnown === 0 || lifts.declining <= lifts.improving + lifts.maintaining;
  const strengthDropping = liftsKnown > 0 && lifts.declining >= 2 && lifts.declining > lifts.improving;

  if (pct <= -1 && strengthDropping) {
    return {
      status: 'strength_concern',
      title: 'Possible strength concern',
      detail: 'Weight is dropping quickly and several lifts are trending down. Review recovery, protein and the size of your deficit.',
      windowDays,
      signals,
      missing,
    };
  }
  if (kgw <= -0.1 && (waistDown || !isNum(waist.change)) && strengthOk) {
    return {
      status: 'fat_loss',
      title: 'Fat-loss progress',
      detail: `Weight trend is falling${waistDown ? ', your waist is shrinking' : ''}${liftsKnown ? ' and strength is reasonably maintained' : ''}.`,
      windowDays,
      signals,
      missing,
    };
  }
  if (Math.abs(kgw) < 0.1 && waistDown && liftsKnown > 0 && strengthOk) {
    return {
      status: 'recomposition',
      title: 'Potential recomposition',
      detail: 'Weight is roughly stable while your waist decreases and strength holds or improves.',
      windowDays,
      signals,
      missing,
    };
  }
  if (kgw >= 0.1 && waistUp) {
    return {
      status: 'gaining',
      title: 'Weight and waist rising',
      detail: 'Both weight and waist are trending up. If you are cutting, check logging accuracy and intake.',
      windowDays,
      signals,
      missing,
    };
  }
  return {
    status: 'unclear',
    title: 'No clear pattern yet',
    detail: 'Your signals point in different directions. Keep logging — trends become clearer over 3–4 weeks.',
    windowDays,
    signals,
    missing,
  };
}
