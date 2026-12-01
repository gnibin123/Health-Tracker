import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Gauge, Info, Moon, PencilLine, Sparkles, TriangleAlert } from 'lucide-react';
import { Card, CardHeader, PageHeader, Stat } from '@/components/cards/Card';
import { CHART, DailyBars, TrendLines } from '@/components/charts/Charts';
import { ProgressRing } from '@/components/charts/Progress';
import { Segmented } from '@/components/forms/fields';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useData } from '@/hooks/useData';
import { READINESS_METHOD, readiness, recoveryObservations } from '@/calculations/recovery';
import { lastNDays } from '@/utils/dates';
import { fmtHours, fmtInt, isNum } from '@/utils/format';
import { mean } from '@/utils/stats';

export function RecoveryPage() {
  const { snap } = useData();
  const s = snap.settings;
  const [range, setRange] = useState<'14' | '30' | '90'>('30');
  const [showMethod, setShowMethod] = useState(false);
  const obs = useMemo(() => recoveryObservations(snap.logs, snap.today), [snap]);
  const today = snap.logs.get(snap.today);
  const ready = s.calc.showReadiness ? readiness(today, s.activityTargets.sleepHours ?? 8) : undefined;
  const dates = lastNDays(snap.today, Number(range));
  const rows = dates.map((d) => ({ date: d, ...snap.logs.get(d) }));
  const has = (k: 'sleepHours' | 'energy' | 'soreness' | 'stress' | 'restingHr' | 'hrv' | 'sleepQuality') => rows.some((r) => isNum(r[k]));
  const avg7 = (k: 'sleepHours' | 'energy' | 'soreness' | 'stress') => mean(lastNDays(snap.today, 7).map((d) => snap.logs.get(d)?.[k]));

  return (
    <div>
      <PageHeader title="Recovery" sub="Sleep, energy, soreness and stress — observations, not diagnoses." action={<Link to={`/log/${snap.today}`} className="flex min-h-11 items-center gap-2 rounded-xl bg-raised px-3 text-sm font-medium hover:bg-raised-2"><PencilLine size={16} /> Log today</Link>} />
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card><Stat label="Sleep, 7-day avg" value={isNum(avg7('sleepHours')) ? fmtHours(avg7('sleepHours')) : '—'} sub={isNum(s.activityTargets.sleepHours) ? `Target ${s.activityTargets.sleepHours} h` : undefined} /></Card>
          <Card><Stat label="Energy, 7-day avg" value={isNum(avg7('energy')) ? avg7('energy')!.toFixed(1) : '—'} unit="/5" /></Card>
          <Card><Stat label="Soreness, 7-day avg" value={isNum(avg7('soreness')) ? avg7('soreness')!.toFixed(1) : '—'} unit="/5" /></Card>
          <Card><Stat label="Stress, 7-day avg" value={isNum(avg7('stress')) ? avg7('stress')!.toFixed(1) : '—'} unit="/5" /></Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card aria-labelledby="obs-h">
            <CardHeader id="obs-h" title="Observations" />
            {obs.length ? (
              <ul className="space-y-2.5">
                {obs.map((o) => (
                  <li key={o.id} className="flex gap-2.5 text-[15px]">
                    <span className={`mt-1 ${o.tone === 'positive' ? 'text-lime' : o.tone === 'caution' ? 'text-amber' : 'text-cyan'}`}>{o.tone === 'caution' ? <TriangleAlert size={15} /> : <Sparkles size={15} />}</span>
                    {o.text}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Log sleep, energy and soreness on at least 3–4 days this week and last to see observations.</p>
            )}
          </Card>
          {s.calc.showReadiness && (
            <Card aria-labelledby="ready-h">
              <CardHeader id="ready-h" title="Readiness summary (optional)" icon={<Gauge size={16} />} action={<button type="button" aria-expanded={showMethod} aria-label="How readiness is calculated" onClick={() => setShowMethod((v) => !v)} className="flex size-9 items-center justify-center rounded-lg text-faint hover:text-ink"><Info size={16} /></button>} />
              {showMethod && <p className="mb-3 rounded-xl bg-bg/60 p-3 text-xs leading-relaxed text-muted">{READINESS_METHOD} Turn it off in Settings if you don't find it useful.</p>}
              {ready ? (
                <div className="flex items-center gap-5">
                  <ProgressRing value={ready.score / 100} label="Readiness" size={88} stroke={8} color={ready.score >= 70 ? 'var(--color-lime)' : ready.score >= 45 ? 'var(--color-cyan)' : 'var(--color-amber)'}>
                    <span className="display text-2xl">{ready.score}</span>
                  </ProgressRing>
                  <ul className="flex-1 space-y-1 text-sm">
                    {ready.inputs.map((i) => (
                      <li key={i.label} className="flex justify-between">
                        <span className="text-muted">{i.label}</span>
                        <span className="num">{i.raw}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-sm text-muted">Needs at least three of today's inputs: sleep, sleep quality, energy, soreness or stress.</p>
              )}
            </Card>
          )}
        </div>

        <Segmented size="sm" label="Range" className="w-48" value={range} onChange={setRange} options={[{ value: '14', label: '14D' }, { value: '30', label: '30D' }, { value: '90', label: '90D' }]} />
        {!has('sleepHours') && !has('energy') && !has('soreness') ? (
          <Card>
            <EmptyState icon={<Moon size={24} />} title="No recovery data in this period">
              Add sleep and energy in your daily check-in — it takes seconds.
            </EmptyState>
          </Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title="Sleep duration" />
              <DailyBars data={rows.map((r) => ({ date: r.date, value: r.sleepHours }))} target={s.activityTargets.sleepHours} unit="h" label="Sleep" color={CHART.cyan} decimals={1} goodWhen="over" />
            </Card>
            <Card>
              <CardHeader title="Energy and sleep quality" sub="1–5, higher is better" />
              <TrendLines data={rows.map((r) => ({ date: r.date, energy: r.energy, quality: r.sleepQuality }))} series={[{ key: 'energy', name: 'Energy', color: CHART.series.protein }, { key: 'quality', name: 'Sleep quality', color: CHART.series.carbs, dashed: true }]} yDomain={[1, 5]} summary={`Average energy ${mean(rows.map((r) => r.energy))?.toFixed(1) ?? 'not logged'}.`} />
            </Card>
            <Card>
              <CardHeader title="Soreness and stress" sub="1–5, lower is better" />
              <TrendLines data={rows.map((r) => ({ date: r.date, soreness: r.soreness, stress: r.stress }))} series={[{ key: 'soreness', name: 'Soreness', color: CHART.series.fat }, { key: 'stress', name: 'Stress', color: CHART.series.carbs, dashed: true }]} yDomain={[1, 5]} summary={`Average soreness ${mean(rows.map((r) => r.soreness))?.toFixed(1) ?? 'not logged'}.`} />
            </Card>
            {(has('restingHr') || has('hrv')) && (
              <Card>
                <CardHeader title="Resting heart rate and HRV" />
                <TrendLines data={rows.map((r) => ({ date: r.date, rhr: r.restingHr, hrv: r.hrv }))} series={[...(has('restingHr') ? [{ key: 'rhr', name: 'Resting HR', color: CHART.series.fat, unit: 'bpm' }] : []), ...(has('hrv') ? [{ key: 'hrv', name: 'HRV', color: CHART.series.carbs, unit: 'ms', dashed: true }] : [])]} summary={`Average resting heart rate ${fmtInt(mean(rows.map((r) => r.restingHr)))} bpm.`} />
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
