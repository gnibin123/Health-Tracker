import type { DailyLog, LocalDate } from '@/types';
import { addDays, lastNDays } from '@/utils/dates';
import { isNum } from '@/utils/format';
import { mean } from '@/utils/stats';

export interface Observation {
  id: string;
  tone: 'positive' | 'neutral' | 'caution';
  text: string;
}

function windowValues(logs: Map<LocalDate, DailyLog>, end: LocalDate, days: number, key: keyof DailyLog): number[] {
  return lastNDays(end, days)
    .map((d) => logs.get(d)?.[key])
    .filter(isNum) as number[];
}

/** Plain observations about recovery trends. No diagnoses, no composite score. */
export function recoveryObservations(logs: Map<LocalDate, DailyLog>, end: LocalDate): Observation[] {
  const out: Observation[] = [];
  const prevEnd = addDays(end, -7);

  const sNow = windowValues(logs, end, 7, 'sleepHours');
  const sPrev = windowValues(logs, prevEnd, 7, 'sleepHours');
  if (sNow.length >= 3 && sPrev.length >= 3) {
    const diff = mean(sNow)! - mean(sPrev)!;
    if (diff <= -0.5) out.push({ id: 'sleep-down', tone: 'caution', text: `Your average sleep duration has decreased this week (${Math.abs(diff * 60).toFixed(0)} min less per night).` });
    else if (diff >= 0.5) out.push({ id: 'sleep-up', tone: 'positive', text: `You're sleeping more this week — about ${(diff * 60).toFixed(0)} min extra per night.` });
    else out.push({ id: 'sleep-stable', tone: 'neutral', text: 'Your sleep duration has been consistent with last week.' });
  }

  // Soreness ≥ 4 on each of the last three days (ending today or yesterday).
  for (const e of [end, addDays(end, -1)]) {
    const last3 = lastNDays(e, 3).map((d) => logs.get(d)?.soreness);
    if (last3.every((v) => isNum(v) && v >= 4)) {
      out.push({ id: 'soreness-high', tone: 'caution', text: 'Your reported soreness has been elevated for three days. An easier session or extra rest may help.' });
      break;
    }
  }

  const eNow = windowValues(logs, end, 7, 'energy');
  if (eNow.length >= 4) {
    const avg = mean(eNow)!;
    const spread = Math.max(...eNow) - Math.min(...eNow);
    if (spread <= 1 && avg >= 3) out.push({ id: 'energy-stable', tone: 'positive', text: 'Your energy levels have remained stable.' });
    else if (avg < 2.5) out.push({ id: 'energy-low', tone: 'caution', text: 'Your energy has been on the low side this week. Sleep, stress and intake are worth a look.' });
  }

  const rNow = windowValues(logs, end, 7, 'restingHr');
  const rPrev = windowValues(logs, prevEnd, 7, 'restingHr');
  if (rNow.length >= 3 && rPrev.length >= 3) {
    const diff = mean(rNow)! - mean(rPrev)!;
    if (diff >= 5) out.push({ id: 'rhr-up', tone: 'neutral', text: `Your resting heart rate is about ${diff.toFixed(0)} bpm higher than last week.` });
  }

  const stNow = windowValues(logs, end, 7, 'stress');
  if (stNow.length >= 3 && mean(stNow)! >= 4) out.push({ id: 'stress-high', tone: 'caution', text: 'Reported stress has been high this week.' });

  return out;
}

export interface ReadinessInput {
  label: string;
  raw: string;
  score: number; // 0–1
}

export interface Readiness {
  score: number; // 0–100
  inputs: ReadinessInput[];
}

export const READINESS_METHOD =
  'Average of the inputs you logged today, each scaled 0–1: sleep hours ÷ your sleep target (capped at 1), sleep quality, energy, and inverted soreness and stress (1–5 scales). Needs at least 3 inputs. It is a summary of your own ratings, not a physiological measurement.';

/** Optional, fully disclosed readiness summary. */
export function readiness(log: DailyLog | undefined, sleepTarget = 8): Readiness | undefined {
  if (!log) return undefined;
  const inputs: ReadinessInput[] = [];
  if (isNum(log.sleepHours)) inputs.push({ label: 'Sleep', raw: `${log.sleepHours} h`, score: Math.min(1, log.sleepHours / sleepTarget) });
  if (isNum(log.sleepQuality)) inputs.push({ label: 'Sleep quality', raw: `${log.sleepQuality}/5`, score: (log.sleepQuality - 1) / 4 });
  if (isNum(log.energy)) inputs.push({ label: 'Energy', raw: `${log.energy}/5`, score: (log.energy - 1) / 4 });
  if (isNum(log.soreness)) inputs.push({ label: 'Soreness', raw: `${log.soreness}/5`, score: (5 - log.soreness) / 4 });
  if (isNum(log.stress)) inputs.push({ label: 'Stress', raw: `${log.stress}/5`, score: (5 - log.stress) / 4 });
  if (inputs.length < 3) return undefined;
  return { score: Math.round((inputs.reduce((a, i) => a + i.score, 0) / inputs.length) * 100), inputs };
}
