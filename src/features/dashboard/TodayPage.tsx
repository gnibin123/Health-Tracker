import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Beef, Check, ClipboardCheck, Dumbbell, Footprints, Info, Lightbulb, Moon, Scale, ShieldAlert, Sparkles, TriangleAlert } from 'lucide-react';
import { Badge, Card, CardHeader } from '@/components/cards/Card';
import { ProgressRing, PulseDot } from '@/components/charts/Progress';
import { useQuickActions } from '@/components/layout/QuickActions';
import { useData } from '@/hooks/useData';
import { balanceOn, checkinDates } from '@/calculations/snapshot';
import { dailyCoach, type Insight } from '@/calculations/insights';
import { remainingAgainstTarget, summarizeBalance } from '@/calculations/energy';
import { plannedDay, isTrainingKind, weekTraining } from '@/calculations/schedule';
import { trendWeightOn, weightOverview, weightRate } from '@/calculations/weight';
import { currentStreak } from '@/calculations/streaks';
import { addDays, formatDate, greeting, lastNDays, weekDates, weekdayNames } from '@/utils/dates';
import { fmtHours, fmtInt, fmtWeight, fmtWeightDelta, isNum } from '@/utils/format';
import { daysBetween } from '@/utils/dates';
import { EnergyGauge } from './EnergyGauge';

const PHASE_LABEL = { cutting: 'Cutting', maintenance: 'Maintenance', recomposition: 'Recomposition', bulking: 'Bulking' } as const;

export function TodayPage() {
  const { snap, tdee } = useData();
  const s = snap.settings;
  const today = snap.today;
  const qa = useQuickActions();

  const bal = useMemo(() => balanceOn(snap, today, tdee), [snap, today, tdee]);
  const coach = useMemo(() => dailyCoach(snap, bal), [snap, bal]);
  const checked = useMemo(() => checkinDates(snap), [snap]);
  const streak = currentStreak(checked, today);
  const week = weekDates(today, s.weekStart);
  const overview = weightOverview(snap.weighIns, today, s.startingWeightKg, s.goalWeightKg);
  const todayW = snap.weighIns.find((w) => w.localDate === today);
  const log = snap.logs.get(today);
  const n = bal.nutrition;
  const loggedToday = checked.has(today);

  const planned = plannedDay(snap.plan, today, s.weekStart, snap.overrides);
  const todaySessions = snap.sessions.filter((x) => x.localDate === today);
  const inProgress = snap.sessions.find((x) => x.status === 'in_progress');
  const trainedToday = todaySessions.some((x) => x.status === 'completed') || snap.activities.some((a) => a.localDate === today);
  const wk = weekTraining({ date: today, today, weekStart: s.weekStart, plan: snap.plan, overrides: snap.overrides, sessions: snap.sessions, activities: snap.activities, exercises: snap.exercises, target: s.activityTargets.weeklyWorkouts });

  // 7-day energy balance & warnings
  const last7 = lastNDays(addDays(today, -1), 7).map((d) => {
    const b = balanceOn(snap, d, tdee);
    return { date: d, intake: b.nutrition.calories, expenditure: b.expenditure, balance: b.balance?.balance };
  });
  const sum7 = summarizeBalance(last7);
  const rate = weightRate(snap.weighIns, today, 21);
  const warnings: Insight[] = [];
  if (sum7.daysWithData >= 4 && isNum(sum7.avgBalance) && sum7.avgBalance < -s.calc.deficitWarning)
    warnings.push({ id: 'deficit', tone: 'caution', priority: 1, text: `Your estimated deficit has averaged ${fmtInt(-sum7.avgBalance)} kcal/day this week. That's aggressive — a smaller deficit is easier to sustain and protects your training.` });
  if (rate && isNum(rate.pctPerWeek) && rate.pctPerWeek < -s.calc.lossRateWarningPct)
    warnings.push({ id: 'rate', tone: 'caution', priority: 1, text: `You're losing about ${Math.abs(rate.pctPerWeek).toFixed(1)}% of body weight per week — faster than your ${s.calc.lossRateWarningPct}% limit. Consider eating a little more.` });

  const lastBackup = s.display.lastBackupAt?.slice(0, 10);
  const backupDue = snap.logs.size + snap.weighIns.length > 5 && (!lastBackup || daysBetween(lastBackup, today) >= s.display.backupReminderDays);

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 pt-1">
        <div>
          <p className="text-sm text-muted">{formatDate(today, 'long')}</p>
          <h1 className="text-[1.9rem] font-extrabold sm:text-4xl">
            {greeting()}
            {s.name ? `, ${s.name}` : ''}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="lime">{PHASE_LABEL[s.phase]}</Badge>
          {isNum(overview.trend?.avg) && (
            <span className="text-sm text-muted">
              <span className="font-semibold text-ink num">{fmtWeight(overview.trend!.avg, s.units)}</span> avg
            </span>
          )}
        </div>
        <WeekDots dates={week} checked={checked} today={today} weekStart={s.weekStart} streak={streak} />
      </header>

      {warnings.map((w) => (
        <div key={w.id} role="alert" className="flex gap-3 rounded-2xl border border-amber/30 bg-amber/10 p-4 text-sm">
          <TriangleAlert size={18} className="mt-0.5 shrink-0 text-amber" />
          <p>{w.text}</p>
        </div>
      ))}

      {/* Check-in CTA */}
      <button
        type="button"
        onClick={() => qa.open('checkin', { date: today })}
        className={`group flex min-h-16 items-center gap-4 rounded-[var(--radius-card)] border p-4 text-left transition-colors ${loggedToday ? 'border-line-soft bg-surface hover:border-line' : 'border-lime/40 bg-lime/[0.07] hover:border-lime/70'}`}
      >
        <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${loggedToday ? 'bg-raised text-lime' : 'bg-lime text-lime-ink'}`}>{loggedToday ? <Check size={22} /> : <ClipboardCheck size={22} />}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{loggedToday ? 'Update today’s check-in' : 'Daily check-in'}</span>
          <span className="block text-sm text-muted">{loggedToday ? checkinSummary(todayW?.weightKg, n.calories, log?.steps, s.units) : 'Weight, food, steps and sleep — under a minute'}</span>
        </span>
        <ArrowRight size={18} className="text-faint transition-transform group-hover:translate-x-0.5" />
      </button>

      <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <EnergyCard />
        <div className="flex flex-col gap-4">
          <TodayProgress
            calories={n.calories}
            calorieTarget={s.calorieTarget}
            protein={n.protein}
            proteinTarget={s.macroTargets.protein}
            steps={log?.steps}
            stepTarget={s.activityTargets.steps}
            training={inProgress ? 'in_progress' : trainedToday ? 'done' : planned && isTrainingKind(planned.kind) ? 'planned' : planned?.kind === 'optional' ? 'optional' : 'rest'}
            sleep={log?.sleepHours}
          />
          <CoachCard insights={coach} />
          <Card>
            <CardHeader title="This week’s training" icon={<Dumbbell size={16} />} to="/train" />
            <div className="flex items-center gap-4">
              <ProgressRing value={wk.target || wk.plannedCount ? wk.completed / (wk.target ?? wk.plannedCount) : undefined} label="Weekly sessions" size={58} stroke={6}>
                <span className="text-sm font-bold num">{wk.completed}</span>
              </ProgressRing>
              <div className="text-sm">
                <p>
                  <span className="font-semibold">{wk.completed}</span> of {wk.target ?? wk.plannedCount} sessions
                </p>
                <p className="text-muted">
                  {fmtInt(wk.trainingMinutes)} min trained, {wk.cardioSessions} cardio
                </p>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Primary metrics */}
      <section aria-label="Today’s metrics" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <MetricTile icon={<Scale size={16} />} label="Weight today" value={todayW ? fmtWeight(todayW.weightKg, s.units, false) : undefined} unit={s.units === 'imperial' ? 'lb' : 'kg'} onAdd={() => qa.open('weight', { date: today })} sub={isNum(overview.totalChange) ? `${fmtWeightDelta(overview.totalChange, s.units)} since start` : undefined} />
        <MetricTile
          icon={<Scale size={16} />}
          label="7-day average"
          value={overview.trend ? fmtWeight(trendWeightOn(snap.weighIns, today)?.avg ?? overview.trend.avg, s.units, false) : undefined}
          unit={s.units === 'imperial' ? 'lb' : 'kg'}
          sub={isNum(overview.remainingToGoal) ? (overview.remainingToGoal > 0.05 ? `${fmtWeight(overview.remainingToGoal, s.units)} to goal` : 'At goal') : 'Needs weigh-ins'}
          to="/progress"
        />
        <MetricTile icon={<Beef size={16} />} label="Protein" value={isNum(n.protein) ? fmtInt(n.protein) : undefined} unit="g" sub={isNum(s.macroTargets.protein) ? `of ${s.macroTargets.protein} g` : undefined} onAdd={() => qa.open('food', { date: today })} to="/nutrition" />
        <MetricTile icon={<Footprints size={16} />} label="Steps" value={isNum(log?.steps) ? fmtInt(log!.steps) : undefined} sub={isNum(s.activityTargets.steps) ? `of ${fmtInt(s.activityTargets.steps)}` : undefined} onAdd={() => qa.open('checkin', { date: today, step: 2 })} to="/activity" />
        <MetricTile
          icon={<Dumbbell size={16} />}
          label="Workout"
          value={inProgress ? 'Live' : trainedToday ? 'Done' : planned && isTrainingKind(planned.kind) ? 'Planned' : 'Rest'}
          sub={inProgress ? inProgress.name : planned?.name ?? 'No plan'}
          to={inProgress ? `/train/session/${inProgress.id}` : '/train'}
          extra={inProgress ? <PulseDot /> : undefined}
          small
        />
        <MetricTile icon={<Moon size={16} />} label="Sleep" value={isNum(log?.sleepHours) ? fmtHours(log!.sleepHours) : undefined} sub={isNum(log?.energy) ? `Energy ${log!.energy}/5` : isNum(s.activityTargets.sleepHours) ? `Target ${s.activityTargets.sleepHours} h` : undefined} onAdd={() => qa.open('checkin', { date: today, step: 2 })} to="/recovery" small />
      </section>


      {backupDue && (
        <Link to="/data" className="flex items-center gap-3 rounded-2xl border border-line-soft bg-surface p-4 text-sm hover:border-line">
          <ShieldAlert size={18} className="shrink-0 text-cyan" />
          <span className="flex-1">{lastBackup ? `Last backup ${daysBetween(lastBackup, today)} days ago.` : 'You haven’t backed up yet.'} Browser storage can be cleared — export a backup.</span>
          <ArrowRight size={16} className="text-faint" />
        </Link>
      )}
    </div>
  );
}

function checkinSummary(w: number | undefined, kcal: number | undefined, steps: number | undefined, units: 'metric' | 'imperial') {
  const parts = [isNum(w) ? fmtWeight(w, units) : null, isNum(kcal) ? `${fmtInt(kcal)} kcal` : null, isNum(steps) ? `${fmtInt(steps)} steps` : null].filter(Boolean);
  return parts.length ? parts.join(', ') : 'Logged';
}

function WeekDots({ dates, checked, today, weekStart, streak }: { dates: string[]; checked: Set<string>; today: string; weekStart: 0 | 1; streak: number }) {
  const names = weekdayNames(weekStart);
  const count = dates.filter((d) => checked.has(d)).length;
  return (
    <div className="flex w-full items-center justify-between gap-3 rounded-2xl bg-surface px-3 py-2 sm:w-auto" aria-label={`Checked in ${count} of 7 days this week. Current streak ${streak} days.`}>
      <ol className="flex gap-1.5" aria-hidden>
        {dates.map((d, i) => {
          const on = checked.has(d);
          const isToday = d === today;
          return (
            <li key={d} className="flex flex-col items-center gap-1">
              <span className={`h-6 w-2.5 rounded-full ${on ? 'bg-lime' : d > today ? 'bg-raised' : 'bg-raised-2'} ${isToday && !on ? 'ring-1 ring-lime/60' : ''}`} />
              <span className={`text-[10px] ${isToday ? 'font-bold text-ink' : 'text-faint'}`}>{names[i].slice(0, 1)}</span>
            </li>
          );
        })}
      </ol>
      <div className="text-right leading-tight">
        <div className="display text-xl">{streak}</div>
        <div className="text-[11px] text-muted">day streak</div>
      </div>
    </div>
  );
}

function EnergyCard() {
  const { snap, tdee } = useData();
  const isToday = true;
  const s = snap.settings;
  const [showInfo, setShowInfo] = useState(false);
  const qa = useQuickActions();
  const b = balanceOn(snap, snap.today, tdee);
  const intake = b.nutrition.calories;
  const remaining = remainingAgainstTarget(s.calorieTarget, intake);
  const planned = isNum(s.calorieTarget) && isNum(b.expenditure) ? s.calorieTarget - b.expenditure : undefined;
  const state = b.balance?.state;
  const stateLabel = state === 'deficit' ? 'Estimated deficit' : state === 'surplus' ? 'Estimated surplus' : state === 'maintenance' ? 'Around maintenance' : undefined;
  const bigTone = state === 'deficit' ? 'text-cyan' : state === 'surplus' ? 'text-amber' : 'text-ink';
  const fatEq = s.calc.showFatEquivalent && isNum(b.balance?.balance) ? b.balance!.balance / s.calc.energyPerKg : undefined;

  return (
    <Card raised aria-labelledby="energy-h" className="relative overflow-hidden">
      <CardHeader
        id="energy-h"
        title="Energy balance"
        sub={tdee.label}
        action={
          <button type="button" aria-expanded={showInfo} aria-label="How this is calculated" onClick={() => setShowInfo((v) => !v)} className="-mt-1 -mr-1 flex size-9 items-center justify-center rounded-lg text-faint hover:text-ink">
            <Info size={17} />
          </button>
        }
      />
      {showInfo && (
        <div className="mb-3 space-y-2 rounded-xl bg-bg/60 p-3 text-xs leading-relaxed text-muted">
          <p>
            <strong className="text-ink">Energy balance</strong> = calories eaten − estimated expenditure. It is an estimate: expenditure can't be measured exactly at home.
          </p>
          <p>{tdee.explanation}</p>
          <p>
            <strong className="text-ink">Remaining</strong> compares what you've eaten with your intake target. It is not your deficit.
          </p>
          <p>{s.calc.exerciseCalorieMode === 'included' ? 'Exercise calories are already part of the expenditure estimate, so they are shown but not added again.' : 'Logged exercise calories are added to your baseline expenditure (you enabled this in Settings).'}</p>
        </div>
      )}

      <div className="relative mx-auto flex max-w-[300px] flex-col items-center">
        <EnergyGauge intake={intake} expenditure={b.expenditure} target={s.calorieTarget} state={state} />
        <div className="absolute inset-x-10 top-[38%] flex flex-col items-center text-center">
          {b.balance ? (
            <>
              <span className={`display text-[2.6rem] sm:text-5xl ${bigTone}`}>
                {b.balance.balance > 0 ? '+' : b.balance.balance < 0 ? '−' : ''}
                {fmtInt(Math.abs(b.balance.balance))}
              </span>
              <span className="mt-1.5 text-sm font-medium text-muted">{stateLabel}</span>
              <span className="text-xs text-faint">kcal{isToday ? ' so far today' : ''}</span>
            </>
          ) : isNum(intake) ? (
            <>
              <span className="display text-[2.6rem] sm:text-5xl">{fmtInt(intake)}</span>
              <span className="mt-1 max-w-40 text-xs text-muted">kcal eaten. Add age, height and weight in Settings to estimate expenditure.</span>
            </>
          ) : (
            <>
              <span className="display text-5xl text-faint">—</span>
              <button type="button" onClick={() => qa.open('checkin', { date: snap.today, step: 1 })} className="mt-1 min-h-9 rounded-lg px-2 text-sm font-medium text-lime underline-offset-2 hover:underline">
                Log calories
              </button>
            </>
          )}
        </div>
      </div>

      <dl className="mt-1 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-bg/50 px-2 py-2.5">
          <dt className="flex items-center justify-center gap-1.5 text-[11px] text-muted">
            <span className="size-2 rounded-full bg-lime" /> Eaten
          </dt>
          <dd className="mt-0.5 font-bold num">{fmtInt(intake)}</dd>
        </div>
        <div className="rounded-xl bg-bg/50 px-2 py-2.5">
          <dt className="flex items-center justify-center gap-1.5 text-[11px] text-muted">
            <span className="h-2.5 w-0.5 rounded bg-ink" /> Target
          </dt>
          <dd className="mt-0.5 font-bold num">{fmtInt(s.calorieTarget)}</dd>
        </div>
        <div className="rounded-xl bg-bg/50 px-2 py-2.5">
          <dt className="flex items-center justify-center gap-1.5 text-[11px] text-muted">
            <span className="h-2.5 w-0.5 rounded bg-cyan" /> Est. burn
          </dt>
          <dd className="mt-0.5 font-bold num">
            {fmtInt(b.expenditure)}
            {isNum(tdee.low) && isNum(tdee.high) && tdee.source !== 'manual' && <span className="block text-[10px] font-normal text-faint">{`${fmtInt(tdee.low)}–${fmtInt(tdee.high)}`}</span>}
          </dd>
        </div>
      </dl>

      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line-soft pt-3 text-sm">
        <div>
          <div className="text-xs text-muted">Remaining vs target</div>
          <div className="font-semibold num">{isNum(remaining) ? (remaining >= 0 ? `${fmtInt(remaining)} kcal left` : `${fmtInt(-remaining)} kcal over`) : 'Set a target'}</div>
        </div>
        <div>
          <div className="text-xs text-muted">Planned balance</div>
          <div className="font-semibold num">{isNum(planned) ? `${planned > 0 ? '+' : planned < 0 ? '−' : ''}${fmtInt(Math.abs(planned))} kcal` : '—'}</div>
        </div>
        {isNum(b.exerciseCalories) && (
          <div className="col-span-2 text-xs text-faint">
            Exercise logged: {fmtInt(b.exerciseCalories)} kcal {b.exerciseAdded ? '(added to expenditure)' : '(already in the estimate — not added again)'}
          </div>
        )}
        {isNum(fatEq) && Math.abs(fatEq) >= 0.005 && (
          <div className="col-span-2 text-xs text-faint">
            Theoretical equivalent: {fatEq < 0 ? '−' : '+'}
            {Math.abs(fatEq * 1000).toFixed(0)} g fat at {fmtInt(s.calc.energyPerKg)} kcal/kg. Not a measurement — water, glycogen and digestion move the scale more day to day.
          </div>
        )}
      </div>
      <Link to="/nutrition?tab=energy" className="mt-3 flex min-h-10 items-center justify-center gap-1 rounded-xl text-sm font-medium text-muted hover:bg-raised hover:text-ink">
        7- and 30-day balance <ArrowRight size={15} />
      </Link>
    </Card>
  );
}

function TodayProgress(p: { calories?: number; calorieTarget?: number; protein?: number; proteinTarget?: number; steps?: number; stepTarget?: number; training: 'done' | 'planned' | 'rest' | 'optional' | 'in_progress'; sleep?: number }) {
  const nutPct = isNum(p.calories) && isNum(p.calorieTarget) ? p.calories / p.calorieTarget : undefined;
  const nutDone = isNum(p.calories) && isNum(p.calorieTarget) && Math.abs(p.calories - p.calorieTarget) <= p.calorieTarget * 0.1;
  const protPct = isNum(p.protein) && isNum(p.proteinTarget) ? p.protein / p.proteinTarget : undefined;
  const stepPct = isNum(p.steps) && isNum(p.stepTarget) ? p.steps / p.stepTarget : undefined;
  const trainVal = p.training === 'done' || p.training === 'rest' ? 1 : p.training === 'in_progress' ? 0.5 : 0;
  const items = [
    { label: 'Nutrition', value: nutPct, done: nutDone, text: isNum(nutPct) ? `${Math.round(nutPct * 100)}%` : '—', color: nutPct !== undefined && nutPct > 1.1 ? 'var(--color-amber)' : 'var(--color-lime)' },
    { label: 'Protein', value: protPct, done: (protPct ?? 0) >= 0.95, text: isNum(protPct) ? `${Math.round(protPct * 100)}%` : '—', color: 'var(--color-lime)' },
    { label: 'Activity', value: stepPct, done: (stepPct ?? 0) >= 1, text: isNum(stepPct) ? `${Math.round(stepPct * 100)}%` : '—', color: 'var(--color-lime)' },
    {
      label: p.training === 'rest' ? 'Recovery' : 'Training',
      value: trainVal,
      done: p.training === 'done' || p.training === 'rest',
      text: p.training === 'done' ? 'Done' : p.training === 'rest' ? 'Rest' : p.training === 'in_progress' ? 'Live' : p.training === 'optional' ? 'Opt.' : 'To do',
      color: p.training === 'rest' ? 'var(--color-cyan)' : 'var(--color-lime)',
    },
  ];
  return (
    <Card aria-labelledby="progress-h">
      <CardHeader id="progress-h" title="Today’s progress" />
      <ul className="grid grid-cols-4 gap-2">
        {items.map((it) => (
          <li key={it.label} className="flex flex-col items-center gap-1.5">
            <div className={it.done ? 'animate-pop rounded-full' : ''}>
              <ProgressRing value={it.value} label={it.label} size={64} stroke={7} color={it.color}>
                {it.done ? <Check size={20} className={it.label === 'Recovery' ? 'text-cyan' : 'text-lime'} strokeWidth={3} /> : <span className="text-xs font-bold num">{it.text}</span>}
              </ProgressRing>
            </div>
            <span className="text-xs text-muted">{it.label}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function CoachCard({ insights }: { insights: Insight[] }) {
  return (
    <Card aria-labelledby="coach-h">
      <CardHeader id="coach-h" title="Coach" icon={<Lightbulb size={16} />} to="/review" />
      {insights.length ? (
        <ul className="space-y-2.5">
          {insights.map((i) => (
            <li key={i.id} className="flex gap-2.5 text-[15px] leading-snug">
              <span className={`mt-1 shrink-0 ${i.tone === 'positive' ? 'text-lime' : i.tone === 'caution' ? 'text-amber' : 'text-cyan'}`}>{i.tone === 'positive' ? <Sparkles size={15} /> : <Lightbulb size={15} />}</span>
              {i.text}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Log today's calories, protein or weight and suggestions will appear here.</p>
      )}
    </Card>
  );
}

function MetricTile({ icon, label, value, unit, sub, onAdd, to, extra, small }: { icon: React.ReactNode; label: string; value?: string; unit?: string; sub?: string; onAdd?: () => void; to?: string; extra?: React.ReactNode; small?: boolean }) {
  const body = (
    <>
      <div className="flex items-center justify-between text-xs text-muted">
        <span className="flex items-center gap-1.5">
          {icon}
          {label}
        </span>
        {extra}
      </div>
      <div className="mt-2 flex items-baseline gap-1">
        {value !== undefined ? (
          <>
            <span className={`display ${small ? 'text-2xl' : 'text-[1.75rem]'}`}>{value}</span>
            {unit && <span className="text-xs text-faint">{unit}</span>}
          </>
        ) : (
          <span className="display text-[1.75rem] text-faint">—</span>
        )}
      </div>
      {sub && <div className="mt-0.5 truncate text-xs text-faint">{sub}</div>}
    </>
  );
  if (value === undefined && onAdd)
    return (
      <button type="button" onClick={onAdd} className="card min-h-[6.5rem] p-4 text-left hover:border-line" aria-label={`Add ${label.toLowerCase()}`}>
        {body}
      </button>
    );
  if (to)
    return (
      <Link to={to} className="card min-h-[6.5rem] p-4 hover:border-line">
        {body}
      </Link>
    );
  return <div className="card min-h-[6.5rem] p-4">{body}</div>;
}
