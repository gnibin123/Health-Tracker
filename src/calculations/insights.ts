import type { LocalDate, UserSettings } from '@/types';
import { addDays, formatDate, lastNDays, weekdayNames } from '@/utils/dates';
import { fmtInt, fmtWeightDelta, isNum, plural } from '@/utils/format';
import { mean } from '@/utils/stats';
import type { DayBalance } from './snapshot';
import { exerciseHistory, strengthTrend } from './strength';
import { isTrainingKind, plannedDay } from './schedule';
import type { Snapshot } from './snapshot';
import type { PeriodSummary } from './summary';
import { weightRate } from './weight';

export type InsightTone = 'positive' | 'neutral' | 'caution' | 'info';

export interface Insight {
  id: string;
  tone: InsightTone;
  text: string;
  priority: number; // higher shows first
}

const lengthWord = (days: number) => (days <= 7 ? 'weekly' : `${days}-day`);

/** Deterministic, rule-based observations for a review period. Never invents data. */
export function periodInsights(sum: PeriodSummary, settings: UserSettings): Insight[] {
  const out: Insight[] = [];
  const u = settings.units;
  const n = sum.nutrition;

  // ——— Nutrition ———
  if (n.daysLogged < 3) {
    out.push({ id: 'need-calories', tone: 'info', priority: 40, text: `Log calories on at least 3 days to see nutrition insights (${n.daysLogged} logged so far).` });
  } else if (isNum(n.avgCalories) && isNum(n.calorieTarget)) {
    const diff = n.avgCalories - n.calorieTarget;
    if (Math.abs(diff) <= 75) out.push({ id: 'cal-on-target', tone: 'positive', priority: 60, text: `Your ${lengthWord(sum.days)} calorie average (${fmtInt(n.avgCalories)} kcal) was right on target.` });
    else
      out.push({
        id: 'cal-diff',
        tone: 'neutral',
        priority: 55,
        text: `Your ${lengthWord(sum.days)} calorie average was ${fmtInt(Math.abs(diff))} kcal ${diff > 0 ? 'higher' : 'lower'} than your target.`,
      });
  }
  if (n.proteinDaysJudged >= 3) {
    const ratio = n.proteinDaysHit / n.proteinDaysJudged;
    out.push({
      id: 'protein',
      tone: ratio >= 0.7 ? 'positive' : 'neutral',
      priority: 58,
      text: `You reached your protein goal on ${n.proteinDaysHit} of ${n.proteinDaysJudged} logged days.`,
    });
  }

  // ——— Energy balance ———
  if (sum.energy.daysWithData >= 4 && isNum(sum.energy.avgBalance) && sum.energy.avgBalance < -settings.calc.deficitWarning) {
    out.push({
      id: 'deficit-aggressive',
      tone: 'caution',
      priority: 90,
      text: `Your estimated deficit averaged ${fmtInt(-sum.energy.avgBalance)} kcal/day — larger than your ${fmtInt(settings.calc.deficitWarning)} kcal warning level. A smaller deficit is easier to sustain and protects training.`,
    });
  }

  // ——— Weight ———
  const w = sum.weight;
  if (w.weighIns < 3) {
    out.push({ id: 'need-weighins', tone: 'info', priority: 45, text: `Weigh in at least 3 times per week for a reliable trend (${w.weighIns} this period).` });
  } else if (isNum(w.change)) {
    const dir = w.change < -0.05 ? 'decreased' : w.change > 0.05 ? 'increased' : 'held steady';
    out.push({
      id: 'weight-change',
      tone: settings.phase === 'cutting' ? (w.change < -0.05 ? 'positive' : 'neutral') : 'neutral',
      priority: 70,
      text: dir === 'held steady' ? 'Your seven-day average weight held steady.' : `Your seven-day average weight ${dir} by ${fmtWeightDelta(Math.abs(w.change), u).replace('+', '')}.`,
    });
  }
  if (isNum(w.ratePctPerWeek) && w.ratePctPerWeek < -settings.calc.lossRateWarningPct) {
    out.push({
      id: 'loss-fast',
      tone: 'caution',
      priority: 95,
      text: `Your weight-loss rate (${Math.abs(w.ratePctPerWeek).toFixed(1)}% of body weight per week) is unusually fast relative to your ${settings.calc.lossRateWarningPct}% limit. Review recovery and calorie intake.`,
    });
  }
  if (isNum(w.waistChange) && w.waistChange <= -0.5) {
    const declining = sum.training.trends.filter((t) => t.status === 'declining').length;
    const holding = sum.training.trends.length - declining;
    if (sum.training.trends.length && declining === 0 && isNum(w.change) && Math.abs(w.change) < 0.3) {
      out.push({ id: 'recomp', tone: 'positive', priority: 80, text: 'Your waist decreased while your major lifts remained stable. This may indicate positive recomposition.' });
    } else if (holding >= declining) {
      out.push({ id: 'waist-down', tone: 'positive', priority: 62, text: 'Your waist measurement went down this period.' });
    }
  }

  // ——— Training ———
  const t = sum.training;
  if (t.plannedSoFar > 0) {
    if (t.completed >= t.plannedSoFar)
      out.push({ id: 'training-all', tone: 'positive', priority: 75, text: `You completed all ${plural(t.plannedSoFar, 'planned session')}.` });
    else out.push({ id: 'training-some', tone: 'neutral', priority: 50, text: `You completed ${t.completed} of ${t.plannedSoFar} planned sessions.` });
  } else if (t.completed > 0) {
    out.push({ id: 'training-count', tone: 'positive', priority: 50, text: `You trained ${plural(t.completed, 'time')}.` });
  }
  if (t.prs.length) out.push({ id: 'prs', tone: 'positive', priority: 72, text: `You set ${plural(t.prs.length, 'personal record')}.` });
  const declining = t.trends.filter((x) => x.status === 'declining').length;
  if (declining >= 2) out.push({ id: 'lifts-declining', tone: 'caution', priority: 85, text: `${declining} lifts are trending down. Consider reviewing recovery and training load.` });

  // ——— Activity ———
  const a = sum.activity;
  const stepTarget = settings.activityTargets.steps;
  if (a.stepDays >= 3 && isNum(a.avgSteps) && isNum(stepTarget)) {
    out.push({
      id: 'steps',
      tone: a.avgSteps >= stepTarget ? 'positive' : 'neutral',
      priority: 40,
      text: a.avgSteps >= stepTarget ? `You averaged ${fmtInt(a.avgSteps)} steps — above your ${fmtInt(stepTarget)} target.` : `You averaged ${fmtInt(a.avgSteps)} steps against a ${fmtInt(stepTarget)} target.`,
    });
  }

  // ——— Recovery ———
  const sleepTarget = settings.activityTargets.sleepHours;
  if (sum.recovery.daysLogged >= 3 && isNum(sum.recovery.avgSleep) && isNum(sleepTarget) && sum.recovery.avgSleep < sleepTarget - 0.5) {
    out.push({ id: 'sleep-short', tone: 'neutral', priority: 48, text: `You averaged ${sum.recovery.avgSleep.toFixed(1)} h of sleep, below your ${sleepTarget} h target.` });
  }

  return out.sort((x, y) => y.priority - x.priority);
}

/** Weight stable for three weeks while cutting — a nudge to check logging before changing targets. */
export function plateauInsight(s: Snapshot): Insight | undefined {
  if (s.settings.phase !== 'cutting') return undefined;
  const r = weightRate(s.weighIns, s.today, 21);
  if (!r || r.points < 8 || Math.abs(r.kgPerWeek) >= 0.1) return undefined;
  return {
    id: 'plateau',
    tone: 'neutral',
    priority: 78,
    text: 'Your weight has been stable for three weeks. Check logging consistency and recent activity before making adjustments.',
  };
}

/** One or two suggestions for the Today screen, based on what is actually logged. */
export function dailyCoach(s: Snapshot, today: DayBalance, hour = new Date().getHours()): Insight[] {
  const out: Insight[] = [];
  const st = s.settings;
  const n = today.nutrition;
  const pt = st.macroTargets.protein;

  if (s.weighIns.length === 0 && s.logs.size === 0 && s.food.size === 0) {
    return [{ id: 'start', tone: 'info', priority: 100, text: 'Start with a quick check-in. Weight and calories take under a minute, and your trends build from there.' }];
  }

  if (isNum(n.calories) && isNum(st.calorieTarget)) {
    const diff = n.calories - st.calorieTarget;
    const onTarget = Math.abs(diff) <= st.calorieTarget * 0.1;
    const proteinLeft = isNum(pt) ? pt - (n.protein ?? 0) : undefined;
    if (onTarget && isNum(proteinLeft) && proteinLeft > 5)
      out.push({ id: 'cal-ok-protein', tone: 'neutral', priority: 90, text: `Your calorie intake is on target. You still need ${fmtInt(proteinLeft)} g protein to reach your goal.` });
    else if (onTarget && isNum(proteinLeft))
      out.push({ id: 'all-on-target', tone: 'positive', priority: 90, text: 'Calories and protein are both on target today. Nicely done.' });
    else if (diff > st.calorieTarget * 0.1)
      out.push({ id: 'cal-over', tone: 'neutral', priority: 70, text: `You're ${fmtInt(diff)} kcal over today's target. One day doesn't decide your trend — the weekly average matters more.` });
    else if (isNum(proteinLeft) && proteinLeft > 5)
      out.push({ id: 'protein-left', tone: 'neutral', priority: 80, text: `${fmtInt(-diff)} kcal and ${fmtInt(proteinLeft)} g protein left for today. A protein-heavy meal fits well.` });
  } else if (isNum(n.protein) && isNum(pt) && n.protein >= pt) {
    out.push({ id: 'protein-hit', tone: 'positive', priority: 85, text: 'Protein target reached for today.' });
  }

  // Weight trend + strength holding
  const rate = weightRate(s.weighIns, s.today, 28);
  if (rate && rate.kgPerWeek < -0.05 && st.phase !== 'bulking') {
    const ids = new Set(s.sessions.filter((x) => x.status === 'completed' && x.localDate >= addDays(s.today, -28)).flatMap((x) => x.exercises.map((e) => e.exerciseId)));
    const trends = [...ids].map((id) => strengthTrend(exerciseHistory(s.sessions, id, s.exercises.get(id)))).filter((t) => t.status !== 'insufficient');
    const declining = trends.filter((t) => t.status === 'declining').length;
    if (trends.length >= 2 && declining === 0)
      out.push({ id: 'trend-strength', tone: 'positive', priority: 75, text: 'Your weight trend is declining, and your major lifts are holding steady.' });
    else out.push({ id: 'trend-down', tone: 'positive', priority: 60, text: `Your weight trend is moving down at about ${Math.abs(rate.kgPerWeek).toFixed(2)} kg per week.` });
  } else if (s.weighIns.filter((w) => w.localDate > addDays(s.today, -14)).length < 3) {
    out.push({ id: 'need-weight', tone: 'info', priority: 55, text: 'Log your weight a few mornings this week to build a reliable trend line.' });
  }

  // Steps below usual
  const stepsToday = s.logs.get(s.today)?.steps;
  const usual = mean(lastNDays(addDays(s.today, -1), 14).map((d) => s.logs.get(d)?.steps));
  if (isNum(stepsToday) && isNum(usual) && hour >= 15 && stepsToday < usual * 0.7)
    out.push({ id: 'steps-low', tone: 'neutral', priority: 65, text: 'Your step count is below your usual average. A short walk could help.' });

  // Schedule
  const planned = plannedDay(s.plan, s.today, st.weekStart, s.overrides);
  const doneToday = s.sessions.some((x) => x.localDate === s.today && x.status === 'completed');
  if (planned && !isTrainingKind(planned.kind) && !doneToday) {
    let next: { date: LocalDate; name: string } | undefined;
    for (let i = 1; i <= 7; i++) {
      const d = addDays(s.today, i);
      const p = plannedDay(s.plan, d, st.weekStart, s.overrides);
      if (p && isTrainingKind(p.kind)) {
        next = { date: d, name: p.name };
        break;
      }
    }
    if (next) {
      const when = next.date === addDays(s.today, 1) ? 'tomorrow' : `on ${weekdayNames(0, true)[new Date(next.date + 'T12:00').getDay()]}`;
      out.push({ id: 'rest-day', tone: 'neutral', priority: 68, text: `You're recovering today. Your next scheduled session is ${next.name} ${when}.` });
    }
  }

  return out.sort((a, b) => b.priority - a.priority).slice(0, 2);
}

export const insightDateLabel = (d: LocalDate) => formatDate(d, 'day');
