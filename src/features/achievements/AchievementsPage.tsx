import { useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Award, Beef, Dumbbell, Flame, Lock, Scale, Sparkles, Trophy } from 'lucide-react';
import { Badge, Card, CardHeader, PageHeader, Stat } from '@/components/cards/Card';
import { Heatmap } from '@/components/charts/Charts';
import { ProgressBar } from '@/components/charts/Progress';
import { db } from '@/database/db';
import { useData } from '@/hooks/useData';
import { evaluateAchievements, type AchievementCategory } from '@/calculations/achievements';
import { checkinDates, nutritionOn } from '@/calculations/snapshot';
import { consistencyStreak, isTrainingKind, plannedDay } from '@/calculations/schedule';
import { currentStreak, longestStreak } from '@/calculations/streaks';
import { addDays, dateRange, formatDate, lastNDays, startOfWeek, weekDates, weekdayNames } from '@/utils/dates';
import { isNum } from '@/utils/format';

const CAT_ICON: Record<AchievementCategory, React.ReactNode> = {
  consistency: <Flame size={18} />,
  training: <Dumbbell size={18} />,
  nutrition: <Beef size={18} />,
  progress: <Scale size={18} />,
};

export function AchievementsPage() {
  const { snap } = useData();
  const s = snap.settings;
  const list = useMemo(() => evaluateAchievements(snap), [snap]);
  const stored = useLiveQuery(() => db.achievements.toArray(), []);
  const seen = new Set((stored ?? []).filter((a) => a.seen).map((a) => a.id));
  const checked = useMemo(() => checkinDates(snap), [snap]);
  const streak = currentStreak(checked, snap.today);
  const longest = longestStreak(checked);
  const weekStreak = useMemo(
    () =>
      consistencyStreak({
        today: snap.today,
        weekStart: s.weekStart,
        goalFor: (ws) => s.activityTargets.weeklyWorkouts ?? weekDates(ws, s.weekStart).filter((d) => isTrainingKind(plannedDay(snap.plan, d, s.weekStart, snap.overrides)?.kind)).length,
        completedFor: (ws) => snap.sessions.filter((x) => x.status === 'completed' && x.localDate >= ws && x.localDate <= addDays(ws, 6)).length,
      }),
    [snap, s],
  );
  const pt = s.macroTargets.protein;
  const protein14 = lastNDays(snap.today, 14).map((d) => nutritionOn(snap, d).protein).filter(isNum);
  const proteinHits = isNum(pt) ? protein14.filter((p) => p >= pt * 0.95).length : 0;

  // Persist unlocks so new ones can be celebrated once.
  useEffect(() => {
    if (!stored) return;
    const known = new Map(stored.map((a) => [a.id, a]));
    const fresh = list.filter((a) => a.unlockedOn && !known.has(a.def.id));
    if (fresh.length) db.achievements.bulkPut(fresh.map((a) => ({ id: a.def.id, unlockedOn: a.unlockedOn!, seen: false })));
    const unseen = stored.filter((a) => !a.seen);
    if (unseen.length) {
      const t = setTimeout(() => db.achievements.bulkPut(unseen.map((a) => ({ ...a, seen: true }))), 4000);
      return () => clearTimeout(t);
    }
  }, [list, stored]);

  const heat = useMemo(() => {
    const end = addDays(startOfWeek(snap.today, s.weekStart), 6);
    const start = addDays(startOfWeek(snap.today, s.weekStart), -7 * 25);
    const weeks: string[][] = [];
    for (let d = start; d <= end; d = addDays(d, 7)) weeks.push(dateRange(d, addDays(d, 6)));
    const levels = new Map<string, number>();
    const titles = new Map<string, string>();
    for (const d of dateRange(start, snap.today)) {
      let lv = 0;
      if (snap.weighIns.some((w) => w.localDate === d)) lv++;
      if (isNum(nutritionOn(snap, d).calories)) lv++;
      if (snap.sessions.some((x) => x.localDate === d && x.status === 'completed') || snap.activities.some((a) => a.localDate === d)) lv++;
      if (isNum(snap.logs.get(d)?.sleepHours) || isNum(snap.logs.get(d)?.steps)) lv++;
      if (lv || checked.has(d)) {
        levels.set(d, Math.max(1, lv));
        titles.set(d, `${formatDate(d)}: ${lv} of 4 areas logged`);
      }
    }
    return { weeks, levels, titles };
  }, [snap, s.weekStart, checked]);

  const unlocked = list.filter((a) => a.unlockedOn).sort((a, b) => b.unlockedOn!.localeCompare(a.unlockedOn!));
  const locked = list.filter((a) => !a.unlockedOn);

  return (
    <div>
      <PageHeader title="Milestones" sub="Rewards for showing up — never for eating less or training more than is sensible." />
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card raised><Stat label="Check-in streak" value={streak} unit="days" tone={streak ? 'lime' : undefined} sub={`Longest ${longest.length}`} /></Card>
          <Card><Stat label="Consistent training weeks" value={weekStreak} unit="in a row" /></Card>
          <Card><Stat label="Protein target" value={`${proteinHits}/14`} sub="days hit, last two weeks" /></Card>
          <Card><Stat label="Milestones" value={`${unlocked.length}/${list.length}`} /></Card>
        </div>
        <Card>
          <CardHeader title="Logging heatmap" sub="Each square is a day. Brighter means more of weight, food, training and recovery logged." />
          <Heatmap weeks={heat.weeks} levels={heat.levels} titles={heat.titles} weekdayLabels={weekdayNames(s.weekStart)} label="Logging consistency over 26 weeks" />
        </Card>
        {unlocked.length > 0 && (
          <Card aria-labelledby="unlocked-h">
            <CardHeader id="unlocked-h" title="Unlocked" icon={<Trophy size={16} />} />
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {unlocked.map((a) => {
                const isNew = stored && !seen.has(a.def.id);
                return (
                  <li key={a.def.id} className={`flex items-center gap-3 rounded-2xl border p-3 ${isNew ? 'animate-pop border-lime/60 bg-lime/[0.08]' : 'border-line-soft bg-bg/40'}`}>
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-lime text-lime-ink">{CAT_ICON[a.def.category]}</span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 font-semibold">
                        {a.def.title} {isNew && <Badge tone="lime"><Sparkles size={11} /> New</Badge>}
                      </span>
                      <span className="block text-xs text-muted">{a.def.description}</span>
                      <span className="block text-xs text-faint">{formatDate(a.unlockedOn!, 'long')}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
        <Card aria-labelledby="locked-h">
          <CardHeader id="locked-h" title="Up next" icon={<Award size={16} />} />
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {locked.map((a) => (
              <li key={a.def.id} className="flex items-center gap-3 rounded-2xl border border-line-soft p-3">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-raised text-faint">
                  <Lock size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-muted">{a.def.title}</span>
                  <span className="block text-xs text-faint">{a.def.description}</span>
                  {a.progress && (
                    <span className="mt-1.5 flex items-center gap-2">
                      <ProgressBar value={a.progress.current / a.progress.target} label={`${a.def.title} progress`} height="h-1.5" />
                      <span className="text-[11px] text-faint num">
                        {a.progress.current}/{a.progress.target}
                      </span>
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
