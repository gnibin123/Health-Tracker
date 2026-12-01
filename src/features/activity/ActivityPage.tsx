import { useMemo, useState } from 'react';
import { Footprints, Pencil, Plus, Route, Timer, Trash2, Zap } from 'lucide-react';
import { Card, CardHeader, PageHeader, Stat } from '@/components/cards/Card';
import { CHART, DailyBars, Heatmap } from '@/components/charts/Charts';
import { ProgressBar } from '@/components/charts/Progress';
import { Button, IconButton } from '@/components/forms/Button';
import { NumberField, Segmented } from '@/components/forms/fields';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useToast } from '@/components/feedback/Toast';
import { useQuickActions } from '@/components/layout/QuickActions';
import { deleteActivity, saveSettings } from '@/database/repo';
import { useData } from '@/hooks/useData';
import { addDays, dateRange, formatDate, lastNDays, startOfWeek, weekdayNames } from '@/utils/dates';
import { fmtDistance, fmtInt, fmtMinutes, isNum } from '@/utils/format';
import { mean, sum } from '@/utils/stats';
import { ACTIVITY_LABELS } from '../checkin/QuickSheets';

export function ActivityPage() {
  const { snap } = useData();
  const s = snap.settings;
  const qa = useQuickActions();
  const toast = useToast();
  const [range, setRange] = useState<'14' | '30' | '90'>('30');
  const [editGoals, setEditGoals] = useState(false);
  const target = s.activityTargets.steps;
  const steps = (d: string) => snap.logs.get(d)?.steps;
  const todaySteps = steps(snap.today);
  const last7 = lastNDays(snap.today, 7);
  const week = dateRange(startOfWeek(snap.today, s.weekStart), snap.today);
  const weekActs = snap.activities.filter((a) => a.localDate >= week[0]);
  const last30 = lastNDays(snap.today, 30);
  const dist30 = (sum(last30.map((d) => snap.logs.get(d)?.walkingKm)) ?? 0) + (sum(snap.activities.filter((a) => a.localDate >= last30[0]).map((a) => a.distanceKm)) ?? 0);

  const weekly = useMemo(() => {
    const out: { date: string; value?: number }[] = [];
    for (let i = 11; i >= 0; i--) {
      const ws = startOfWeek(addDays(snap.today, -7 * i), s.weekStart);
      const vals = dateRange(ws, addDays(ws, 6)).map((d) => snap.logs.get(d)?.steps);
      out.push({ date: ws, value: sum(vals) });
    }
    return out;
  }, [snap, s.weekStart]);
  const cardioWeekly = useMemo(() => {
    const out: { date: string; value?: number }[] = [];
    for (let i = 11; i >= 0; i--) {
      const ws = startOfWeek(addDays(snap.today, -7 * i), s.weekStart);
      const we = addDays(ws, 6);
      out.push({ date: ws, value: snap.activities.filter((a) => a.localDate >= ws && a.localDate <= we).reduce((x, a) => x + (a.durationMin ?? 0), 0) });
    }
    return out;
  }, [snap, s.weekStart]);

  const heat = useMemo(() => {
    const end = addDays(startOfWeek(snap.today, s.weekStart), 6);
    const start = addDays(startOfWeek(snap.today, s.weekStart), -7 * 17);
    const weeks: string[][] = [];
    for (let d = start; d <= end; d = addDays(d, 7)) weeks.push(dateRange(d, addDays(d, 6)));
    const levels = new Map<string, number>();
    const titles = new Map<string, string>();
    for (const d of dateRange(start, snap.today)) {
      const st = steps(d);
      const trained = snap.sessions.some((x) => x.localDate === d && x.status === 'completed');
      const cardio = snap.activities.filter((a) => a.localDate === d);
      if (!isNum(st) && !trained && !cardio.length) continue;
      let lv = 0;
      if (isNum(st) && isNum(target)) lv += st >= target ? 2 : st >= target * 0.6 ? 1 : 0;
      else if (isNum(st)) lv += st > 0 ? 1 : 0;
      if (trained) lv += 1;
      if (cardio.length) lv += 1;
      levels.set(d, Math.min(4, lv));
      titles.set(d, `${formatDate(d)}: ${isNum(st) ? `${fmtInt(st)} steps` : 'no steps logged'}${trained ? ', workout' : ''}${cardio.length ? `, ${cardio.length} cardio` : ''}`);
    }
    return { weeks, levels, titles };
  }, [snap, s.weekStart, target]);

  return (
    <div>
      <PageHeader title="Activity" sub="Steps, cardio and everything that keeps you moving." action={<Button variant="primary" icon={<Plus size={16} />} onClick={() => qa.open('activity')}>Log activity</Button>} />
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card>
            <Stat label="Steps today" value={fmtInt(todaySteps)} sub={isNum(target) ? `Goal ${fmtInt(target)}` : undefined} />
            {isNum(target) && <ProgressBar className="mt-2" value={isNum(todaySteps) ? todaySteps / target : 0} label="Step goal progress" />}
          </Card>
          <Card><Stat label="7-day average" value={fmtInt(mean(last7.map(steps)))} unit="steps" /></Card>
          <Card><Stat label="Cardio this week" value={fmtMinutes(weekActs.reduce((a, x) => a + (x.durationMin ?? 0), 0))} sub={`${weekActs.length} session${weekActs.length === 1 ? '' : 's'}${s.activityTargets.weeklyCardioSessions ? ` of ${s.activityTargets.weeklyCardioSessions}` : ''}`} /></Card>
          <Card><Stat label="Distance, 30 days" value={dist30 ? fmtDistance(dist30, s.units) : '—'} /></Card>
        </div>

        <Card aria-labelledby="goals-h">
          <CardHeader id="goals-h" title="Activity goals" action={<Button size="sm" variant="ghost" onClick={() => setEditGoals((v) => !v)}>{editGoals ? 'Done' : 'Edit'}</Button>} />
          {editGoals ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <NumberField label="Daily steps" decimals={0} max={60000} value={s.activityTargets.steps} onChange={(v) => saveSettings({ activityTargets: { ...s.activityTargets, steps: v } })} />
              <NumberField label="Cardio sessions / week" decimals={0} max={21} value={s.activityTargets.weeklyCardioSessions} onChange={(v) => saveSettings({ activityTargets: { ...s.activityTargets, weeklyCardioSessions: v } })} />
              <NumberField label="Cardio minutes / week" decimals={0} max={2000} value={s.activityTargets.weeklyCardioMinutes} onChange={(v) => saveSettings({ activityTargets: { ...s.activityTargets, weeklyCardioMinutes: v } })} />
              <NumberField label="Strength sessions / week" decimals={0} max={14} value={s.activityTargets.weeklyWorkouts} onChange={(v) => saveSettings({ activityTargets: { ...s.activityTargets, weeklyWorkouts: v } })} />
            </div>
          ) : (
            <p className="text-sm text-muted">
              {fmtInt(s.activityTargets.steps)} steps a day, {s.activityTargets.weeklyCardioSessions ?? '—'} cardio sessions{isNum(s.activityTargets.weeklyCardioMinutes) ? ` / ${s.activityTargets.weeklyCardioMinutes} min` : ''} and {s.activityTargets.weeklyWorkouts ?? '—'} strength sessions a week.
            </p>
          )}
        </Card>

        <Card>
          <CardHeader title="Daily steps" action={<Segmented size="sm" label="Range" className="w-44" value={range} onChange={setRange} options={[{ value: '14', label: '14D' }, { value: '30', label: '30D' }, { value: '90', label: '90D' }]} />} />
          <DailyBars data={lastNDays(snap.today, Number(range)).map((d) => ({ date: d, value: steps(d) }))} target={target} unit="steps" label="Steps" goodWhen="over" />
        </Card>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title="Weekly steps" sub="Total per week, last 12 weeks" />
            <DailyBars data={weekly} unit="steps" label="Weekly steps" color={CHART.cyan} goodWhen="none" target={isNum(target) ? target * 7 : undefined} />
          </Card>
          <Card>
            <CardHeader title="Cardio minutes per week" />
            <DailyBars data={cardioWeekly} unit="min" label="Cardio" color={CHART.cyan} goodWhen="over" target={s.activityTargets.weeklyCardioMinutes} />
          </Card>
        </div>
        <Card>
          <CardHeader title="Activity heatmap" sub="Brighter days combine steps, workouts and cardio" />
          <Heatmap weeks={heat.weeks} levels={heat.levels} titles={heat.titles} weekdayLabels={weekdayNames(s.weekStart)} label="Activity over the last 18 weeks" />
        </Card>
        <Card aria-labelledby="sessions-h">
          <CardHeader id="sessions-h" title="Cardio and activity sessions" />
          {!snap.activities.length ? (
            <EmptyState compact icon={<Zap size={22} />} title="No activities logged yet">
              Walks, runs, badminton, swims — log them to track cardio minutes and distance.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line-soft">
              {[...snap.activities].sort((a, b) => b.localDate.localeCompare(a.localDate)).slice(0, 30).map((a) => (
                <li key={a.id} className="flex items-center gap-3 py-2">
                  <span className="w-16 shrink-0 text-xs text-muted">{formatDate(a.localDate, 'day')}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{a.type === 'other' ? a.customType ?? 'Other' : ACTIVITY_LABELS[a.type]}</span>
                    <span className="flex flex-wrap gap-x-3 text-xs text-faint">
                      {isNum(a.durationMin) && <span className="flex items-center gap-1"><Timer size={11} />{a.durationMin} min</span>}
                      {isNum(a.distanceKm) && <span className="flex items-center gap-1"><Route size={11} />{fmtDistance(a.distanceKm, s.units)}</span>}
                      {a.intensity && <span className="capitalize">{a.intensity}</span>}
                      {isNum(a.calories) && <span>{a.calories} kcal</span>}
                    </span>
                  </span>
                  <IconButton label="Edit activity" className="size-9" onClick={() => qa.open('activity', { date: a.localDate, id: a.id })}>
                    <Pencil size={15} />
                  </IconButton>
                  <IconButton label="Delete activity" className="size-9" onClick={async () => { const r = await deleteActivity(a.id); toast.show('Activity deleted', { action: { label: 'Undo', onClick: r } }); }}>
                    <Trash2 size={15} />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {!snap.logs.size && (
          <Card>
            <EmptyState icon={<Footprints size={24} />} title="No steps logged yet">Add steps in your daily check-in.</EmptyState>
          </Card>
        )}
      </div>
    </div>
  );
}
