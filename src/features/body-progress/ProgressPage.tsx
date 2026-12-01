import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Camera, Flag, Ruler, Scale, Trash2, Trophy } from 'lucide-react';
import { Badge, Card, CardHeader, PageHeader, Stat } from '@/components/cards/Card';
import { ProgressBar } from '@/components/charts/Progress';
import { RANGE_OPTIONS, WeightChart, type RangeKey } from '@/components/charts/Charts';
import { Button, IconButton } from '@/components/forms/Button';
import { Segmented } from '@/components/forms/fields';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useToast } from '@/components/feedback/Toast';
import { useQuickActions } from '@/components/layout/QuickActions';
import { deleteWeighIn } from '@/database/repo';
import { useData } from '@/hooks/useData';
import { analyzeRecomposition } from '@/calculations/recomposition';
import { evaluateAchievements } from '@/calculations/achievements';
import { measurementChange, rollingAverage, weeksToGoal, weightOverview, weightRate } from '@/calculations/weight';
import { addDays, dateRange, formatDate } from '@/utils/dates';
import { fmtLengthDelta, fmtWeight, fmtWeightDelta, isNum } from '@/utils/format';
import { kgToDisplay, weightUnit } from '@/utils/units';

export function ProgressPage() {
  const { snap } = useData();
  const s = snap.settings;
  const u = s.units;
  const qa = useQuickActions();
  const toast = useToast();
  const [range, setRange] = useState<RangeKey>('90');
  const ov = weightOverview(snap.weighIns, snap.today, s.startingWeightKg, s.goalWeightKg);
  const rate = weightRate(snap.weighIns, snap.today, 28);
  const eta = weeksToGoal(ov.remainingToGoal, rate);
  const recomp = useMemo(() => analyzeRecomposition(snap), [snap]);
  const recent = useMemo(() => evaluateAchievements(snap).filter((a) => a.unlockedOn).sort((a, b) => b.unlockedOn!.localeCompare(a.unlockedOn!)).slice(0, 4), [snap]);

  const chartData = useMemo(() => {
    if (!snap.weighIns.length) return [];
    const first = snap.weighIns[0].localDate;
    const start = range === 'all' ? first : addDays(snap.today, -(Number(range) - 1));
    const from = start < first ? first : start;
    const avg = new Map(rollingAverage(snap.weighIns, 7, from, snap.today).map((p) => [p.date, p.avg]));
    const w = new Map(snap.weighIns.map((x) => [x.localDate, x.weightKg]));
    return dateRange(from, snap.today).map((d) => ({ date: d, weight: w.has(d) ? kgToDisplay(w.get(d)!, u) : undefined, avg: avg.has(d) ? kgToDisplay(avg.get(d)!, u) : undefined }));
  }, [snap, range, u]);

  const waist = measurementChange(snap.measurements, 'waist');
  const recent30 = snap.weighIns.filter((w) => w.localDate > addDays(snap.today, -30));

  return (
    <div>
      <PageHeader title="Progress" sub="Your trend, not any single weigh-in." action={<Button variant="primary" icon={<Scale size={16} />} onClick={() => qa.open('weight')}>Log weight</Button>} />
      {!snap.weighIns.length ? (
        <Card>
          <EmptyState icon={<Scale size={24} />} title="No weigh-ins yet" action={<Button variant="primary" onClick={() => qa.open('weight')}>Add first weigh-in</Button>}>
            Add your first measurement to start tracking your trend.
          </EmptyState>
        </Card>
      ) : (
        <div className="grid gap-4">
          <Card raised aria-labelledby="wt-h">
            <CardHeader id="wt-h" title="Weight trend" sub="The lime line is your 7-day rolling average. Dots are individual weigh-ins." action={<Segmented size="sm" label="Range" className="w-64" value={range} onChange={setRange} options={RANGE_OPTIONS} />} />
            {chartData.filter((d) => isNum(d.weight)).length >= 2 ? (
              <WeightChart data={chartData} goal={isNum(s.goalWeightKg) ? kgToDisplay(s.goalWeightKg, u) : undefined} unit={weightUnit(u)} height={260} />
            ) : (
              <EmptyState compact title="Not enough weigh-ins in this range">
                Pick a longer range or keep logging — two or more points draw the trend.
              </EmptyState>
            )}
          </Card>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card><Stat label="Starting" value={fmtWeight(ov.start, u, false)} unit={weightUnit(u)} /></Card>
            <Card><Stat label="Current (7-day avg)" value={fmtWeight(ov.trend?.avg, u, false)} unit={weightUnit(u)} sub={ov.latest ? `Last weigh-in ${fmtWeight(ov.latest.weightKg, u)}` : undefined} /></Card>
            <Card><Stat label="Total change" value={fmtWeightDelta(ov.totalChange, u, false)} unit={weightUnit(u)} tone={isNum(ov.totalChange) && ov.totalChange < 0 && s.phase === 'cutting' ? 'lime' : undefined} /></Card>
            <Card><Stat label="To goal" value={isNum(ov.remainingToGoal) ? fmtWeight(Math.abs(ov.remainingToGoal), u, false) : '—'} unit={isNum(ov.remainingToGoal) ? weightUnit(u) : undefined} sub={isNum(s.goalWeightKg) ? `Goal ${fmtWeight(s.goalWeightKg, u)}` : 'Set a goal in Settings'} /></Card>
          </div>

          {isNum(ov.progressPct) && (
            <Card aria-labelledby="goal-h">
              <CardHeader id="goal-h" title="Goal progress" icon={<Flag size={16} />} />
              <ProgressBar value={ov.progressPct} label="Progress towards goal weight" height="h-3" />
              <div className="mt-2 flex justify-between text-xs text-muted num">
                <span>{fmtWeight(ov.start, u)}</span>
                <span className="font-semibold text-ink">{Math.round(ov.progressPct * 100)}%</span>
                <span>{fmtWeight(s.goalWeightKg, u)}</span>
              </div>
              <p className="mt-3 text-sm text-muted">
                {rate ? `Trend over the last 4 weeks: ${fmtWeightDelta(rate.kgPerWeek, u)} per week${isNum(rate.pctPerWeek) ? ` (${Math.abs(rate.pctPerWeek).toFixed(2)}% of body weight)` : ''}.` : 'Weigh in a few times a week for 10+ days to see your rate.'}
                {isNum(eta) && ` At this pace you'd reach your goal in roughly ${Math.ceil(eta)} weeks — an estimate that will change.`}
              </p>
            </Card>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card aria-labelledby="recomp-h">
              <CardHeader id="recomp-h" title="Body recomposition" sub={`Last ${recomp.windowDays} days — a trend interpretation, not a body-composition measurement`} />
              <Badge tone={recomp.status === 'fat_loss' || recomp.status === 'recomposition' ? 'lime' : recomp.status === 'strength_concern' || recomp.status === 'gaining' ? 'amber' : 'neutral'}>{recomp.title}</Badge>
              <p className="mt-2 text-[15px]">{recomp.detail}</p>
              <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                <Signal label="Weight / week" value={isNum(recomp.signals.weightRateKgPerWeek) ? fmtWeightDelta(recomp.signals.weightRateKgPerWeek, u) : '—'} />
                <Signal label="Waist" value={isNum(recomp.signals.waistChangeCm) ? fmtLengthDelta(recomp.signals.waistChangeCm, u) : '—'} />
                <Signal label="Lifts" value={recomp.signals.lifts.improving + recomp.signals.lifts.maintaining + recomp.signals.lifts.declining ? `${recomp.signals.lifts.improving}↑ ${recomp.signals.lifts.maintaining}→ ${recomp.signals.lifts.declining}↓` : '—'} />
              </dl>
              {isNum(recomp.signals.bodyFatChange) && <p className="mt-2 text-xs text-faint">Body-fat reading change: {recomp.signals.bodyFatChange > 0 ? '+' : ''}{recomp.signals.bodyFatChange.toFixed(1)} points (home devices vary a lot day to day).</p>}
            </Card>
            <div className="grid gap-4">
              <Link to="/measurements" className="card flex items-center gap-4 p-4 hover:border-line">
                <span className="flex size-11 items-center justify-center rounded-xl bg-raised text-cyan"><Ruler size={20} /></span>
                <span className="flex-1">
                  <span className="block font-semibold">Measurements</span>
                  <span className="block text-sm text-muted">{waist.latest ? `Waist ${fmtLengthDelta(waist.change ?? 0, u)} since first measurement` : 'Track waist, chest, arms and more'}</span>
                </span>
                <ArrowRight size={16} className="text-faint" />
              </Link>
              <Link to="/measurements?tab=photos" className="card flex items-center gap-4 p-4 hover:border-line">
                <span className="flex size-11 items-center justify-center rounded-xl bg-raised text-lime"><Camera size={20} /></span>
                <span className="flex-1">
                  <span className="block font-semibold">Progress photos</span>
                  <span className="block text-sm text-muted">Private, stored only on this device</span>
                </span>
                <ArrowRight size={16} className="text-faint" />
              </Link>
              <Link to="/achievements" className="card p-4 hover:border-line">
                <span className="flex items-center justify-between font-semibold">
                  <span className="flex items-center gap-2"><Trophy size={17} className="text-lime" /> Recent milestones</span>
                  <ArrowRight size={16} className="text-faint" />
                </span>
                {recent.length ? (
                  <ul className="mt-2 space-y-1 text-sm text-muted">
                    {recent.map((a) => (
                      <li key={a.def.id} className="flex justify-between gap-2">
                        <span>{a.def.title}</span>
                        <span className="text-faint">{formatDate(a.unlockedOn!, 'day')}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-sm text-muted">Your first milestone is a check-in away.</p>
                )}
              </Link>
            </div>
          </div>

          <Card aria-labelledby="wlog-h">
            <CardHeader id="wlog-h" title="Recent weigh-ins" sub={`${recent30.length} in the last 30 days`} />
            <ul className="divide-y divide-line-soft">
              {[...snap.weighIns].reverse().slice(0, 14).map((w) => (
                <li key={w.id} className="flex items-center gap-3 py-1.5">
                  <span className="w-28 text-sm text-muted">{formatDate(w.localDate, 'weekday')} {formatDate(w.localDate, 'day').split(' ')[1]}</span>
                  <span className="flex-1 font-semibold num">{fmtWeight(w.weightKg, u)}</span>
                  <Button size="sm" variant="ghost" onClick={() => qa.open('weight', { date: w.localDate })}>Edit</Button>
                  <IconButton label={`Delete weigh-in ${w.localDate}`} className="size-9" onClick={async () => { const r = await deleteWeighIn(w.id); toast.show('Weigh-in deleted', { action: { label: 'Undo', onClick: r } }); }}>
                    <Trash2 size={15} />
                  </IconButton>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}

function Signal({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-bg/50 p-2">
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="text-sm font-semibold num">{value}</dd>
    </div>
  );
}
