import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  Copy,
  History,
  Link2,
  MoreHorizontal,
  Plus,
  Save,
  Timer,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { Badge, Card } from "@/components/cards/Card";
import { Button, IconButton } from "@/components/forms/Button";
import { NumberField, TextField } from "@/components/forms/fields";
import { ConfirmButton } from "@/components/feedback/Confirm";
import { EmptyState } from "@/components/feedback/EmptyState";
import { useToast } from "@/components/feedback/Toast";
import { db } from "@/database/db";
import {
  completeSession,
  deleteSession,
  lastPerformance,
  newSet,
  saveSession,
  templateFromSession,
} from "@/database/repo";
import { useData } from "@/hooks/useData";
import { useSettings } from "@/hooks/useSettings";
import {
  epley1RM,
  exerciseHistory,
  isWorkingSet,
  sessionVolume,
  sessionWorkingSets,
} from "@/calculations/strength";
import { formatDate } from "@/utils/dates";
import { fmtInt, isNum } from "@/utils/format";
import { displayToKg, kgToDisplay, round, weightUnit } from "@/utils/units";
import { uid } from "@/utils/id";
import type {
  Exercise,
  ExerciseSet,
  SessionExercise,
  WorkoutSession,
} from "@/types";
import { ExercisePicker } from "../exercises/ExercisePicker";
import { EQUIPMENT_LABELS } from "../exercises/labels";

export function SessionPage() {
  const { id } = useParams();
  const stored = useLiveQuery(() => db.sessions.get(id ?? ""), [id]);
  if (stored === undefined) return <div className="h-40" />;
  if (!stored)
    return (
      <EmptyState
        title="Workout not found"
        action={
          <Link to="/train" className="text-lime underline">
            Back to Train
          </Link>
        }
      >
        It may have been deleted.
      </EmptyState>
    );
  return <SessionEditor key={stored.id} initial={stored} />;
}

interface Bests {
  weight?: number;
  e1rm?: number;
}

function SessionEditor({ initial }: { initial: WorkoutSession }) {
  const { snap } = useData();
  const settings = useSettings();
  const toast = useToast();
  const nav = useNavigate();
  const [s, setS] = useState<WorkoutSession>(initial);
  const [picking, setPicking] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [finished, setFinished] = useState<WorkoutSession>();
  const [rest, setRest] = useState<{ endsAt: number; total: number }>();
  const [restSec, setRestSec] = useState(90);
  const [saveState, setSaveState] = useState<"saved" | "saving">("saved");
  const live = s.status === "in_progress";
  const exMap = snap.exercises;

  // Autosave (debounced). An in-progress session survives refreshes because every change is persisted.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSaveState("saving");
    const t = setTimeout(() => {
      saveSession(s)
        .then(() => setSaveState("saved"))
        .catch((e) => toast.error(e));
    }, 350);
    return () => clearTimeout(t);
  }, [s, toast]);

  // Best previous performance per exercise (excluding this session) — for live PR highlights.
  const bests = useMemo(() => {
    const m = new Map<string, Bests>();
    const others = snap.sessions.filter(
      (x) => x.id !== s.id && x.localDate <= s.localDate,
    );
    for (const id of new Set(s.exercises.map((e) => e.exerciseId))) {
      const h = exerciseHistory(others, id, exMap.get(id));
      const ws = h.map((x) => x.topWeight).filter(isNum);
      const es = h.map((x) => x.bestE1rm).filter(isNum);
      if (h.length)
        m.set(id, {
          weight: ws.length ? Math.max(...ws) : undefined,
          e1rm: es.length ? Math.max(...es) : undefined,
        });
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    snap.sessions,
    s.id,
    s.localDate,
    s.exercises.map((e) => e.exerciseId).join(),
  ]);

  const update = (fn: (draft: WorkoutSession) => WorkoutSession) =>
    setS((prev) => fn(structuredClone(prev)));
  const updateEx = (
    exId: string,
    fn: (e: SessionExercise) => SessionExercise | null,
  ) =>
    update((d) => ({
      ...d,
      exercises: d.exercises
        .map((e) => (e.id === exId ? fn(e) : e))
        .filter(Boolean) as SessionExercise[],
    }));

  const addExercise = async (ex: Exercise) => {
    const last = await lastPerformance(ex.id, s.localDate, s.id);
    const prev = last?.exercise.sets.filter((x) => !x.isWarmup) ?? [];
    const sets: ExerciseSet[] = (prev.length ? prev : [{} as ExerciseSet]).map(
      (p) => newSet({ id: "", weight: p.weight, reps: p.reps } as ExerciseSet),
    );
    update((d) => ({
      ...d,
      exercises: [...d.exercises, { id: uid("se"), exerciseId: ex.id, sets }],
    }));
  };

  const emptySets = s.exercises.reduce(
    (a, e) => a + e.sets.filter((x) => !isNum(x.reps)).length,
    0,
  );
  const notDone = live
    ? s.exercises.reduce(
        (a, e) => a + e.sets.filter((x) => isNum(x.reps) && !x.done).length,
        0,
      )
    : 0;

  const finish = async () => {
    try {
      await saveSession(s);
      const done = await completeSession(s);
      setFinished(done);
    } catch (e) {
      toast.error(e);
    }
  };

  if (finished)
    return (
      <FinishedView session={finished} bestsBefore={bests} exMap={exMap} />
    );

  return (
    <div className="pb-24">
      <div className="mb-4 flex items-center justify-between gap-2 pt-1">
        <Link
          to="/train"
          className="-ml-2 flex min-h-10 items-center gap-1 rounded-lg px-2 text-sm text-muted hover:text-ink"
        >
          <ChevronLeft size={18} /> Train
        </Link>
        <span
          className="flex items-center gap-1.5 text-xs text-faint"
          aria-live="polite"
        >
          {saveState === "saving" ? (
            "Saving…"
          ) : (
            <>
              <Check size={13} className="text-lime" /> Saved on this device
            </>
          )}
        </span>
      </div>
      <header className="mb-4">
        <input
          aria-label="Workout name"
          className="w-full bg-transparent text-[1.75rem] font-extrabold wide outline-none focus:underline"
          value={s.name}
          onChange={(e) => setS({ ...s, name: e.target.value })}
        />
        <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-muted">
          {live ? (
            <ElapsedTimer start={s.startTime} />
          ) : (
            <Badge tone={s.status === "completed" ? "lime" : "neutral"}>
              {s.status === "completed" ? "Completed" : "Skipped"}
            </Badge>
          )}
          <label className="flex items-center gap-1.5">
            <span className="sr-only">Date</span>
            <input
              type="date"
              className="rounded-lg bg-surface px-2 py-1 text-sm"
              value={s.localDate}
              max={snap.today}
              onChange={(e) =>
                e.target.value && setS({ ...s, localDate: e.target.value })
              }
            />
          </label>
          {!live && (
            <label className="flex items-center gap-1.5">
              Duration
              <input
                type="number"
                inputMode="numeric"
                aria-label="Duration in minutes"
                className="w-16 rounded-lg bg-surface px-2 py-1 text-sm"
                value={s.durationMin ?? ""}
                onChange={(e) =>
                  setS({
                    ...s,
                    durationMin:
                      e.target.value === ""
                        ? undefined
                        : Math.max(0, Number(e.target.value)),
                  })
                }
              />
              min
            </label>
          )}
          <span className="num">
            {fmtInt(kgToDisplay(sessionVolume(s, exMap), settings.units))}{" "}
            {weightUnit(settings.units)} volume, {sessionWorkingSets(s)} sets
          </span>
        </div>
      </header>

      {s.hevyId && (
        <p className="mb-3 rounded-xl bg-raised p-3 text-xs text-muted">
          Imported from Hevy. Edits you make here are replaced if this workout
          changes in Hevy.
        </p>
      )}
      {!s.exercises.length && (
        <Card>
          <EmptyState
            icon={<Plus size={24} />}
            title="No exercises yet"
            action={
              <Button variant="primary" onClick={() => setPicking(true)}>
                Add exercise
              </Button>
            }
          >
            Add your first exercise. Previous results appear right here as you
            log.
          </EmptyState>
        </Card>
      )}

      <ol className="flex flex-col gap-3">
        {s.exercises.map((se, idx) => (
          <li key={se.id}>
            <ExerciseCard
              se={se}
              ex={exMap.get(se.exerciseId)}
              index={idx}
              count={s.exercises.length}
              session={s}
              bests={bests.get(se.exerciseId)}
              supersetNext={
                !!se.supersetGroup &&
                s.exercises[idx + 1]?.supersetGroup === se.supersetGroup
              }
              supersetPrev={
                !!se.supersetGroup &&
                s.exercises[idx - 1]?.supersetGroup === se.supersetGroup
              }
              units={settings.units}
              onChange={(fn) => updateEx(se.id, fn)}
              onMove={(dir) =>
                update((d) => {
                  const ex = [...d.exercises];
                  const j = idx + dir;
                  [ex[idx], ex[j]] = [ex[j], ex[idx]];
                  return { ...d, exercises: ex };
                })
              }
              onSuperset={() =>
                update((d) => {
                  const ex = [...d.exercises];
                  const a = ex[idx];
                  const b = ex[idx + 1];
                  if (!b) return d;
                  if (a.supersetGroup && a.supersetGroup === b.supersetGroup)
                    b.supersetGroup = undefined;
                  else {
                    const g = a.supersetGroup ?? uid("ss");
                    a.supersetGroup = g;
                    b.supersetGroup = g;
                  }
                  return { ...d, exercises: ex };
                })
              }
              onRemove={() => {
                const removed = se;
                update((d) => ({
                  ...d,
                  exercises: d.exercises.filter((e) => e.id !== se.id),
                }));
                toast.show(
                  `${exMap.get(se.exerciseId)?.name ?? "Exercise"} removed`,
                  {
                    action: {
                      label: "Undo",
                      onClick: () =>
                        update((d) => ({
                          ...d,
                          exercises: [
                            ...d.exercises.slice(0, idx),
                            removed,
                            ...d.exercises.slice(idx),
                          ],
                        })),
                    },
                  },
                );
              }}
              onSetDone={() =>
                live &&
                setRest({ endsAt: Date.now() + restSec * 1000, total: restSec })
              }
            />
          </li>
        ))}
      </ol>

      {s.exercises.length > 0 && (
        <Button
          className="mt-3"
          block
          icon={<Plus size={18} />}
          onClick={() => setPicking(true)}
        >
          Add exercise
        </Button>
      )}

      <Card className="mt-4">
        <TextField
          label="Session notes"
          value={s.notes}
          onChange={(notes) => setS({ ...s, notes })}
          multiline
          placeholder="How did it feel?"
        />
        {live && (
          <div className="mt-3 flex items-center gap-2 text-sm text-muted">
            <Timer size={16} /> Rest timer
            {[60, 90, 120, 180].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={restSec === n}
                onClick={() => setRestSec(n)}
                className={`min-h-9 rounded-lg px-2.5 text-xs font-semibold ${restSec === n ? "bg-ink text-bg" : "bg-raised"}`}
              >
                {n < 120 ? `${n}s` : `${n / 60}m`}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={restSec === 0}
              onClick={() => setRestSec(0)}
              className={`min-h-9 rounded-lg px-2.5 text-xs font-semibold ${restSec === 0 ? "bg-ink text-bg" : "bg-raised"}`}
            >
              Off
            </button>
          </div>
        )}
      </Card>

      <div className="mt-4 flex flex-wrap gap-2">
        {live ? (
          <>
            <ConfirmButton
              variant="ghost"
              icon={<Trash2 size={16} />}
              confirmLabel="Discard this workout?"
              onConfirm={async () => {
                const restore = await deleteSession(s.id);
                toast.show("Workout discarded", {
                  action: { label: "Undo", onClick: restore },
                });
                nav("/train");
              }}
            >
              Discard
            </ConfirmButton>
            <Button
              variant="primary"
              className="flex-1"
              size="lg"
              disabled={!s.exercises.length}
              onClick={() =>
                emptySets || notDone ? setConfirmFinish(true) : finish()
              }
            >
              Finish workout
            </Button>
          </>
        ) : (
          <>
            <ConfirmButton
              variant="ghost"
              icon={<Trash2 size={16} />}
              confirmLabel="Delete this session?"
              onConfirm={async () => {
                const restore = await deleteSession(s.id);
                toast.show("Session deleted", {
                  action: { label: "Undo", onClick: restore },
                });
                nav("/train?tab=history");
              }}
            >
              Delete
            </ConfirmButton>
            <SaveAsTemplate session={s} />
            <Button
              variant="primary"
              className="flex-1"
              icon={<Save size={16} />}
              onClick={async () => {
                await saveSession(s);
                toast.show("Changes saved");
                nav(-1);
              }}
            >
              Save changes
            </Button>
          </>
        )}
      </div>

      {confirmFinish && (
        <div
          role="alertdialog"
          aria-labelledby="finish-h"
          className="fixed inset-x-0 bottom-0 z-50 animate-rise border-t border-line bg-raised-2 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl lg:inset-x-auto lg:right-8 lg:bottom-8 lg:max-w-sm lg:rounded-2xl lg:border"
        >
          <h2 id="finish-h" className="font-bold">
            Finish with unfinished sets?
          </h2>
          <p className="mt-1 text-sm text-muted">
            {emptySets
              ? `${emptySets} set${emptySets > 1 ? "s have" : " has"} no reps and will be removed. `
              : ""}
            {notDone
              ? `${notDone} logged set${notDone > 1 ? "s are" : " is"} not ticked — they still count.`
              : ""}
          </p>
          <div className="mt-4 flex gap-2">
            <Button className="flex-1" onClick={() => setConfirmFinish(false)}>
              Keep logging
            </Button>
            <Button variant="primary" className="flex-1" onClick={finish}>
              Finish anyway
            </Button>
          </div>
        </div>
      )}

      {rest && restSec > 0 && (
        <RestTimer
          endsAt={rest.endsAt}
          total={rest.total}
          onAdjust={(d) =>
            setRest({ endsAt: rest.endsAt + d * 1000, total: rest.total + d })
          }
          onClose={() => setRest(undefined)}
        />
      )}

      <ExercisePicker
        open={picking}
        onClose={() => setPicking(false)}
        onPick={addExercise}
      />
    </div>
  );
}

function ElapsedTimer({ start }: { start?: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!start) return null;
  const sec = Math.max(0, Math.floor((now - new Date(start).getTime()) / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const ss = sec % 60;
  return (
    <span
      className="flex items-center gap-1.5 font-semibold text-lime num"
      aria-label="Elapsed time"
    >
      <span className="size-2 animate-pulse-dot rounded-full bg-lime" />
      {h ? `${h}:` : ""}
      {String(m).padStart(h ? 2 : 1, "0")}:{String(ss).padStart(2, "0")}
    </span>
  );
}

function RestTimer({
  endsAt,
  total,
  onAdjust,
  onClose,
}: {
  endsAt: number;
  total: number;
  onAdjust: (d: number) => void;
  onClose: () => void;
}) {
  const [now, setNow] = useState(Date.now());
  const buzzed = useRef(false);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
  useEffect(() => {
    if (left === 0 && !buzzed.current) {
      buzzed.current = true;
      navigator.vibrate?.([200, 100, 200]);
    }
  }, [left]);
  return (
    <div
      role="timer"
      aria-label="Rest timer"
      className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 overflow-hidden lg:bottom-8 rounded-2xl border border-line bg-raised-2 shadow-2xl lg:right-8 lg:left-auto lg:w-80"
    >
      <div
        className="h-1 bg-lime"
        style={{
          width: `${(left / Math.max(1, total)) * 100}%`,
          transition: "width 250ms linear",
        }}
      />
      <div className="flex items-center gap-2 px-3 py-2">
        <Timer size={18} className={left ? "text-cyan" : "text-lime"} />
        <span
          className="display flex-1 text-2xl"
          aria-live={left === 0 ? "assertive" : "off"}
        >
          {left
            ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`
            : "Rest done"}
        </span>
        <Button size="sm" variant="ghost" onClick={() => onAdjust(-15)}>
          −15
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onAdjust(15)}>
          +15
        </Button>
        <IconButton
          label="Close rest timer"
          className="size-9"
          onClick={onClose}
        >
          <X size={16} />
        </IconButton>
      </div>
    </div>
  );
}

function ExerciseCard(p: {
  se: SessionExercise;
  ex?: Exercise;
  index: number;
  count: number;
  session: WorkoutSession;
  bests?: Bests;
  supersetNext: boolean;
  supersetPrev: boolean;
  units: "metric" | "imperial";
  onChange: (fn: (e: SessionExercise) => SessionExercise | null) => void;
  onMove: (dir: -1 | 1) => void;
  onSuperset: () => void;
  onRemove: () => void;
  onSetDone: () => void;
}) {
  const { se, ex, units } = p;
  const [menu, setMenu] = useState(false);
  const [detail, setDetail] = useState(false);
  const last = useLiveQuery(
    () => lastPerformance(se.exerciseId, p.session.localDate, p.session.id),
    [se.exerciseId, p.session.localDate, p.session.id],
  );
  const toD = (kg?: number) =>
    isNum(kg) ? round(kgToDisplay(kg, units), 2) : undefined;
  const fromD = (v?: number) => (isNum(v) ? displayToKg(v, units) : undefined);
  const wu = weightUnit(units);
  const setField = (setId: string, patch: Partial<ExerciseSet>) =>
    p.onChange((e) => ({
      ...e,
      sets: e.sets.map((x) => (x.id === setId ? { ...x, ...patch } : x)),
    }));

  let working = 0;
  return (
    <Card
      className={`${p.supersetPrev ? "-mt-3 rounded-t-none border-t-0" : ""} ${p.supersetNext ? "rounded-b-none" : ""}`}
      as="article"
      aria-label={ex?.name}
    >
      {p.supersetPrev && (
        <div className="-mt-2 mb-2 flex items-center gap-1.5 text-xs font-semibold text-cyan">
          <Link2 size={13} /> Superset
        </div>
      )}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-bold">{ex?.name ?? "Unknown exercise"}</h3>
          <p className="text-xs text-faint">
            {ex ? EQUIPMENT_LABELS[ex.equipment] : ""}
            {ex?.variation ? `, ${ex.variation}` : ""}
            {ex?.unilateral ? ", load per side" : ""}
          </p>
        </div>
        <div className="relative">
          <IconButton
            label={`Options for ${ex?.name}`}
            onClick={() => setMenu((v) => !v)}
            aria-expanded={menu}
          >
            <MoreHorizontal size={18} />
          </IconButton>
          {menu && (
            <div
              role="menu"
              className="absolute top-11 right-0 z-20 w-56 rounded-xl border border-line bg-raised-2 p-1 shadow-xl"
              onClick={() => setMenu(false)}
            >
              <MenuItem
                icon={<ArrowUp size={15} />}
                disabled={p.index === 0}
                onClick={() => p.onMove(-1)}
              >
                Move up
              </MenuItem>
              <MenuItem
                icon={<ArrowDown size={15} />}
                disabled={p.index === p.count - 1}
                onClick={() => p.onMove(1)}
              >
                Move down
              </MenuItem>
              <MenuItem
                icon={<Link2 size={15} />}
                disabled={p.index === p.count - 1}
                onClick={p.onSuperset}
              >
                {p.supersetNext ? "Unlink superset" : "Superset with next"}
              </MenuItem>
              <MenuItem
                icon={<MoreHorizontal size={15} />}
                onClick={() => setDetail((v) => !v)}
              >
                {detail ? "Hide RPE / RIR / notes" : "Show RPE / RIR / notes"}
              </MenuItem>
              <MenuItem icon={<Trash2 size={15} />} onClick={p.onRemove}>
                Remove exercise
              </MenuItem>
            </div>
          )}
        </div>
      </div>

      {last ? (
        <p className="mt-2 flex flex-wrap items-center gap-x-1.5 rounded-lg bg-bg/50 px-2.5 py-1.5 text-xs text-muted">
          <History size={13} className="text-faint" /> Last time (
          {formatDate(last.session.localDate, "day")}):
          <span className="text-ink num">
            {last.exercise.sets
              .filter((x) => !x.isWarmup && isNum(x.reps))
              .map(
                (x) =>
                  `${isNum(x.weight) ? `${toD(x.weight)}${wu}` : "BW"} × ${x.reps}`,
              )
              .join(", ")}
          </span>
        </p>
      ) : (
        <p className="mt-2 text-xs text-faint">
          First time logging this exercise — this session sets your baseline.
        </p>
      )}

      <div className="mt-3" role="table" aria-label={`${ex?.name} sets`}>
        <div
          role="row"
          className="grid grid-cols-[2rem_1fr_1fr_2.75rem] items-center gap-2 px-1 pb-1 text-[11px] font-medium text-faint"
        >
          <span role="columnheader">Set</span>
          <span role="columnheader">{ex?.bodyweight ? `Added ${wu}` : wu}</span>
          <span role="columnheader">Reps</span>
          <span role="columnheader" className="text-center">
            Done
          </span>
        </div>
        {se.sets.map((set, i) => {
          if (!set.isWarmup) working++;
          const e1 = epley1RM(set.weight, set.reps);
          const isPR =
            !set.isWarmup &&
            isWorkingSet(set) &&
            !!p.bests &&
            ((isNum(set.weight) &&
              isNum(p.bests.weight) &&
              set.weight > p.bests.weight) ||
              (isNum(e1) && isNum(p.bests.e1rm) && e1 > p.bests.e1rm + 0.01));
          return (
            <div
              key={set.id}
              role="row"
              className={`rounded-xl ${isPR ? "animate-glow bg-lime/10" : set.done ? "bg-lime/[0.04]" : ""}`}
            >
              <div className="grid grid-cols-[2rem_1fr_1fr_2.75rem] items-center gap-2 px-1 py-1">
                <div role="cell">
                  <button
                    type="button"
                    aria-label={
                      set.isWarmup
                        ? `Set ${i + 1} is a warm-up. Mark as working set`
                        : `Set ${i + 1}. Mark as warm-up`
                    }
                    onClick={() =>
                      setField(set.id, { isWarmup: !set.isWarmup })
                    }
                    className={`flex size-8 items-center justify-center rounded-lg text-xs font-bold ${set.isWarmup ? "bg-amber/15 text-amber" : "bg-raised text-muted"}`}
                  >
                    {set.isWarmup ? "W" : working}
                  </button>
                </div>
                <div role="cell">
                  <NumberField
                    hideLabel
                    label={`Set ${i + 1} weight`}
                    value={toD(set.weight)}
                    onChange={(v) => setField(set.id, { weight: fromD(v) })}
                    decimals={2}
                    max={1000}
                    inputClassName="!min-h-11 !py-1.5 text-center"
                  />
                </div>
                <div role="cell">
                  <NumberField
                    hideLabel
                    label={`Set ${i + 1} reps`}
                    value={set.reps}
                    onChange={(v) => setField(set.id, { reps: v })}
                    decimals={0}
                    max={500}
                    inputClassName="!min-h-11 !py-1.5 text-center"
                  />
                </div>
                <div role="cell">
                  <button
                    type="button"
                    aria-label={`Set ${i + 1} done`}
                    aria-pressed={!!set.done}
                    onClick={() => {
                      setField(set.id, { done: !set.done });
                      if (!set.done) p.onSetDone();
                    }}
                    className={`flex size-11 items-center justify-center rounded-xl transition-colors ${set.done ? "bg-lime text-lime-ink" : "bg-raised text-faint hover:text-ink"}`}
                  >
                    <Check size={18} strokeWidth={3} />
                  </button>
                </div>
              </div>
              {isPR && (
                <div className="flex items-center gap-1 px-2 pb-1 text-xs font-semibold text-lime">
                  <Trophy size={13} /> New personal record
                  {isNum(e1)
                    ? ` — est. 1RM ${round(kgToDisplay(e1, units), 1)} ${wu}`
                    : ""}
                </div>
              )}
              {detail && (
                <div className="grid grid-cols-[1fr_1fr_2fr_2.25rem] gap-2 px-1 pb-2">
                  <NumberField
                    hideLabel
                    label={`Set ${i + 1} RPE`}
                    placeholder="RPE"
                    value={set.rpe}
                    onChange={(v) => setField(set.id, { rpe: v })}
                    decimals={1}
                    min={1}
                    max={10}
                    inputClassName="!min-h-9 !py-1 text-sm"
                  />
                  <NumberField
                    hideLabel
                    label={`Set ${i + 1} RIR`}
                    placeholder="RIR"
                    value={set.rir}
                    onChange={(v) => setField(set.id, { rir: v })}
                    decimals={0}
                    max={10}
                    inputClassName="!min-h-9 !py-1 text-sm"
                  />
                  <input
                    aria-label={`Set ${i + 1} notes`}
                    placeholder="Note"
                    className="field !min-h-9 !py-1 text-sm"
                    value={set.notes ?? ""}
                    onChange={(e) =>
                      setField(set.id, { notes: e.target.value || undefined })
                    }
                  />
                  <IconButton
                    label={`Delete set ${i + 1}`}
                    className="size-9"
                    onClick={() =>
                      p.onChange((e) => ({
                        ...e,
                        sets: e.sets.filter((x) => x.id !== set.id),
                      }))
                    }
                  >
                    <Trash2 size={15} />
                  </IconButton>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-2">
        <Button
          size="sm"
          variant="secondary"
          className="flex-1"
          icon={<Plus size={15} />}
          onClick={() =>
            p.onChange((e) => ({
              ...e,
              sets: [...e.sets, newSet(lastFilled(e.sets))],
            }))
          }
        >
          Add set
        </Button>
        {last && (
          <Button
            size="sm"
            variant="ghost"
            icon={<Copy size={15} />}
            onClick={() =>
              p.onChange((e) => ({
                ...e,
                sets: last.exercise.sets
                  .filter((x) => !x.isWarmup)
                  .map((x) =>
                    newSet({
                      id: "",
                      weight: x.weight,
                      reps: x.reps,
                    } as ExerciseSet),
                  ),
              }))
            }
          >
            Copy last time
          </Button>
        )}
        {se.sets.length > 1 && !detail && (
          <Button
            size="sm"
            variant="ghost"
            aria-label="Remove last set"
            onClick={() =>
              p.onChange((e) => ({ ...e, sets: e.sets.slice(0, -1) }))
            }
          >
            −
          </Button>
        )}
      </div>
    </Card>
  );
}

/** The set to copy for "Add set": the last working set with any value, else the last set. */
function lastFilled(sets: ExerciseSet[]) {
  const filled = sets.filter((x) => isNum(x.weight) || isNum(x.reps));
  return (
    filled.filter((x) => !x.isWarmup).at(-1) ?? filled.at(-1) ?? sets.at(-1)
  );
}

function MenuItem({
  icon,
  children,
  onClick,
  disabled,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm hover:bg-raised disabled:opacity-40"
    >
      {icon}
      {children}
    </button>
  );
}

function SaveAsTemplate({ session }: { session: WorkoutSession }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(session.name);
  const toast = useToast();
  if (!open)
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Save as template
      </Button>
    );
  return (
    <div className="flex w-full gap-2">
      <input
        aria-label="Template name"
        className="field flex-1"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Button
        variant="primary"
        disabled={!name.trim()}
        onClick={async () => {
          await templateFromSession(session, name.trim());
          toast.show(`Template “${name.trim()}” saved`);
          setOpen(false);
        }}
      >
        Save
      </Button>
    </div>
  );
}

function FinishedView({
  session,
  bestsBefore,
  exMap,
}: {
  session: WorkoutSession;
  bestsBefore: Map<string, Bests>;
  exMap: Map<string, Exercise>;
}) {
  const { units } = useSettings();
  const prs = session.exercises
    .map((se) => {
      const b = bestsBefore.get(se.exerciseId);
      if (!b) return undefined;
      const ws = se.sets.filter(isWorkingSet);
      const topW = Math.max(0, ...ws.map((x) => x.weight ?? 0));
      const topE = Math.max(
        0,
        ...ws.map((x) => epley1RM(x.weight, x.reps) ?? 0),
      );
      if (
        (isNum(b.weight) && topW > b.weight) ||
        (isNum(b.e1rm) && topE > b.e1rm + 0.01)
      )
        return { name: exMap.get(se.exerciseId)?.name ?? "", topW, topE };
      return undefined;
    })
    .filter(Boolean) as { name: string; topW: number; topE: number }[];
  return (
    <div className="flex min-h-[70dvh] flex-col items-center justify-center text-center">
      <div className="relative flex size-24 animate-pop items-center justify-center rounded-[2rem] bg-lime text-lime-ink">
        <Check size={48} strokeWidth={3} />
        <span
          aria-hidden
          className="absolute -right-3 -bottom-2 text-3xl font-black text-cyan italic wide"
        >
          //
        </span>
      </div>
      <h1 className="mt-6 display text-4xl">Workout complete</h1>
      <p className="mt-2 text-muted">{session.name}</p>
      <dl className="mt-6 grid w-full max-w-sm grid-cols-3 gap-2">
        <div className="card p-3">
          <dt className="text-xs text-muted">Time</dt>
          <dd className="display text-2xl">
            {fmtInt(session.durationMin)}
            <span className="text-xs font-normal text-faint"> min</span>
          </dd>
        </div>
        <div className="card p-3">
          <dt className="text-xs text-muted">Sets</dt>
          <dd className="display text-2xl">{sessionWorkingSets(session)}</dd>
        </div>
        <div className="card p-3">
          <dt className="text-xs text-muted">Volume</dt>
          <dd className="display text-2xl">
            {fmtInt(kgToDisplay(sessionVolume(session, exMap), units))}
            <span className="text-xs font-normal text-faint">
              {" "}
              {weightUnit(units)}
            </span>
          </dd>
        </div>
      </dl>
      {prs.length > 0 && (
        <div className="mt-5 w-full max-w-sm rounded-2xl border border-lime/40 bg-lime/[0.07] p-4 text-left">
          <h2 className="flex items-center gap-2 font-bold text-lime">
            <Trophy size={18} /> {prs.length} personal record
            {prs.length > 1 ? "s" : ""}
          </h2>
          <ul className="mt-2 space-y-1 text-sm">
            {prs.map((p) => (
              <li key={p.name}>
                {p.name}: {round(kgToDisplay(p.topW, units), 1)}{" "}
                {weightUnit(units)} top set
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-8 flex w-full max-w-sm flex-col gap-2">
        <Link
          to="/train"
          className="flex min-h-12 items-center justify-center rounded-2xl bg-lime font-semibold text-lime-ink"
        >
          Done
        </Link>
        <Link
          to={`/train/session/${session.id}`}
          reloadDocument
          className="flex min-h-11 items-center justify-center rounded-xl text-sm text-muted hover:text-ink"
        >
          Review or edit this session
        </Link>
      </div>
    </div>
  );
}
