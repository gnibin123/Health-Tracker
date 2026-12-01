import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Dumbbell, Footprints, Lightbulb, Moon, Salad, Scale, Sparkles, Trophy, TriangleAlert } from 'lucide-react';
import { Badge, Card, CardHeader, PageHeader, Stat, Tabs } from '@/components/cards/Card';
import { IconButton } from '@/components/forms/Button';
import { useData } from '@/hooks/useData';
import { periodInsights, plateauInsight, type Insight } from '@/calculations/insights';
import { periodSummary, previousWeekRange, type PeriodSummary } from '@/calculations/summary';
import { evaluateAchievements } from '@/calculations/achievements';
import { addDays, formatDate } from '@/utils/dates';
import { fmtDistance, fmtHours, fmtInt, fmtLengthDelta, fmtMinutes, fmtWeight, fmtWeightDelta, isNum } from '@/utils/format';
import { kgToDisplay, weightUnit } from '@/utils/units';

export function ReviewPage() {
  const { snap } = useData();
  const [tab, setTab] = useState<'week' | 'month'>('week');
  const [offset, setOffset] = useState(0);
  const range = useMemo(() => {
    if (tab === 'week') {
      const r = previousWeekRange(snap.today, snap.settings.weekStart);
      return { start: addDays(r.start, -7 * offset), end: addDays(r.end, -7 * offset) };
    }
    const end = addDays(snap.today, -1 - 30 * offset);
    return { start: addDays(end, -29), end };
  }, [tab, offset, snap.today, snap.settings.weekStart]);

  return (
    <div>
      <PageHeader title="Review" sub="An automatic summary of what you logged — every observation comes from your own data." />
      <Tabs label="Review period" value={tab} onChange={(t) => { setTab(t); setOffset(0); }} tabs={[{ value: 'week', label: 'Weekly review' }, { value: 'month', label: '30-day overview' }]} />
      <div className="mb-4 flex items-center justify-between rounded-2xl bg-surface p-1">
        <IconButton label="Earlier period" onClick={() => setOffset(offset + 1)}>
          <ChevronLeft size={20} />
        </IconButton>
        <span className="text-sm font-semibold">
          {formatDate(range.start, 'day')} – {formatDate(range.end, 'day')}
        </span>
        <IconButton label="Later period" disabled={offset === 0} onClick={() => setOffset(offset - 1)}>
          <ChevronRight size={20} />
        </IconButton>
      </div>
      <ReviewBody start={range.start} end={range.end} monthly={tab === 'month'} />
    </div>
  );
}

function ReviewBody({ start, end, monthly }: { start: string; end: string; monthly: boolean }) {
  const { snap, tdee } = useData();
  const s = snap.settings;
  const u = s.units;
  const sum = useMemo(() => periodSummary(snap, start, end, tdee), [snap, start, end, tdee]);
  const insights = useMemo(() => {
    const list = periodInsights(sum, s);
    const plateau = end >= addDays(snap.today, -1) ? plateauInsight(snap) : undefined;
    return plateau ? [plateau, ...list] : list;
  }, [sum, s, snap, end]);
  const achievements = useMemo(() => evaluateAchievements(snap).filter((a) => a.unlockedOn && a.unlockedOn >= start && a.unlockedOn <= end), [snap, start, end]);
  const n = sum.nutrition;
  const w = sum.weight;

  return (
    <div className="grid gap-4">
      <CoachInsights insights={insights} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Weight" icon={<Scale size={16} />} empty={w.weighIns === 0 ? 'No weigh-ins in this period.' : undefined}>
          <Stat size="sm" label="Average at start" value={fmtWeight(w.startAvg, u, false)} unit={weightUnit(u)} />
          <Stat size="sm" label="Average at end" value={fmtWeight(w.endAvg, u, false)} unit={weightUnit(u)} />
          <Stat size="sm" label="Change" value={fmtWeightDelta(w.change, u, false)} unit={weightUnit(u)} />
          <Stat size="sm" label="Rate" value={isNum(w.ratePerWeek) ? fmtWeightDelta(w.ratePerWeek, u, false) : '—'} unit={isNum(w.ratePerWeek) ? `${weightUnit(u)}/wk` : undefined} sub={isNum(w.ratePctPerWeek) ? `${w.ratePctPerWeek.toFixed(2)}% per week` : undefined} />
          <Stat size="sm" label="Waist change" value={isNum(w.waistChange) ? fmtLengthDelta(w.waistChange, u) : '—'} />
          <Stat size="sm" label="Weigh-ins" value={w.weighIns} />
        </Section>
        <Section title="Nutrition" icon={<Salad size={16} />} empty={n.daysLogged === 0 ? 'No calories logged in this period.' : undefined}>
          <Stat size="sm" label="Avg calories" value={fmtInt(n.avgCalories)} unit="kcal" sub={isNum(n.calorieTarget) ? `Target ${fmtInt(n.calorieTarget)}` : undefined} />
          <Stat size="sm" label="Avg protein" value={fmtInt(n.avgProtein)} unit="g" />
          <Stat size="sm" label="Avg carbs / fat" value={`${fmtInt(n.avgCarbs)} / ${fmtInt(n.avgFat)}`} unit="g" />
          <Stat size="sm" label="Days in calorie range" value={n.calorieDaysJudged ? `${n.daysInCalorieRange}/${n.calorieDaysJudged}` : '—'} sub="within ±10%" />
          <Stat size="sm" label="Protein adherence" value={n.proteinDaysJudged ? `${Math.round((n.proteinDaysHit / n.proteinDaysJudged) * 100)}%` : '—'} sub={n.proteinDaysJudged ? `${n.proteinDaysHit} of ${n.proteinDaysJudged} days` : undefined} />
          <Stat size="sm" label="Avg est. balance" value={isNum(sum.energy.avgBalance) ? `${sum.energy.avgBalance > 0 ? '+' : '−'}${fmtInt(Math.abs(sum.energy.avgBalance))}` : '—'} unit="kcal/day" />
        </Section>
        <Section title="Training" icon={<Dumbbell size={16} />}>
          <Stat size="sm" label="Workouts" value={sum.training.completed} sub={sum.training.plannedSoFar ? `of ${sum.training.plannedSoFar} planned` : undefined} />
          <Stat size="sm" label="Consistency" value={sum.training.plannedSoFar ? `${Math.min(100, Math.round((sum.training.completed / sum.training.plannedSoFar) * 100))}%` : '—'} />
          <Stat size="sm" label="Volume" value={fmtInt(kgToDisplay(sum.training.volume, u))} unit={weightUnit(u)} />
          <Stat size="sm" label="Training time" value={fmtMinutes(sum.training.minutes)} />
          <Stat size="sm" label="Lifts improving" value={sum.training.trends.filter((t) => t.status === 'improving').length} sub={`${sum.training.trends.filter((t) => t.status === 'maintaining').length} stable, ${sum.training.trends.filter((t) => t.status === 'declining').length} declining`} />
          <Stat size="sm" label="Personal records" value={sum.training.prs.length} />
        </Section>
        <Section title="Activity" icon={<Footprints size={16} />}>
          <Stat size="sm" label="Avg steps" value={fmtInt(sum.activity.avgSteps)} sub={sum.activity.stepDays ? `${sum.activity.daysHitSteps} days at goal` : undefined} />
          <Stat size="sm" label="Distance" value={isNum(sum.activity.totalDistanceKm) ? fmtDistance(sum.activity.totalDistanceKm, u) : '—'} />
          <Stat size="sm" label="Cardio sessions" value={sum.activity.cardioSessions} />
          <Stat size="sm" label="Cardio minutes" value={fmtInt(sum.activity.cardioMinutes)} />
        </Section>
        <Section title="Recovery" icon={<Moon size={16} />} empty={sum.recovery.daysLogged === 0 ? 'No recovery data logged.' : undefined}>
          <Stat size="sm" label="Avg sleep" value={isNum(sum.recovery.avgSleep) ? fmtHours(sum.recovery.avgSleep) : '—'} />
          <Stat size="sm" label="Avg energy" value={isNum(sum.recovery.avgEnergy) ? sum.recovery.avgEnergy.toFixed(1) : '—'} unit="/5" />
          <Stat size="sm" label="Avg soreness" value={isNum(sum.recovery.avgSoreness) ? sum.recovery.avgSoreness.toFixed(1) : '—'} unit="/5" />
          <Stat size="sm" label="Avg stress" value={isNum(sum.recovery.avgStress) ? sum.recovery.avgStress.toFixed(1) : '—'} unit="/5" />
        </Section>
        {monthly && <MonthTimeline sum={sum} achievements={achievements.map((a) => ({ id: a.def.id, title: a.def.title, date: a.unlockedOn! }))} />}
      </div>
    </div>
  );
}

function CoachInsights({ insights }: { insights: Insight[] }) {
  return (
    <Card raised aria-labelledby="coach-h">
      <CardHeader id="coach-h" title="Coach insights" icon={<Lightbulb size={16} />} sub="Rule-based, from your logged data only" />
      {insights.length ? (
        <ul className="space-y-3">
          {insights.map((i) => (
            <li key={i.id} className="flex gap-3 text-[15px] leading-snug">
              <span className={`mt-0.5 shrink-0 ${i.tone === 'positive' ? 'text-lime' : i.tone === 'caution' ? 'text-amber' : i.tone === 'info' ? 'text-faint' : 'text-cyan'}`}>
                {i.tone === 'caution' ? <TriangleAlert size={16} /> : i.tone === 'positive' ? <Sparkles size={16} /> : <Lightbulb size={16} />}
              </span>
              <span className={i.tone === 'info' ? 'text-muted' : ''}>{i.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Not enough data for an analysis. Keep logging your daily check-ins.</p>
      )}
    </Card>
  );
}

function Section({ title, icon, children, empty }: { title: string; icon: React.ReactNode; children: React.ReactNode; empty?: string }) {
  return (
    <Card aria-label={title}>
      <CardHeader title={title} icon={icon} />
      {empty ? <p className="text-sm text-muted">{empty}</p> : <div className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3">{children}</div>}
    </Card>
  );
}

function MonthTimeline({ sum, achievements }: { sum: PeriodSummary; achievements: { id: string; title: string; date: string }[] }) {
  const { snap } = useData();
  const events = [
    ...achievements.map((a) => ({ date: a.date, text: a.title, kind: 'badge' as const })),
    ...sum.training.prs.map((p) => ({ date: p.date, text: `PR: ${snap.exercises.get(p.exerciseId)?.name ?? 'Lift'}`, kind: 'pr' as const })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <Card aria-label="Achievements timeline" className="lg:col-span-2">
      <CardHeader title="Achievements and records" icon={<Trophy size={16} />} />
      {!events.length ? (
        <p className="text-sm text-muted">No new milestones or records in this period — consistency builds them.</p>
      ) : (
        <ol className="relative ml-2 space-y-3 border-l border-line pl-5">
          {events.map((e, i) => (
            <li key={i} className="relative">
              <span className={`absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full ${e.kind === 'pr' ? 'bg-lime' : 'bg-cyan'}`} />
              <span className="text-xs text-faint">{formatDate(e.date, 'day')}</span>
              <div className="flex items-center gap-2 text-sm">
                {e.text} {e.kind === 'pr' && <Badge tone="lime">PR</Badge>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
