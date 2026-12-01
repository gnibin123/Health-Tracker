import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Dumbbell, Minus, TrendingDown, TrendingUp, Trophy } from 'lucide-react';
import { BackLink, Badge, Card, CardHeader, PageHeader, Stat } from '@/components/cards/Card';
import { CHART, TrendLines } from '@/components/charts/Charts';
import { Segmented } from '@/components/forms/fields';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useData } from '@/hooks/useData';
import { detectPRs, exerciseHistory, isRealPR, summarizeExercise, trendSentence, type StrengthTrend, E1RM_MAX_REPS } from '@/calculations/strength';
import { formatDate } from '@/utils/dates';
import { fmtInt, isNum } from '@/utils/format';
import { kgToDisplay, round, weightUnit } from '@/utils/units';
import { EQUIPMENT_LABELS, MUSCLE_LABELS } from '../exercises/labels';

export function TrendBadge({ t }: { t: StrengthTrend }) {
  if (t.status === 'improving') return <Badge tone="lime"><TrendingUp size={12} /> Improving</Badge>;
  if (t.status === 'maintaining') return <Badge tone="cyan"><Minus size={12} /> Maintaining</Badge>;
  if (t.status === 'declining') return <Badge tone="amber"><TrendingDown size={12} /> Declining</Badge>;
  return <Badge>Not enough data</Badge>;
}

export function StrengthPage() {
  const { snap } = useData();
  const u = snap.settings.units;
  const [filter, setFilter] = useState<'all' | 'improving' | 'maintaining' | 'declining'>('all');
  const rows = useMemo(() => {
    const ids = [...new Set(snap.sessions.filter((s) => s.status === 'completed').flatMap((s) => s.exercises.map((e) => e.exerciseId)))];
    return ids
      .map((id) => {
        const ex = snap.exercises.get(id);
        const h = exerciseHistory(snap.sessions, id, ex);
        return { id, ex, h, sum: summarizeExercise(h) };
      })
      .filter((r) => r.h.length)
      .sort((a, b) => (b.sum.lastDate ?? '').localeCompare(a.sum.lastDate ?? '') || b.sum.sessions - a.sum.sessions);
  }, [snap]);
  const counts = { improving: 0, maintaining: 0, declining: 0 };
  rows.forEach((r) => r.sum.trend.status !== 'insufficient' && counts[r.sum.trend.status]++);
  const shown = rows.filter((r) => filter === 'all' || r.sum.trend.status === filter);

  return (
    <div>
      <PageHeader back={<BackLink to="/train" label="Train" />} title="Strength" sub="Progress per exercise, compared only with the same exercise and equipment." />
      {!rows.length ? (
        <Card>
          <EmptyState icon={<Dumbbell size={24} />} title="No workout history yet">
            Complete your first session to begin tracking progressive overload.
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-3 gap-3">
            <Card><Stat label="Improving" value={counts.improving} tone="lime" /></Card>
            <Card><Stat label="Maintaining" value={counts.maintaining} tone="cyan" /></Card>
            <Card><Stat label="Declining" value={counts.declining} tone={counts.declining ? 'amber' : undefined} /></Card>
          </div>
          <Segmented label="Filter by trend" className="mb-4 max-w-md" size="sm" value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'improving', label: 'Improving' }, { value: 'maintaining', label: 'Stable' }, { value: 'declining', label: 'Declining' }]} />
          <ul className="grid gap-2 md:grid-cols-2">
            {shown.map(({ id, ex, sum }) => (
              <li key={id}>
                <Link to={`/train/strength/${id}`} className="card block p-4 hover:border-line">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{ex?.name ?? 'Unknown'}</div>
                      <div className="text-xs text-faint">{ex ? `${EQUIPMENT_LABELS[ex.equipment]}, ${MUSCLE_LABELS[ex.muscleGroup].toLowerCase()}` : ''}</div>
                    </div>
                    <TrendBadge t={sum.trend} />
                  </div>
                  <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <dt className="text-[11px] text-faint">Latest</dt>
                      <dd className="font-semibold num">{isNum(sum.latestWeight) ? `${round(kgToDisplay(sum.latestWeight, u), 1)} ${weightUnit(u)}` : `${sum.bestReps ?? '—'} reps`}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-faint">Best</dt>
                      <dd className="font-semibold num">{isNum(sum.bestWeight) ? `${round(kgToDisplay(sum.bestWeight, u), 1)} ${weightUnit(u)}` : '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-faint">Est. 1RM</dt>
                      <dd className="font-semibold num">{isNum(sum.bestE1rm) ? `${round(kgToDisplay(sum.bestE1rm, u), 1)}` : '—'}</dd>
                    </div>
                  </dl>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function ExerciseDetailPage() {
  const { id = '' } = useParams();
  const { snap } = useData();
  const u = snap.settings.units;
  const wu = weightUnit(u);
  const ex = snap.exercises.get(id);
  const h = useMemo(() => exerciseHistory(snap.sessions, id, ex), [snap.sessions, id, ex]);
  const sum = summarizeExercise(h);
  const prs = detectPRs(h);
  const d = (kg?: number) => (isNum(kg) ? round(kgToDisplay(kg, u), 1) : undefined);

  return (
    <div>
      <PageHeader back={<BackLink to="/train/strength" label="Strength" />} title={ex?.name ?? 'Exercise'} sub={ex ? `${EQUIPMENT_LABELS[ex.equipment]}${ex.variation ? `, ${ex.variation}` : ''}${ex.unilateral ? ' — load per side, volume counts both sides' : ''}${ex.bodyweight ? ' — volume counts added load only' : ''}` : undefined} />
      {!h.length ? (
        <Card>
          <EmptyState icon={<Dumbbell size={24} />} title="No sessions with this exercise yet">
            Log it in a workout to start tracking.
          </EmptyState>
        </Card>
      ) : (
        <div className="grid gap-4">
          <Card raised>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TrendBadge t={sum.trend} />
              <span className="text-xs text-faint">{sum.sessions} sessions</span>
            </div>
            <p className="mt-2 text-[15px]">{trendSentence(ex?.name ?? 'This exercise', sum.trend)}</p>
            <p className="mt-1 text-xs text-faint">Status uses up to your last 4 comparable sessions. A change under ±2.5% counts as maintaining. Adding weight every session isn’t expected.</p>
          </Card>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card><Stat label="Latest working weight" value={d(sum.latestWeight) ?? '—'} unit={isNum(sum.latestWeight) ? wu : undefined} sub={isNum(sum.previousWeight) ? `Previous ${d(sum.previousWeight)} ${wu}` : undefined} /></Card>
            <Card><Stat label="Best weight" value={d(sum.bestWeight) ?? '—'} unit={isNum(sum.bestWeight) ? wu : undefined} sub={`Best reps ${sum.bestReps ?? '—'}`} /></Card>
            <Card><Stat label="Estimated 1RM" value={d(sum.bestE1rm) ?? '—'} unit={isNum(sum.bestE1rm) ? wu : undefined} sub={`Epley, sets of 1–${E1RM_MAX_REPS} reps`} /></Card>
            <Card><Stat label="Total volume" value={fmtInt(kgToDisplay(sum.totalVolume, u))} unit={wu} sub={isNum(sum.latestVolume) ? `Last session ${fmtInt(kgToDisplay(sum.latestVolume, u))}` : undefined} /></Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title={h.some((x) => isNum(x.bestE1rm)) ? 'Estimated 1RM and top set' : 'Total reps'} />
              <TrendLines
                data={h.map((x) => ({ date: x.date, e1rm: d(x.bestE1rm), top: d(x.topWeight), reps: x.totalReps }))}
                series={h.some((x) => isNum(x.bestE1rm)) ? [{ key: 'e1rm', name: 'Est. 1RM', color: CHART.lime, unit: wu, decimals: 1 }, { key: 'top', name: 'Top set', color: CHART.cyan, unit: wu, decimals: 1, dashed: true }] : [{ key: 'reps', name: 'Total reps', color: CHART.lime }]}
                summary={`${ex?.name} across ${h.length} sessions.`}
              />
            </Card>
            <Card>
              <CardHeader title="Volume per session" sub="Working sets only — warm-ups excluded" />
              <TrendLines data={h.map((x) => ({ date: x.date, volume: Math.round(kgToDisplay(x.volume, u)) }))} series={[{ key: 'volume', name: 'Volume', color: CHART.lime, unit: wu }]} summary={`Volume per session for ${ex?.name}.`} />
            </Card>
          </div>
          <Card>
            <CardHeader title="Session history" />
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-sm num">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="py-2 font-medium">Date</th>
                    <th className="font-medium">Sets</th>
                    <th className="font-medium">Top set</th>
                    <th className="font-medium">Est. 1RM</th>
                    <th className="font-medium">Volume</th>
                    <th className="font-medium"><span className="sr-only">Records</span></th>
                  </tr>
                </thead>
                <tbody>
                  {[...h].reverse().map((x) => {
                    const f = prs.get(x.sessionId);
                    return (
                      <tr key={x.sessionId} className="border-t border-line-soft">
                        <td className="py-2"><Link className="hover:underline" to={`/train/session/${x.sessionId}`}>{formatDate(x.date)}</Link></td>
                        <td>{x.workingSets}</td>
                        <td>{isNum(x.topWeight) ? `${d(x.topWeight)} × ${x.bestReps}` : `${x.bestReps} reps`}</td>
                        <td>{d(x.bestE1rm) ?? '—'}</td>
                        <td>{fmtInt(kgToDisplay(x.volume, u))}</td>
                        <td>{isRealPR(f) && <Badge tone="lime"><Trophy size={11} /> PR</Badge>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
