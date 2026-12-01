import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Bookmark, Plus } from 'lucide-react';
import { Sheet } from '@/components/feedback/Sheet';
import { Button } from '@/components/forms/Button';
import { DateStepper } from '@/components/forms/DateStepper';
import { LengthField, NumberField, Segmented, SelectField, TextField, WeightField } from '@/components/forms/fields';
import { ValidityScope, useHasErrors } from '@/components/forms/validity';
import { useToast } from '@/components/feedback/Toast';
import { useQuickActions } from '@/components/layout/QuickActions';
import { db } from '@/database/db';
import { addFoodEntry, deleteFoodEntry, logPreset, saveActivity, savePreset, setNutritionMode, setWeighIn, upsertMeasurement } from '@/database/repo';
import { useDay } from '@/hooks/useDay';
import { useSelectedDate } from '@/hooks/useSelectedDate';
import { useSettings } from '@/hooks/useSettings';
import { dayNutrition } from '@/calculations/energy';
import { fmtInt, fmtWeight } from '@/utils/format';
import { displayToKm, distanceUnit, kmToDisplay, round } from '@/utils/units';
import type { ActivitySession, ActivityType, Intensity, LocalDate, Measurement, MeasurementKey, WeighInTime } from '@/types';
import { QuickCheckIn } from './QuickCheckIn';

/** Mounts whichever quick-action sheet is open. */
export function QuickSheets() {
  const { state, close } = useQuickActions();
  return (
    <>
      <QuickCheckIn open={state.kind === 'checkin'} onClose={close} initialDate={state.date} initialStep={state.step} />
      <WeightSheet open={state.kind === 'weight'} onClose={close} initialDate={state.date} />
      <FoodSheet open={state.kind === 'food'} onClose={close} initialDate={state.date} />
      <MeasureSheet open={state.kind === 'measure'} onClose={close} initialDate={state.date} />
      <ActivitySheet open={state.kind === 'activity'} onClose={close} initialDate={state.date} editId={state.id} />
    </>
  );
}

function useSheetDate(open: boolean, initial?: LocalDate): [LocalDate, (d: LocalDate) => void] {
  const [remembered, setRemembered] = useSelectedDate();
  const [date, setDate] = useState(initial ?? remembered);
  useEffect(() => {
    if (open) setDate(initial ?? remembered);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial]);
  return [
    date,
    (d) => {
      setDate(d);
      setRemembered(d);
    },
  ];
}

function SaveBar({ onSave, disabled, label = 'Save' }: { onSave: () => void; disabled?: boolean; label?: string }) {
  const hasErrors = useHasErrors();
  return (
    <Button variant="primary" block size="lg" disabled={disabled || hasErrors} onClick={onSave}>
      {label}
    </Button>
  );
}

// ——— Weight ———

function WeightSheet({ open, onClose, initialDate }: { open: boolean; onClose: () => void; initialDate?: LocalDate }) {
  const [date, setDate] = useSheetDate(open, initialDate);
  return (
    <Sheet open={open} onClose={onClose} title="Log weight">
      {open && (
        <ValidityScope>
          <WeightBody key={date} date={date} setDate={setDate} onDone={onClose} />
        </ValidityScope>
      )}
    </Sheet>
  );
}

function WeightBody({ date, setDate, onDone }: { date: LocalDate; setDate: (d: LocalDate) => void; onDone: () => void }) {
  const day = useDay(date);
  const s = useSettings();
  const toast = useToast();
  const [w, setW] = useState<number>();
  const [time, setTime] = useState<WeighInTime>('morning');
  const [init, setInit] = useState(false);
  useEffect(() => {
    if (day && !init) {
      setW(day.weighIn?.weightKg);
      if (day.weighIn?.timeOfDay) setTime(day.weighIn.timeOfDay);
      setInit(true);
    }
  }, [day, init]);
  const last = useLiveQuery(() => db.weighIns.where('localDate').below(date).last(), [date]);
  const save = async () => {
    try {
      const prev = await setWeighIn(date, w, { timeOfDay: time });
      toast.show(w === undefined ? 'Weigh-in removed' : 'Weight saved', {
        action: { label: 'Undo', onClick: () => setWeighIn(date, prev?.weightKg, prev ? { timeOfDay: prev.timeOfDay } : {}).then(() => undefined) },
      });
      onDone();
    } catch (e) {
      toast.error(e);
    }
  };
  return (
    <div className="grid gap-4">
      <DateStepper value={date} onChange={setDate} />
      <WeightField value={w} onChange={setW} autoFocus stepper inputClassName="text-2xl display !font-bold h-16" hint={last ? `Last: ${fmtWeight(last.weightKg, s.units)}` : undefined} />
      <Segmented
        label="Time of day"
        value={time}
        onChange={setTime}
        options={[
          { value: 'morning', label: 'Morning' },
          { value: 'midday', label: 'Midday' },
          { value: 'evening', label: 'Evening' },
        ]}
      />
      <p className="text-xs text-faint">Daily weight swings of 0.5–1.5 kg from water and food are normal. Your 7-day average is what matters.</p>
      <SaveBar onSave={save} disabled={!init} label={day?.weighIn && w === undefined ? 'Remove weigh-in' : 'Save weight'} />
    </div>
  );
}

// ——— Food ———

export const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];

function FoodSheet({ open, onClose, initialDate }: { open: boolean; onClose: () => void; initialDate?: LocalDate }) {
  const [date, setDate] = useSheetDate(open, initialDate);
  return (
    <Sheet open={open} onClose={onClose} title="Add food">
      {open && (
        <ValidityScope>
          <FoodBody date={date} setDate={setDate} onDone={onClose} />
        </ValidityScope>
      )}
    </Sheet>
  );
}

export function defaultMeal(): string {
  const h = new Date().getHours();
  return h < 11 ? 'Breakfast' : h < 15 ? 'Lunch' : h < 21 ? 'Dinner' : 'Snack';
}

function FoodBody({ date, setDate, onDone }: { date: LocalDate; setDate: (d: LocalDate) => void; onDone: () => void }) {
  const day = useDay(date);
  const toast = useToast();
  const qa = useQuickActions();
  const presets = useLiveQuery(() => db.foodPresets.toArray().then((ps) => ps.sort((a, b) => b.useCount - a.useCount || a.name.localeCompare(b.name))), []);
  const [meal, setMeal] = useState(defaultMeal);
  const [f, setF] = useState<{ foodName?: string; quantity?: string; calories?: number; protein?: number; carbs?: number; fat?: number }>({});
  const [asPreset, setAsPreset] = useState(false);
  const [mult, setMult] = useState<number | undefined>(1);
  const n = day ? dayNutrition(day.log, day.food) : undefined;
  const totalsMode = n?.mode === 'totals' && n.source === 'totals';

  const ensureMealsMode = async () => {
    if (!totalsMode && day?.log?.nutritionMode !== 'meals') await setNutritionMode(date, 'meals');
  };

  const addManual = async () => {
    if (!f.foodName?.trim()) return;
    try {
      const e = await addFoodEntry({ localDate: date, mealName: meal, foodName: f.foodName.trim(), quantity: f.quantity, calories: f.calories, protein: f.protein, carbs: f.carbs, fat: f.fat });
      await ensureMealsMode();
      if (asPreset) await savePreset({ name: f.foodName.trim(), kind: 'food', items: [{ foodName: f.foodName.trim(), quantity: f.quantity, calories: f.calories, protein: f.protein, carbs: f.carbs, fat: f.fat }] });
      toast.show(`${e.foodName} added to ${meal}`, { action: { label: 'Undo', onClick: async () => void (await deleteFoodEntry(e.id)) } });
      setF({});
      setAsPreset(false);
    } catch (err) {
      toast.error(err);
    }
  };

  return (
    <div className="grid gap-4">
      <DateStepper value={date} onChange={setDate} />
      {totalsMode && (
        <div className="rounded-2xl bg-amber/10 p-3 text-sm text-amber">
          This day uses daily totals ({fmtInt(n?.calories)} kcal). Meal entries are saved but won't count until you switch.
          <Button size="sm" variant="secondary" className="mt-2" onClick={() => setNutritionMode(date, 'meals')}>
            Count meals for this day
          </Button>
        </div>
      )}
      <Segmented label="Meal" value={meal} onChange={setMeal} options={MEALS.map((m) => ({ value: m, label: m }))} />

      {presets && presets.length > 0 && (
        <section aria-labelledby="presets-h">
          <div className="mb-2 flex items-center justify-between">
            <h3 id="presets-h" className="text-sm font-semibold">
              Saved foods & meals
            </h3>
            <div className="w-28">
              <NumberField label="Servings" hideLabel value={mult} onChange={setMult} decimals={2} min={0.25} max={20} unit="×" inputClassName="!min-h-9 !text-sm !py-1" />
            </div>
          </div>
          <ul className="grid gap-1.5">
            {presets.slice(0, 8).map((p) => {
              const kcal = p.items.reduce((a, i) => a + (i.calories ?? 0), 0);
              const prot = p.items.reduce((a, i) => a + (i.protein ?? 0), 0);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const ids = await logPreset(date, meal, p, mult ?? 1);
                        if (totalsMode) toast.show(`${p.name} saved — switch the day to meals to count it`, { tone: 'info' });
                        else toast.show(`${p.name} added`, { action: { label: 'Undo', onClick: async () => void (await db.foodEntries.bulkDelete(ids)) } });
                      } catch (e) {
                        toast.error(e);
                      }
                    }}
                    className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl bg-raised px-3 text-left hover:bg-raised-2"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{p.name}</span>
                      <span className="block text-xs text-faint">
                        {p.kind === 'meal' ? `${p.items.length} items` : p.items[0]?.quantity}
                        {p.isExample ? ' — example values, edit to match your label' : ''}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-xs text-muted num">
                      {fmtInt(kcal * (mult ?? 1))} kcal
                      <br />
                      {fmtInt(prot * (mult ?? 1))} g P
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="custom-h" className="grid gap-3 rounded-2xl border border-line-soft p-3">
        <h3 id="custom-h" className="text-sm font-semibold">
          Custom food
        </h3>
        <div className="grid grid-cols-[1fr_7rem] gap-2">
          <TextField label="Food" value={f.foodName} onChange={(v) => setF({ ...f, foodName: v })} placeholder="e.g. Rice bowl" />
          <TextField label="Quantity" value={f.quantity} onChange={(v) => setF({ ...f, quantity: v })} placeholder="200 g" />
        </div>
        <div className="grid grid-cols-4 gap-2">
          <NumberField label="kcal" decimals={0} max={10000} value={f.calories} onChange={(v) => setF({ ...f, calories: v })} />
          <NumberField label="Protein" decimals={1} max={500} value={f.protein} onChange={(v) => setF({ ...f, protein: v })} />
          <NumberField label="Carbs" decimals={1} max={1000} value={f.carbs} onChange={(v) => setF({ ...f, carbs: v })} />
          <NumberField label="Fat" decimals={1} max={500} value={f.fat} onChange={(v) => setF({ ...f, fat: v })} />
        </div>
        <label className="flex min-h-10 items-center gap-2 text-sm text-muted">
          <input type="checkbox" className="size-5 accent-lime" checked={asPreset} onChange={(e) => setAsPreset(e.target.checked)} />
          <Bookmark size={15} /> Save to my foods
        </label>
        <AddButton disabled={!f.foodName?.trim()} onClick={addManual} />
      </section>

      {day && day.food.length > 0 && (
        <p className="text-center text-xs text-faint">
          {day.food.length} items logged for this day ({fmtInt(day.food.reduce((a, e) => a + (e.calories ?? 0), 0))} kcal)
        </p>
      )}
      <div className="flex gap-2">
        <Button
          variant="ghost"
          className="flex-1"
          onClick={() => {
            onDone();
            qa.open('checkin', { date, step: 1 });
          }}
        >
          Enter daily totals
        </Button>
        <Button variant="secondary" className="flex-1" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}

function AddButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  const hasErrors = useHasErrors();
  return (
    <Button variant="primary" icon={<Plus size={18} />} disabled={disabled || hasErrors} onClick={onClick}>
      Add food
    </Button>
  );
}

// ——— Measurements ———

export const MEASURE_LABELS: Record<MeasurementKey, string> = {
  waist: 'Waist',
  chest: 'Chest',
  arms: 'Arms',
  forearms: 'Forearms',
  hips: 'Hips',
  thighs: 'Thighs',
  calves: 'Calves',
};

function MeasureSheet({ open, onClose, initialDate }: { open: boolean; onClose: () => void; initialDate?: LocalDate }) {
  const [date, setDate] = useSheetDate(open, initialDate);
  return (
    <Sheet open={open} onClose={onClose} title="Measurements">
      {open && (
        <ValidityScope>
          <MeasureBody key={date} date={date} setDate={setDate} onDone={onClose} />
        </ValidityScope>
      )}
    </Sheet>
  );
}

export function MeasureBody({ date, setDate, onDone }: { date: LocalDate; setDate: (d: LocalDate) => void; onDone: () => void }) {
  const day = useDay(date);
  const s = useSettings();
  const toast = useToast();
  const [m, setM] = useState<Partial<Measurement>>({});
  const [init, setInit] = useState(false);
  useEffect(() => {
    if (day && !init) {
      setM(day.measurement ?? {});
      setInit(true);
    }
  }, [day, init]);
  const save = async () => {
    try {
      const patch: Partial<Measurement> = { bodyFatPct: m.bodyFatPct, custom: m.custom };
      (Object.keys(MEASURE_LABELS) as MeasurementKey[]).forEach((k) => (patch[k] = m[k]));
      const prev = await upsertMeasurement(date, patch);
      toast.show('Measurements saved', {
        action: {
          label: 'Undo',
          onClick: async () => {
            const restore: Partial<Measurement> = { bodyFatPct: prev?.bodyFatPct, custom: prev?.custom ?? {} };
            (Object.keys(MEASURE_LABELS) as MeasurementKey[]).forEach((k) => (restore[k] = prev?.[k]));
            await upsertMeasurement(date, restore);
          },
        },
      });
      onDone();
    } catch (e) {
      toast.error(e);
    }
  };
  return (
    <div className="grid gap-4">
      <DateStepper value={date} onChange={setDate} />
      <div className="grid grid-cols-2 gap-3">
        {(Object.keys(MEASURE_LABELS) as MeasurementKey[]).map((k) => (
          <LengthField key={k} label={MEASURE_LABELS[k]} value={m[k]} onChange={(v) => setM((p) => ({ ...p, [k]: v }))} />
        ))}
        <NumberField label="Body fat" unit="%" max={70} min={2} value={m.bodyFatPct} onChange={(v) => setM((p) => ({ ...p, bodyFatPct: v }))} />
        {s.display.measurementFields.map((name) => (
          <LengthField key={name} label={name} value={m.custom?.[name]} onChange={(v) => setM((p) => ({ ...p, custom: { ...(p.custom ?? {}), [name]: v as number } }))} />
        ))}
      </div>
      <p className="text-xs text-faint">Measure at the same time of day, relaxed, with the tape level. Leave anything you didn't measure empty. Add custom sites in Settings.</p>
      <SaveBar onSave={save} disabled={!init} label="Save measurements" />
    </div>
  );
}

// ——— Activity ———

export const ACTIVITY_LABELS: Record<ActivityType, string> = {
  walking: 'Walking',
  running: 'Running',
  cycling: 'Cycling',
  badminton: 'Badminton',
  swimming: 'Swimming',
  hiit: 'HIIT',
  incline_walking: 'Incline walking',
  other: 'Other',
};

function ActivitySheet({ open, onClose, initialDate, editId }: { open: boolean; onClose: () => void; initialDate?: LocalDate; editId?: string }) {
  const [date, setDate] = useSheetDate(open, initialDate);
  const existing = useLiveQuery(async () => (editId ? db.activities.get(editId) : undefined), [editId]);
  return (
    <Sheet open={open} onClose={onClose} title={editId ? 'Edit activity' : 'Log activity'}>
      {open && (!editId || existing) && (
        <ValidityScope>
          <ActivityBody key={editId ?? 'new'} date={date} setDate={setDate} onDone={onClose} existing={existing} />
        </ValidityScope>
      )}
    </Sheet>
  );
}

function ActivityBody({ date, setDate, onDone, existing }: { date: LocalDate; setDate: (d: LocalDate) => void; onDone: () => void; existing?: ActivitySession }) {
  const s = useSettings();
  const toast = useToast();
  const [a, setA] = useState<{ type: ActivityType; customType?: string; durationMin?: number; distance?: number; intensity?: Intensity; calories?: number; notes?: string }>(() =>
    existing
      ? { type: existing.type, customType: existing.customType, durationMin: existing.durationMin, distance: existing.distanceKm === undefined ? undefined : round(kmToDisplay(existing.distanceKm, s.units), 2), intensity: existing.intensity, calories: existing.calories, notes: existing.notes }
      : { type: 'walking', intensity: 'moderate' },
  );
  useEffect(() => {
    if (existing && existing.localDate !== date) setDate(existing.localDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing]);
  const save = async () => {
    try {
      await saveActivity({
        id: existing?.id,
        localDate: date,
        type: a.type,
        customType: a.type === 'other' ? a.customType : undefined,
        durationMin: a.durationMin,
        distanceKm: a.distance === undefined ? undefined : displayToKm(a.distance, s.units),
        intensity: a.intensity,
        calories: a.calories,
        notes: a.notes,
      });
      toast.show(`${a.type === 'other' && a.customType ? a.customType : ACTIVITY_LABELS[a.type]} ${existing ? 'updated' : 'logged'}`);
      onDone();
    } catch (e) {
      toast.error(e);
    }
  };
  return (
    <div className="grid gap-4">
      <DateStepper value={date} onChange={setDate} />
      <SelectField label="Activity" value={a.type} onChange={(v) => setA({ ...a, type: v })} options={Object.entries(ACTIVITY_LABELS).map(([value, label]) => ({ value: value as ActivityType, label }))} />
      {a.type === 'other' && <TextField label="Activity name" value={a.customType} onChange={(v) => setA({ ...a, customType: v })} />}
      <div className="grid grid-cols-2 gap-3">
        <NumberField label="Duration" unit="min" decimals={0} max={1440} value={a.durationMin} onChange={(v) => setA({ ...a, durationMin: v })} autoFocus />
        <NumberField label="Distance" unit={distanceUnit(s.units)} decimals={2} max={500} value={a.distance === undefined ? undefined : round(a.distance, 2)} onChange={(v) => setA({ ...a, distance: v })} />
      </div>
      <Segmented label="Intensity" value={a.intensity} onChange={(v) => setA({ ...a, intensity: v })} options={[{ value: 'easy', label: 'Easy' }, { value: 'moderate', label: 'Moderate' }, { value: 'hard', label: 'Hard' }]} />
      <NumberField
        label="Calories (optional)"
        unit="kcal"
        decimals={0}
        max={5000}
        value={a.calories}
        onChange={(v) => setA({ ...a, calories: v })}
        hint={s.calc.exerciseCalorieMode === 'included' ? 'Shown only — not added to expenditure' : 'Added to expenditure'}
      />
      <TextField label="Notes" value={a.notes} onChange={(v) => setA({ ...a, notes: v })} />
      <SaveBar onSave={save} disabled={a.durationMin === undefined && a.distance === undefined} label={existing ? 'Save changes' : 'Save activity'} />
    </div>
  );
}

export const kmDisplay = kmToDisplay;
