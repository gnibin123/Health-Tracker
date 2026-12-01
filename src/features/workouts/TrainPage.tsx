import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import {
  RefreshCw,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleSlash,
  Copy,
  Dumbbell,
  Moon,
  Play,
  Plus,
  RotateCcw,
  Save,
  Star,
  Trash2,
  TrendingUp,
  Trophy,
  Undo2,
} from "lucide-react";
import {
  Badge,
  Card,
  CardHeader,
  PageHeader,
  Stat,
  Tabs,
} from "@/components/cards/Card";
import { ProgressRing, PulseDot } from "@/components/charts/Progress";
import { Button, IconButton } from "@/components/forms/Button";
import { NumberField, SelectField, TextField } from "@/components/forms/fields";
import { ConfirmButton } from "@/components/feedback/Confirm";
import { EmptyState } from "@/components/feedback/EmptyState";
import { useToast } from "@/components/feedback/Toast";
import { db } from "@/database/db";
import {
  deletePlan,
  deleteTemplate,
  saveActivity,
  savePlan,
  saveSettings,
  saveTemplate,
  setOverride,
  skipSession,
  startSession,
} from "@/database/repo";
import { useData } from "@/hooks/useData";
import {
  consistencyStreak,
  isTrainingKind,
  plannedDay,
  weekTraining,
  type DayStatus,
} from "@/calculations/schedule";
import {
  detectPRs,
  exerciseHistory,
  isRealPR,
  sessionVolume,
} from "@/calculations/strength";
import {
  addDays,
  formatDate,
  relativeDayLabel,
  startOfWeek,
  weekDates,
  weekdayNames,
} from "@/utils/dates";
import { fmtInt, fmtMinutes } from "@/utils/format";
import { kgToDisplay, weightUnit } from "@/utils/units";
import { uid } from "@/utils/id";
import type {
  LocalDate,
  PlanDay,
  PlanDayKind,
  TemplateExercise,
  WorkoutPlan,
  WorkoutTemplate,
} from "@/types";
import { ExercisePicker } from "../exercises/ExercisePicker";
import { PLAN_PRESETS } from "./planPresets";
import { describeResult, syncHevy } from "@/services/hevy/sync";

type Tab = "week" | "plan" | "templates" | "history";

function HevySyncButton() {
  const { snap } = useData();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!snap.settings.hevy?.apiKey) return null;
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          toast.show(describeResult(await syncHevy()));
        } catch (e) {
          toast.error(e);
        } finally {
          setBusy(false);
        }
      }}
      className="flex min-h-11 items-center gap-2 rounded-xl bg-raised px-3 text-sm font-medium hover:bg-raised-2 disabled:opacity-60"
      aria-label="Sync from Hevy"
    >
      <RefreshCw size={16} className={busy ? "animate-spin" : ""} />{" "}
      <span className="hidden sm:inline">Hevy</span>
    </button>
  );
}

export function TrainPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "week";
  const { snap } = useData();
  const inProgress = snap.sessions.find((s) => s.status === "in_progress");
  return (
    <div>
      <PageHeader
        title="Train"
        sub="Your week, your plan and every set you’ve logged."
        action={
          <>
            <HevySyncButton />
            <Link
              to="/train/strength"
              className="flex min-h-11 items-center gap-2 rounded-xl bg-raised px-3 text-sm font-medium hover:bg-raised-2"
            >
              <TrendingUp size={16} />{" "}
              <span className="hidden sm:inline">Strength</span>
            </Link>
            <Link
              to="/train/exercises"
              className="flex min-h-11 items-center gap-2 rounded-xl bg-raised px-3 text-sm font-medium hover:bg-raised-2"
            >
              <BookOpen size={16} />{" "}
              <span className="hidden sm:inline">Exercises</span>
            </Link>
          </>
        }
      />
      {inProgress && (
        <Link
          to={`/train/session/${inProgress.id}`}
          className="mb-4 flex min-h-14 items-center gap-3 rounded-2xl border border-lime/50 bg-lime/[0.08] px-4"
        >
          <PulseDot />
          <span className="flex-1">
            <span className="block font-semibold">Workout in progress</span>
            <span className="block text-sm text-muted">
              {inProgress.name} — tap to resume
            </span>
          </span>
          <Play size={18} className="text-lime" />
        </Link>
      )}
      <Tabs
        label="Training sections"
        value={tab}
        onChange={(t) =>
          setParams(t === "week" ? {} : { tab: t }, { replace: true })
        }
        tabs={[
          { value: "week", label: "Week" },
          { value: "plan", label: "Plan" },
          { value: "templates", label: "Templates" },
          { value: "history", label: "History" },
        ]}
      />
      {tab === "week" && <WeekView autoStart={params.get("start") === "1"} />}
      {tab === "plan" && <PlanEditor />}
      {tab === "templates" && <TemplatesView />}
      {tab === "history" && <HistoryView />}
    </div>
  );
}

const STATUS: Record<
  DayStatus,
  { label: string; cls: string; icon?: React.ReactNode }
> = {
  completed: {
    label: "Done",
    cls: "bg-lime text-lime-ink",
    icon: <Check size={13} strokeWidth={3} />,
  },
  in_progress: {
    label: "Live",
    cls: "bg-lime/15 text-lime",
    icon: <PulseDot />,
  },
  planned: { label: "Planned", cls: "bg-raised-2 text-ink" },
  missed: { label: "Not logged", cls: "bg-raised text-faint" },
  skipped: {
    label: "Skipped",
    cls: "bg-raised text-muted",
    icon: <CircleSlash size={12} />,
  },
  rest: {
    label: "Rest",
    cls: "bg-cyan/10 text-cyan",
    icon: <Moon size={12} />,
  },
  optional: {
    label: "Optional",
    cls: "border border-dashed border-line text-muted",
  },
  extra: {
    label: "Bonus",
    cls: "bg-lime/15 text-lime",
    icon: <Star size={12} />,
  },
  none: { label: "—", cls: "text-faint" },
};

function WeekView({ autoStart }: { autoStart: boolean }) {
  const { snap } = useData();
  const s = snap.settings;
  const [anchor, setAnchor] = useState(snap.today);
  const [open, setOpen] = useState<LocalDate | undefined>(
    autoStart ? snap.today : undefined,
  );
  const wk = weekTraining({
    date: anchor,
    today: snap.today,
    weekStart: s.weekStart,
    plan: snap.plan,
    overrides: snap.overrides,
    sessions: snap.sessions,
    activities: snap.activities,
    exercises: snap.exercises,
    target: s.activityTargets.weeklyWorkouts,
  });
  const names = weekdayNames(s.weekStart);
  const goal = wk.target ?? wk.plannedCount;

  const streak = useMemo(
    () =>
      consistencyStreak({
        today: snap.today,
        weekStart: s.weekStart,
        goalFor: (ws) =>
          s.activityTargets.weeklyWorkouts ??
          weekDates(ws, s.weekStart).filter((d) =>
            isTrainingKind(
              plannedDay(snap.plan, d, s.weekStart, snap.overrides)?.kind,
            ),
          ).length,
        completedFor: (ws) =>
          snap.sessions.filter(
            (x) =>
              x.status === "completed" &&
              x.localDate >= ws &&
              x.localDate <= addDays(ws, 6),
          ).length,
      }),
    [snap, s],
  );

  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between">
        <IconButton
          label="Previous week"
          onClick={() => setAnchor(addDays(anchor, -7))}
        >
          <ChevronLeft size={20} />
        </IconButton>
        <div className="text-center">
          <div className="font-semibold">
            {startOfWeek(anchor, s.weekStart) ===
            startOfWeek(snap.today, s.weekStart)
              ? "This week"
              : `Week of ${formatDate(wk.dates[0], "day")}`}
          </div>
          <div className="text-xs text-faint">
            {formatDate(wk.dates[0], "day")} – {formatDate(wk.dates[6], "day")}
          </div>
        </div>
        <IconButton
          label="Next week"
          onClick={() => setAnchor(addDays(anchor, 7))}
        >
          <ChevronRight size={20} />
        </IconButton>
      </div>

      <ol className="grid gap-2 lg:grid-cols-7">
        {wk.dates.map((d, i) => {
          const st = STATUS[wk.statuses[i]];
          const planned = wk.planned[i];
          const isToday = d === snap.today;
          const isOpen = open === d;
          return (
            <li
              key={d}
              className={isOpen ? "lg:col-span-7 lg:row-start-2" : ""}
              style={isOpen ? undefined : undefined}
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? undefined : d)}
                className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition-colors lg:min-h-36 lg:flex-col lg:items-start ${isToday ? "border-lime/50 bg-surface" : "border-line-soft bg-surface hover:border-line"} ${isOpen ? "ring-1 ring-lime/40" : ""}`}
              >
                <span className="w-12 shrink-0 lg:w-auto">
                  <span
                    className={`block text-xs font-semibold ${isToday ? "text-lime" : "text-muted"}`}
                  >
                    {names[i]}
                  </span>
                  <span className="display text-xl">{Number(d.slice(8))}</span>
                </span>
                <span className="min-w-0 flex-1 text-sm leading-tight lg:line-clamp-3">
                  {planned?.name ?? "Nothing planned"}
                </span>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}
                >
                  {st.icon}
                  {st.label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {open && <DayPanel date={open} onClose={() => setOpen(undefined)} />}

      <Card aria-labelledby="wk-h">
        <CardHeader id="wk-h" title="Week summary" />
        <div className="flex flex-wrap items-center gap-5">
          <ProgressRing
            value={goal ? wk.completed / goal : undefined}
            label="Sessions completed"
            size={84}
            stroke={8}
          >
            <span className="text-center leading-none">
              <span className="display block text-2xl">{wk.completed}</span>
              <span className="text-[10px] text-faint">of {goal}</span>
            </span>
          </ProgressRing>
          <div className="grid flex-1 grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat
              size="sm"
              label="Planned"
              value={wk.plannedCount}
              sub={wk.target ? `Target ${wk.target}` : undefined}
            />
            <Stat
              size="sm"
              label="Training time"
              value={fmtMinutes(wk.trainingMinutes)}
            />
            <Stat
              size="sm"
              label="Volume"
              value={fmtInt(kgToDisplay(wk.totalVolume, s.units))}
              unit={weightUnit(s.units)}
            />
            <Stat
              size="sm"
              label="Cardio"
              value={wk.cardioSessions}
              sub={wk.cardioMinutes ? fmtMinutes(wk.cardioMinutes) : undefined}
            />
          </div>
        </div>
        <p className="mt-4 flex items-center gap-2 border-t border-line-soft pt-3 text-sm text-muted">
          <Trophy size={16} className="text-lime" />
          {streak
            ? `${streak} consistent week${streak > 1 ? "s" : ""} in a row`
            : "Hit your weekly goal to start a consistency streak."}
        </p>
      </Card>
    </div>
  );
}

function DayPanel({ date, onClose }: { date: LocalDate; onClose: () => void }) {
  const { snap } = useData();
  const s = snap.settings;
  const nav = useNavigate();
  const toast = useToast();
  const templates = useLiveQuery(() => db.templates.toArray(), []);
  const planned = plannedDay(snap.plan, date, s.weekStart, snap.overrides);
  const override = snap.overrides.find((o) => o.localDate === date);
  const sessions = snap.sessions.filter((x) => x.localDate === date);
  const acts = snap.activities.filter((a) => a.localDate === date);
  const [tplId, setTplId] = useState<string>(planned?.templateId ?? "");
  const [skipReason, setSkipReason] = useState<string>();
  const [moveTo, setMoveTo] = useState<string>();
  useEffect(
    () => setTplId(planned?.templateId ?? ""),
    [planned?.templateId, date],
  );
  const future = date > snap.today;

  const start = async () => {
    try {
      const tpl = templates?.find((t) => t.id === tplId);
      const ses = await startSession({
        localDate: date,
        name: tpl?.name ?? planned?.name ?? "Workout",
        template: tpl,
      });
      if (ses.localDate !== date)
        toast.show("Finish your current workout first", { tone: "info" });
      nav(`/train/session/${ses.id}`);
    } catch (e) {
      toast.error(e);
    }
  };

  return (
    <Card
      raised
      className="animate-rise"
      aria-label={`${relativeDayLabel(date, snap.today)} options`}
    >
      <CardHeader
        title={relativeDayLabel(date, snap.today)}
        sub={
          planned
            ? `${planned.name}${override ? " (changed for this day)" : ""}`
            : "Nothing planned"
        }
        action={
          <Button size="sm" variant="ghost" onClick={onClose}>
            Close
          </Button>
        }
      />
      {sessions.length > 0 && (
        <ul className="mb-4 grid gap-2">
          {sessions.map((x) => (
            <li key={x.id}>
              {x.status === "skipped" ? (
                <div className="flex items-center justify-between rounded-xl bg-bg/50 px-3 py-2 text-sm">
                  <span>
                    Skipped: {x.name}
                    {x.skipReason ? ` — ${x.skipReason}` : ""}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Undo2 size={14} />}
                    onClick={async () => {
                      await db.sessions.delete(x.id);
                      toast.show("Skip removed");
                    }}
                  >
                    Undo skip
                  </Button>
                </div>
              ) : (
                <Link
                  to={`/train/session/${x.id}`}
                  className="flex min-h-12 items-center justify-between rounded-xl bg-bg/50 px-3 text-sm hover:bg-bg"
                >
                  <span className="font-medium">{x.name}</span>
                  <span className="text-muted">
                    {x.status === "in_progress"
                      ? "In progress"
                      : `${fmtMinutes(x.durationMin)}, ${fmtInt(kgToDisplay(sessionVolume(x, snap.exercises), s.units))} ${weightUnit(s.units)}`}
                  </span>
                </Link>
              )}
            </li>
          ))}
          {acts.map((a) => (
            <li
              key={a.id}
              className="rounded-xl bg-bg/50 px-3 py-2 text-sm text-muted"
            >
              Activity: {a.customType ?? a.type.replace("_", " ")}
              {a.durationMin ? `, ${a.durationMin} min` : ""}
            </li>
          ))}
        </ul>
      )}

      {!future && (
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <SelectField
            hideLabel
            label="Template"
            value={tplId}
            onChange={setTplId}
            options={[
              { value: "", label: "Empty workout" },
              ...(templates ?? []).map((t) => ({ value: t.id, label: t.name })),
            ]}
          />
          <Button variant="primary" icon={<Play size={16} />} onClick={start}>
            {date === snap.today ? "Start workout" : "Log this session"}
          </Button>
        </div>
      )}
      {planned?.kind === "cardio" && !future && (
        <Button
          className="mt-2"
          size="sm"
          variant="ghost"
          onClick={async () => {
            await saveActivity({
              localDate: date,
              type: "hiit",
              durationMin: 30,
              intensity: "moderate",
              notes: planned.name,
            });
            toast.show(
              "Conditioning logged as 30 min — edit it under Activity",
            );
          }}
        >
          Quick-log 30 min conditioning
        </Button>
      )}

      <div className="mt-4 grid gap-3 border-t border-line-soft pt-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <span className="text-sm font-medium text-muted">Reschedule</span>
          <div className="flex gap-2">
            <input
              type="date"
              aria-label="Move session to date"
              className="field flex-1"
              min={addDays(date, -14)}
              value={moveTo ?? ""}
              onChange={(e) => setMoveTo(e.target.value)}
            />
            <Button
              icon={<CalendarClock size={16} />}
              disabled={!moveTo || moveTo === date || !planned}
              onClick={async () => {
                if (!planned || !moveTo) return;
                await setOverride(moveTo, { ...planned, id: uid("pd") });
                await setOverride(date, {
                  id: uid("pd"),
                  name: `Moved to ${formatDate(moveTo, "weekday")}`,
                  kind: "rest",
                });
                toast.show(
                  `${planned.name} moved to ${formatDate(moveTo, "weekday")}`,
                );
                setMoveTo(undefined);
              }}
            >
              Move
            </Button>
          </div>
        </div>
        <div className="grid gap-2">
          <span className="text-sm font-medium text-muted">
            Skip (optional reason)
          </span>
          <div className="flex gap-2">
            <input
              aria-label="Skip reason"
              className="field flex-1"
              placeholder="e.g. Travel, sick"
              value={skipReason ?? ""}
              onChange={(e) => setSkipReason(e.target.value)}
            />
            <Button
              disabled={!planned || !isTrainingKind(planned.kind)}
              onClick={async () => {
                await skipSession(
                  date,
                  planned!.name,
                  skipReason?.trim() || undefined,
                  planned!.templateId,
                );
                toast.show("Marked as skipped. Rest is part of training too.");
                setSkipReason(undefined);
              }}
            >
              Skip
            </Button>
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {planned?.kind !== "rest" && (
          <Button
            size="sm"
            variant="ghost"
            icon={<Moon size={14} />}
            onClick={() =>
              setOverride(date, {
                id: uid("pd"),
                name: "Rest",
                kind: "rest",
              }).then(() => toast.show("Marked as a rest day"))
            }
          >
            Make this a rest day
          </Button>
        )}
        {override && (
          <Button
            size="sm"
            variant="ghost"
            icon={<RotateCcw size={14} />}
            onClick={() =>
              setOverride(date, undefined).then(() =>
                toast.show("Back to your plan"),
              )
            }
          >
            Reset to plan
          </Button>
        )}
      </div>
    </Card>
  );
}

// ——— Plans ———

const KIND_OPTIONS: { value: PlanDayKind; label: string }[] = [
  { value: "strength", label: "Strength" },
  { value: "cardio", label: "Conditioning / cardio" },
  { value: "optional", label: "Optional" },
  { value: "rest", label: "Rest" },
];

function PlanEditor() {
  const { snap } = useData();
  const plans = useLiveQuery(() => db.plans.toArray(), []);
  const templates = useLiveQuery(() => db.templates.toArray(), []);
  const toast = useToast();
  const activeId = snap.plan?.id;
  const [editId, setEditId] = useState<string | undefined>(activeId);
  const plan = plans?.find((p) => p.id === (editId ?? activeId));
  const [draft, setDraft] = useState<WorkoutPlan>();
  useEffect(() => setDraft(plan ? structuredClone(plan) : undefined), [plan]);
  const names = weekdayNames(snap.settings.weekStart, true);
  if (!plans || !draft) return null;
  const dirty = JSON.stringify(draft) !== JSON.stringify(plan);
  const setDay = (i: number, patch: Partial<PlanDay>) =>
    setDraft({
      ...draft,
      days: draft.days.map((d, j) => (j === i ? { ...d, ...patch } : d)),
    });
  const move = (i: number, dir: -1 | 1) => {
    const days = [...draft.days];
    [days[i], days[i + dir]] = [days[i + dir], days[i]];
    setDraft({ ...draft, days });
  };

  return (
    <div className="grid gap-4">
      <Card aria-labelledby="plans-h">
        <CardHeader
          id="plans-h"
          title="Plans"
          sub="Keep several plans — for example a home routine or a deload week — and switch the active one."
        />
        <ul className="grid gap-2">
          {plans.map((p) => (
            <li
              key={p.id}
              className={`flex items-center gap-2 rounded-xl px-3 py-2 ${p.id === draft.id ? "bg-raised" : "bg-bg/40"}`}
            >
              <button
                type="button"
                className="min-h-10 flex-1 text-left text-sm font-medium"
                onClick={() => setEditId(p.id)}
              >
                {p.name}
              </button>
              {p.id === activeId ? (
                <Badge tone="lime">Active</Badge>
              ) : (
                <>
                  <Button
                    size="sm"
                    onClick={() =>
                      saveSettings({ activePlanId: p.id }).then(() =>
                        toast.show(`${p.name} is now active`),
                      )
                    }
                  >
                    Make active
                  </Button>
                  <ConfirmButton
                    size="sm"
                    variant="ghost"
                    confirmLabel="Delete?"
                    onConfirm={async () => {
                      const r = await deletePlan(p.id);
                      setEditId(activeId);
                      toast.show("Plan deleted", {
                        action: { label: "Undo", onClick: r },
                      });
                    }}
                  >
                    <Trash2 size={14} />
                  </ConfirmButton>
                </>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          {PLAN_PRESETS.map((pr) => (
            <Button
              key={pr.id}
              size="sm"
              variant="ghost"
              icon={<Plus size={14} />}
              onClick={async () => {
                const p = await savePlan({ name: pr.name, days: pr.days() });
                setEditId(p.id);
              }}
            >
              {pr.name}
            </Button>
          ))}
          <Button
            size="sm"
            variant="ghost"
            icon={<Copy size={14} />}
            onClick={async () => {
              const p = await savePlan({
                name: `${draft.name} (copy)`,
                days: draft.days.map((d) => ({ ...d, id: uid("pd") })),
              });
              setEditId(p.id);
            }}
          >
            Duplicate
          </Button>
        </div>
      </Card>

      <Card aria-labelledby="plan-edit-h">
        <CardHeader
          id="plan-edit-h"
          title="Weekly schedule"
          sub="Rename days, change what they are, attach templates and reorder."
        />
        <TextField
          label="Plan name"
          value={draft.name}
          onChange={(name) => setDraft({ ...draft, name })}
          className="mb-4"
        />
        <ol className="grid gap-3">
          {draft.days.map((d, i) => (
            <li
              key={d.id}
              className="grid gap-2 rounded-2xl bg-bg/40 p-3 sm:grid-cols-[6rem_1fr_11rem_11rem_auto] sm:items-center"
            >
              <span className="text-sm font-semibold text-muted">
                {names[i]}
              </span>
              <input
                aria-label={`${names[i]} name`}
                className="field"
                value={d.name}
                onChange={(e) => setDay(i, { name: e.target.value })}
              />
              <select
                aria-label={`${names[i]} type`}
                className="field"
                value={d.kind}
                onChange={(e) =>
                  setDay(i, {
                    kind: e.target.value as PlanDayKind,
                    ...(e.target.value === "rest"
                      ? { templateId: undefined }
                      : {}),
                  })
                }
              >
                {KIND_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <select
                aria-label={`${names[i]} template`}
                className="field"
                disabled={d.kind === "rest"}
                value={d.templateId ?? ""}
                onChange={(e) =>
                  setDay(i, { templateId: e.target.value || undefined })
                }
              >
                <option value="">No template</option>
                {(templates ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <span className="flex justify-end">
                <IconButton
                  label={`Move ${names[i]} up`}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp size={16} />
                </IconButton>
                <IconButton
                  label={`Move ${names[i]} down`}
                  disabled={i === 6}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown size={16} />
                </IconButton>
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-faint">
          {draft.days.filter((d) => isTrainingKind(d.kind)).length} training
          days. Turn a rest day into a strength day to add one, or vice versa to
          remove one.
        </p>
        <div className="mt-4 flex gap-2">
          <Button
            variant="ghost"
            disabled={!dirty}
            onClick={() => setDraft(structuredClone(plan!))}
          >
            Discard changes
          </Button>
          <Button
            variant="primary"
            className="flex-1"
            icon={<Save size={16} />}
            disabled={!dirty || !draft.name.trim()}
            onClick={async () => {
              await savePlan(draft);
              toast.show("Plan saved");
            }}
          >
            Save plan
          </Button>
        </div>
      </Card>
    </div>
  );
}

// ——— Templates ———

function TemplatesView() {
  const templates = useLiveQuery(
    () => db.templates.orderBy("name").toArray(),
    [],
  );
  const { snap } = useData();
  const [editing, setEditing] = useState<WorkoutTemplate | "new">();
  const toast = useToast();
  if (!templates) return null;
  if (editing)
    return (
      <TemplateEditor
        template={editing === "new" ? undefined : editing}
        onDone={() => setEditing(undefined)}
      />
    );
  return (
    <div className="grid gap-3">
      <Button
        variant="primary"
        icon={<Plus size={16} />}
        className="justify-self-start"
        onClick={() => setEditing("new")}
      >
        New template
      </Button>
      {!templates.length && (
        <Card>
          <EmptyState icon={<Dumbbell size={24} />} title="No templates yet">
            Templates pre-fill a workout with your exercises and last weights.
          </EmptyState>
        </Card>
      )}
      <ul className="grid gap-3 md:grid-cols-2">
        {templates.map((t) => (
          <li key={t.id} className="card p-4">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-semibold">{t.name}</h3>
              <div className="flex">
                <Button size="sm" variant="ghost" onClick={() => setEditing(t)}>
                  Edit
                </Button>
                <IconButton
                  label={`Delete ${t.name}`}
                  onClick={async () => {
                    const r = await deleteTemplate(t.id);
                    toast.show("Template deleted", {
                      action: { label: "Undo", onClick: r },
                    });
                  }}
                >
                  <Trash2 size={16} />
                </IconButton>
              </div>
            </div>
            <ol className="mt-2 space-y-0.5 text-sm text-muted">
              {t.exercises.map((e, i) => (
                <li key={i}>
                  {snap.exercises.get(e.exerciseId)?.name ?? "Unknown"}{" "}
                  <span className="text-faint">
                    {e.targetSets
                      ? `${e.targetSets} × ${e.targetReps ?? "—"}`
                      : ""}
                  </span>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TemplateEditor({
  template,
  onDone,
}: {
  template?: WorkoutTemplate;
  onDone: () => void;
}) {
  const { snap } = useData();
  const [name, setName] = useState(template?.name ?? "");
  const [items, setItems] = useState<TemplateExercise[]>(
    template?.exercises ?? [],
  );
  const [picking, setPicking] = useState(false);
  const toast = useToast();
  const setItem = (i: number, patch: Partial<TemplateExercise>) =>
    setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <Card>
      <CardHeader title={template ? "Edit template" : "New template"} />
      <TextField
        label="Name"
        value={name}
        onChange={setName}
        className="mb-3"
      />
      <ol className="grid gap-2">
        {items.map((it, i) => (
          <li
            key={i}
            className="grid grid-cols-[1fr_auto] gap-2 rounded-xl bg-bg/40 p-3"
          >
            <div>
              <div className="font-medium">
                {snap.exercises.get(it.exerciseId)?.name}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <NumberField
                  label="Sets"
                  decimals={0}
                  min={1}
                  max={20}
                  value={it.targetSets}
                  onChange={(v) => setItem(i, { targetSets: v })}
                />
                <TextField
                  label="Reps"
                  value={it.targetReps}
                  onChange={(v) => setItem(i, { targetReps: v })}
                  placeholder="8–10"
                />
              </div>
            </div>
            <div className="flex flex-col">
              <IconButton
                label="Move up"
                disabled={i === 0}
                onClick={() => setItems(swap(items, i, i - 1))}
              >
                <ArrowUp size={16} />
              </IconButton>
              <IconButton
                label="Move down"
                disabled={i === items.length - 1}
                onClick={() => setItems(swap(items, i, i + 1))}
              >
                <ArrowDown size={16} />
              </IconButton>
              <IconButton
                label="Remove"
                onClick={() => setItems(items.filter((_, j) => j !== i))}
              >
                <Trash2 size={16} />
              </IconButton>
            </div>
          </li>
        ))}
      </ol>
      <Button
        className="mt-3"
        block
        icon={<Plus size={16} />}
        onClick={() => setPicking(true)}
      >
        Add exercise
      </Button>
      <div className="mt-4 flex gap-2">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button
          variant="primary"
          className="flex-1"
          disabled={!name.trim()}
          onClick={async () => {
            await saveTemplate({
              id: template?.id,
              name: name.trim(),
              exercises: items,
            });
            toast.show("Template saved");
            onDone();
          }}
        >
          Save template
        </Button>
      </div>
      <ExercisePicker
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(e) =>
          setItems([
            ...items,
            { exerciseId: e.id, targetSets: 3, targetReps: "8–12" },
          ])
        }
      />
    </Card>
  );
}

const swap = <T,>(arr: T[], a: number, b: number) => {
  const c = [...arr];
  [c[a], c[b]] = [c[b], c[a]];
  return c;
};

// ——— History ———

function HistoryView() {
  const { snap } = useData();
  const s = snap.settings;
  const sessions = [...snap.sessions]
    .filter((x) => x.status !== "in_progress")
    .sort((a, b) => b.localDate.localeCompare(a.localDate));
  const prSessions = useMemo(() => {
    const set = new Set<string>();
    const ids = new Set(
      snap.sessions.flatMap((x) => x.exercises.map((e) => e.exerciseId)),
    );
    for (const id of ids) {
      const h = exerciseHistory(snap.sessions, id, snap.exercises.get(id));
      const f = detectPRs(h);
      h.forEach((e) => isRealPR(f.get(e.sessionId)) && set.add(e.sessionId));
    }
    return set;
  }, [snap]);
  if (!sessions.length)
    return (
      <Card>
        <EmptyState
          icon={<Dumbbell size={24} />}
          title="No workout history yet"
        >
          Complete your first session to begin tracking progressive overload.
        </EmptyState>
      </Card>
    );
  return (
    <ul className="grid gap-2">
      {sessions.map((x) => (
        <li key={x.id} className="min-w-0">
          <Link
            to={`/train/session/${x.id}`}
            className="card flex min-h-16 items-center gap-3 p-3 pl-4 hover:border-line"
          >
            <div className="w-14 shrink-0 text-center">
              <div className="text-[11px] text-faint">
                {formatDate(x.localDate, "weekday").split(" ")[0]}
              </div>
              <div className="display text-xl">
                {formatDate(x.localDate, "day")}
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2 font-medium">
                <span className="truncate">{x.name}</span>
                {prSessions.has(x.id) && (
                  <Badge tone="lime" className="shrink-0">
                    <Trophy size={11} /> PR
                  </Badge>
                )}
                {x.hevyId && <Badge className="shrink-0">Hevy</Badge>}
              </div>
              <div className="text-xs text-faint">
                {x.status === "skipped"
                  ? `Skipped${x.skipReason ? ` — ${x.skipReason}` : ""}`
                  : `${x.exercises.length} exercises, ${fmtMinutes(x.durationMin)}, ${fmtInt(kgToDisplay(sessionVolume(x, snap.exercises), s.units))} ${weightUnit(s.units)}`}
              </div>
            </div>
            <ChevronRight size={16} className="text-faint" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
