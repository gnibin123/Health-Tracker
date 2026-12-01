import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, CircleDot, RotateCcw } from 'lucide-react';
import { Sheet } from '@/components/feedback/Sheet';
import { Button } from '@/components/forms/Button';
import { DateStepper } from '@/components/forms/DateStepper';
import { NumberField, LengthField, Rating, WeightField } from '@/components/forms/fields';
import { ValidityScope, useHasErrors } from '@/components/forms/validity';
import { useToast } from '@/components/feedback/Toast';
import { useSettings } from '@/hooks/useSettings';
import { useDay } from '@/hooks/useDay';
import { useSelectedDate } from '@/hooks/useSelectedDate';
import { restoreDailyLog, setWeighIn, upsertDailyLog, upsertMeasurement } from '@/database/repo';
import { db } from '@/database/db';
import { dayNutrition } from '@/calculations/energy';
import { clearDraft, loadDraft, saveDraft } from '@/services/drafts';
import { fmtInt, fmtWeight } from '@/utils/format';
import type { LocalDate } from '@/types';

interface Values {
  weight?: number;
  waist?: number;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  steps?: number;
  sleepHours?: number;
  energy?: number;
}

const KEYS: (keyof Values)[] = ['weight', 'waist', 'calories', 'protein', 'carbs', 'fat', 'steps', 'sleepHours', 'energy'];
const same = (a: Values, b: Values) => KEYS.every((k) => a[k] === b[k]);
const STEPS = ['Body', 'Nutrition', 'Lifestyle'] as const;

export function QuickCheckIn({ open, onClose, initialDate, initialStep = 0 }: { open: boolean; onClose: () => void; initialDate?: LocalDate; initialStep?: number }) {
  const [rememberedDate, setRememberedDate] = useSelectedDate();
  const [date, setDate] = useState(initialDate ?? rememberedDate);
  useEffect(() => {
    if (open) setDate(initialDate ?? rememberedDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialDate]);
  return (
    <Sheet open={open} onClose={onClose} title="Daily check-in">
      {open && (
        <ValidityScope>
          <CheckInBody
            key={date}
            date={date}
            setDate={(d) => {
              setDate(d);
              setRememberedDate(d);
            }}
            initialStep={initialStep}
            onDone={onClose}
          />
        </ValidityScope>
      )}
    </Sheet>
  );
}

function CheckInBody({ date, setDate, initialStep, onDone }: { date: LocalDate; setDate: (d: LocalDate) => void; initialStep: number; onDone: () => void }) {
  const s = useSettings();
  const day = useDay(date);
  const toast = useToast();
  const hasErrors = useHasErrors();
  const [step, setStep] = useState(initialStep);
  const [values, setValues] = useState<Values>({});
  const [saved, setSaved] = useState<Values>({});
  const [draftRestored, setDraftRestored] = useState(false);
  const [forceTotals, setForceTotals] = useState(false);
  const [saving, setSaving] = useState(false);
  const loaded = useRef(false);
  const draftKey = `checkin:${date}`;

  const nutrition = day ? dayNutrition(day.log, day.food) : undefined;
  const mealsMode = nutrition?.mode === 'meals' && !forceTotals;

  // Load stored values once per date, then apply any unsaved draft on top.
  useEffect(() => {
    if (!day || loaded.current) return;
    loaded.current = true;
    const stored: Values = {
      weight: day.weighIn?.weightKg,
      waist: day.measurement?.waist,
      calories: day.log?.calories,
      protein: day.log?.protein,
      carbs: day.log?.carbs,
      fat: day.log?.fat,
      steps: day.log?.steps,
      sleepHours: day.log?.sleepHours,
      energy: day.log?.energy,
    };
    setSaved(stored);
    const draft = loadDraft<Values>(draftKey);
    if (draft && !same(draft, stored)) {
      setValues(draft);
      setDraftRestored(true);
    } else setValues(stored);
  }, [day, draftKey]);

  const dirty = loaded.current && !same(values, saved);
  useEffect(() => {
    if (!loaded.current) return;
    if (dirty) saveDraft(draftKey, values);
    else clearDraft(draftKey);
  }, [values, dirty, draftKey]);

  const set = <K extends keyof Values>(k: K) => (v: Values[K]) => setValues((p) => ({ ...p, [k]: v }));

  const save = async () => {
    setSaving(true);
    try {
      const prevLog = await db.dailyLogs.get(date);
      const prevW = await setWeighIn(date, values.weight);
      const prevM = await upsertMeasurement(date, { waist: values.waist });
      const nutritionPatch = mealsMode
        ? {}
        : {
            calories: values.calories,
            protein: values.protein,
            carbs: values.carbs,
            fat: values.fat,
            ...(forceTotals || [values.calories, values.protein, values.carbs, values.fat].some((v) => v !== undefined) ? { nutritionMode: 'totals' as const } : {}),
          };
      await upsertDailyLog(date, { ...nutritionPatch, steps: values.steps, sleepHours: values.sleepHours, energy: values.energy });
      clearDraft(draftKey);
      setSaved(values);
      toast.show('Check-in saved', {
        action: {
          label: 'Undo',
          onClick: async () => {
            await restoreDailyLog(date, prevLog);
            await setWeighIn(date, prevW?.weightKg, prevW ? { timeOfDay: prevW.timeOfDay, notes: prevW.notes } : {});
            await upsertMeasurement(date, { waist: prevM?.waist });
            toast.show('Check-in restored', { tone: 'info' });
          },
        },
      });
      onDone();
    } catch (e) {
      toast.error(e);
    } finally {
      setSaving(false);
    }
  };

  const status = useMemo(() => {
    if (!loaded.current) return { text: 'Loading…', cls: 'text-faint' };
    if (dirty) return { text: draftRestored ? 'Unsaved draft restored' : 'Unsaved changes', cls: 'text-amber' };
    if (KEYS.some((k) => saved[k] !== undefined)) return { text: 'Saved', cls: 'text-lime' };
    return { text: 'Nothing logged yet', cls: 'text-faint' };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, draftRestored, saved, values]);

  if (!day) return <div className="h-64" />;

  return (
    <div className="flex flex-col gap-4">
      <DateStepper value={date} onChange={setDate} />

      <div className="flex items-center justify-between">
        <ol className="flex gap-1" aria-label="Check-in steps">
          {STEPS.map((label, i) => (
            <li key={label}>
              <button type="button" aria-current={step === i ? 'step' : undefined} onClick={() => setStep(i)} className={`min-h-9 rounded-full px-3 text-sm font-medium ${step === i ? 'bg-ink text-bg' : 'text-muted hover:text-ink'}`}>
                {i + 1}. {label}
              </button>
            </li>
          ))}
        </ol>
        <span className={`flex items-center gap-1 text-xs ${status.cls}`} aria-live="polite">
          {status.text === 'Saved' ? <Check size={13} /> : <CircleDot size={12} />}
          {status.text}
        </span>
      </div>
      {draftRestored && dirty && (
        <button type="button" className="-mt-2 flex items-center gap-1 self-start text-xs text-muted underline underline-offset-2 hover:text-ink" onClick={() => { setValues(saved); setDraftRestored(false); }}>
          <RotateCcw size={12} /> Discard draft
        </button>
      )}

      {step === 0 && (
        <div className="grid gap-4">
          <WeightField label="Weight" value={values.weight} onChange={set('weight')} autoFocus stepper hint={s.goalWeightKg ? `Goal ${fmtWeight(s.goalWeightKg, s.units)}` : undefined} />
          <LengthField label="Waist (optional)" value={values.waist} onChange={set('waist')} />
        </div>
      )}

      {step === 1 && (
        <div className="grid gap-4">
          {mealsMode ? (
            <div className="rounded-2xl bg-raised p-4 text-sm">
              <p className="font-medium">This day uses meal logging.</p>
              <p className="mt-1 text-muted">
                {nutrition?.mealCount} items: {fmtInt(nutrition?.calories)} kcal, {fmtInt(nutrition?.protein)} g protein. Add foods on the Nutrition screen, or switch this day to daily totals.
              </p>
              <Button size="sm" className="mt-3" onClick={() => setForceTotals(true)}>
                Use daily totals instead
              </Button>
            </div>
          ) : (
            <>
              {forceTotals && <p className="rounded-xl bg-amber/10 p-3 text-xs text-amber">Saving switches this day to daily totals. Your meal entries are kept but no longer counted.</p>}
              <NumberField label="Calories" unit="kcal" decimals={0} max={15000} value={values.calories} onChange={set('calories')} autoFocus hint={s.calorieTarget ? `Target ${fmtInt(s.calorieTarget)}` : undefined} />
              <div className="grid grid-cols-3 gap-3">
                <NumberField label="Protein" unit="g" decimals={0} max={1000} value={values.protein} onChange={set('protein')} hint={s.macroTargets.protein ? `/${s.macroTargets.protein}` : undefined} />
                <NumberField label="Carbs" unit="g" decimals={0} max={2000} value={values.carbs} onChange={set('carbs')} hint={s.macroTargets.carbs ? `/${s.macroTargets.carbs}` : undefined} />
                <NumberField label="Fat" unit="g" decimals={0} max={800} value={values.fat} onChange={set('fat')} hint={s.macroTargets.fat ? `/${s.macroTargets.fat}` : undefined} />
              </div>
            </>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="grid gap-4">
          <NumberField label="Steps" decimals={0} max={150000} value={values.steps} onChange={set('steps')} autoFocus hint={s.activityTargets.steps ? `Target ${fmtInt(s.activityTargets.steps)}` : undefined} />
          <NumberField label="Sleep" unit="hours" decimals={1} max={24} step={0.25} stepper value={values.sleepHours} onChange={set('sleepHours')} />
          <Rating label="Energy" value={values.energy} onChange={set('energy')} />
        </div>
      )}

      <div className="sticky bottom-0 -mx-5 mt-2 flex gap-2 border-t border-line-soft bg-surface px-5 pt-3 pb-[calc(0.25rem+env(safe-area-inset-bottom))]">
        {step > 0 && <Button variant="ghost" aria-label="Previous step" icon={<ChevronLeft size={18} />} onClick={() => setStep(step - 1)} />}
        {step < STEPS.length - 1 && (
          <Button variant="secondary" className="flex-1" onClick={() => setStep(step + 1)}>
            Next <ChevronRight size={16} />
          </Button>
        )}
        <Button variant="primary" className="flex-1" disabled={hasErrors || saving || !dirty} onClick={save}>
          {step < STEPS.length - 1 ? 'Save now' : 'Save check-in'}
        </Button>
      </div>
    </div>
  );
}
