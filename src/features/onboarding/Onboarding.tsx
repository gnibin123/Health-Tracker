import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { Logo } from '@/components/layout/Logo';
import { Button } from '@/components/forms/Button';
import { LengthField, NumberField, Segmented, SelectField, TextField, WeightField } from '@/components/forms/fields';
import { ValidityScope, useHasErrors } from '@/components/forms/validity';
import { useToast } from '@/components/feedback/Toast';
import { SUGGESTED_PROFILE, defaultPlan } from '@/database/defaults';
import { savePlan, saveSettings, setWeighIn } from '@/database/repo';
import { ACTIVITY_LABELS, formulaTdee } from '@/calculations/tdee';
import { today } from '@/utils/dates';
import { fmtInt } from '@/utils/format';
import type { ActivityLevel, Phase, PlanDay, Sex, UnitSystem } from '@/types';
import { PLAN_PRESETS } from '../workouts/planPresets';
import { SettingsProvider, useSettings } from '@/hooks/useSettings';

interface Form {
  name?: string;
  units: UnitSystem;
  age?: number;
  heightCm?: number;
  currentKg?: number;
  startKg?: number;
  sex: Sex;
  activity: ActivityLevel;
  goalKg?: number;
  phase: Phase;
  tdeeMode: 'auto' | 'manual';
  maintenance?: number;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  steps?: number;
  workouts?: number;
  cardio?: number;
  rate?: number;
  sleep?: number;
}

const suggested = (): Form => ({
  units: 'metric',
  sex: 'unspecified',
  activity: 'moderate',
  phase: 'cutting',
  tdeeMode: 'auto',
  age: SUGGESTED_PROFILE.age,
  heightCm: SUGGESTED_PROFILE.heightCm,
  currentKg: SUGGESTED_PROFILE.currentWeightKg,
  goalKg: SUGGESTED_PROFILE.goalWeightKg,
  calories: SUGGESTED_PROFILE.calorieTarget,
  protein: SUGGESTED_PROFILE.protein,
  carbs: SUGGESTED_PROFILE.carbs,
  fat: SUGGESTED_PROFILE.fat,
  steps: SUGGESTED_PROFILE.steps,
  workouts: SUGGESTED_PROFILE.weeklyWorkouts,
  cardio: SUGGESTED_PROFILE.weeklyCardioSessions,
  rate: SUGGESTED_PROFILE.targetRatePctPerWeek,
  sleep: SUGGESTED_PROFILE.sleepHours,
});

const STEPS = ['Profile', 'Goals', 'Training week'];

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>(suggested);
  const [planId, setPlanId] = useState('five');
  const [days, setDays] = useState<PlanDay[]>(() => defaultPlan().days);
  const toast = useToast();
  const set = <K extends keyof Form>(k: K) => (v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  const formula = useMemo(() => formulaTdee({ age: f.age, heightCm: f.heightCm, sex: f.sex, activityLevel: f.activity }, f.currentKg), [f.age, f.heightCm, f.sex, f.activity, f.currentKg]);
  const maintenance = f.tdeeMode === 'manual' ? f.maintenance : formula ? Math.round(formula.value / 10) * 10 : undefined;
  const suggestedTarget = maintenance && f.currentKg && f.rate !== undefined ? Math.round((maintenance - (f.currentKg * (f.rate / 100) * 7700) / 7) / 10) * 10 : undefined;

  const finish = async (skip = false) => {
    try {
      await saveSettings({
        onboarded: true,
        name: f.name?.trim() || undefined,
        units: f.units,
        age: f.age,
        heightCm: f.heightCm,
        sex: f.sex,
        activityLevel: f.activity,
        phase: f.phase,
        startingWeightKg: f.startKg ?? f.currentKg,
        goalWeightKg: f.goalKg,
        targetRatePctPerWeek: f.rate,
        maintenanceCalories: f.tdeeMode === 'manual' ? f.maintenance : undefined,
        calorieTarget: f.calories,
        macroTargets: { protein: f.protein, carbs: f.carbs, fat: f.fat },
        activityTargets: { steps: f.steps, weeklyWorkouts: f.workouts, weeklyCardioSessions: f.cardio, sleepHours: f.sleep },
        calc: { tdeeMode: f.tdeeMode === 'manual' && f.maintenance ? 'manual' : 'auto' } as never,
      });
      if (f.currentKg) await setWeighIn(today(), f.currentKg);
      if (!skip || step === 2) await savePlan({ id: 'plan_default', name: PLAN_PRESETS.find((p) => p.id === planId)?.name ?? 'My plan', days });
      toast.show('You’re set up. Welcome to CUT//TRACK');
    } catch (e) {
      toast.error(e);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between">
        <Logo className="text-xl" />
        <button type="button" onClick={() => finish(true)} className="min-h-10 rounded-lg px-3 text-sm text-muted hover:text-ink">
          Skip for now
        </button>
      </div>
      {step === 0 && (
        <div className="mt-8">
          <h1 className="display text-4xl sm:text-5xl">Track smarter. Train stronger. Get leaner.</h1>
          <p className="mt-3 text-muted">Three quick steps. Everything stays on this device, and you can change any of it later.</p>
        </div>
      )}
      <ol className="mt-6 grid grid-cols-3 gap-2" aria-label="Setup progress">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined}>
            <div className={`h-1 rounded-full ${i <= step ? 'bg-lime' : 'bg-raised-2'}`} />
            <span className={`mt-1.5 block text-xs ${i === step ? 'font-semibold text-ink' : 'text-faint'}`}>
              {i + 1}. {s}
            </span>
          </li>
        ))}
      </ol>

      <ValidityScope>
        <div className="mt-6 flex-1">
          {step === 0 && (
            <div className="grid gap-4">
              <p className="rounded-xl bg-raised p-3 text-xs text-muted">Values are suggestions to get you started. Change anything that doesn’t match you, or clear it.</p>
              <TextField label="First name (optional)" value={f.name} onChange={set('name')} />
              <Segmented label="Units" value={f.units} onChange={set('units')} options={[{ value: 'metric', label: 'Metric (kg, cm)' }, { value: 'imperial', label: 'Imperial (lb, in)' }]} />
              <UnitsAware units={f.units}>
                <div className="grid grid-cols-2 gap-3">
                  <NumberField label="Age" unit="yrs" decimals={0} min={13} max={100} value={f.age} onChange={set('age')} />
                  <LengthField label="Height" value={f.heightCm} onChange={set('heightCm')} min={0} />
                  <WeightField label="Current weight" value={f.currentKg} onChange={set('currentKg')} />
                  <WeightField label="Starting weight" value={f.startKg} onChange={set('startKg')} placeholder="Same as current" />
                </div>
              </UnitsAware>
              <Segmented label="Sex (used for the expenditure formula)" value={f.sex} onChange={set('sex')} options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }, { value: 'unspecified', label: 'Not set' }]} />
              <SelectField label="Activity level" value={f.activity} onChange={set('activity')} options={Object.entries(ACTIVITY_LABELS).map(([value, v]) => ({ value: value as ActivityLevel, label: `${v.label} — ${v.hint}` }))} />
            </div>
          )}

          {step === 1 && (
            <UnitsAware units={f.units}>
              <div className="grid gap-4">
                <SelectField label="Current phase" value={f.phase} onChange={set('phase')} options={[{ value: 'cutting', label: 'Cutting — lose fat' }, { value: 'recomposition', label: 'Recomposition — lose fat, build muscle' }, { value: 'maintenance', label: 'Maintenance' }, { value: 'bulking', label: 'Bulking — gain muscle' }]} />
                <div className="grid grid-cols-2 gap-3">
                  <WeightField label="Goal weight" value={f.goalKg} onChange={set('goalKg')} />
                  <NumberField label="Preferred loss rate" unit="%/wk" decimals={2} max={1.5} step={0.05} value={f.rate} onChange={set('rate')} hint="0.5% is steady" />
                </div>
                <div className="rounded-2xl border border-line-soft p-3">
                  <Segmented label="Maintenance calories" value={f.tdeeMode} onChange={set('tdeeMode')} options={[{ value: 'auto', label: 'Estimate for me' }, { value: 'manual', label: 'I know mine' }]} />
                  {f.tdeeMode === 'auto' ? (
                    <p className="mt-3 text-sm text-muted">
                      {formula ? (
                        <>
                          Starting estimate <strong className="text-ink">{fmtInt(maintenance)} kcal/day</strong> (Mifflin-St Jeor × activity). It will be re-calibrated from your real intake and weight trend after 3–4 weeks.
                        </>
                      ) : (
                        'Add age, height and current weight in step 1 to get an estimate.'
                      )}
                    </p>
                  ) : (
                    <NumberField className="mt-3" label="Maintenance" unit="kcal" decimals={0} min={800} max={8000} value={f.maintenance} onChange={set('maintenance')} />
                  )}
                </div>
                <NumberField
                  label="Daily calorie target"
                  unit="kcal"
                  decimals={0}
                  min={800}
                  max={8000}
                  value={f.calories}
                  onChange={set('calories')}
                  hint={suggestedTarget ? <button type="button" className="text-lime underline-offset-2 hover:underline" onClick={() => set('calories')(suggestedTarget)}>Use {fmtInt(suggestedTarget)} for your rate</button> : undefined}
                />
                <div className="grid grid-cols-3 gap-3">
                  <NumberField label="Protein" unit="g" decimals={0} max={500} value={f.protein} onChange={set('protein')} />
                  <NumberField label="Carbs" unit="g" decimals={0} max={1000} value={f.carbs} onChange={set('carbs')} />
                  <NumberField label="Fat" unit="g" decimals={0} max={400} value={f.fat} onChange={set('fat')} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <NumberField label="Daily steps" decimals={0} max={60000} value={f.steps} onChange={set('steps')} />
                  <NumberField label="Sleep target" unit="h" decimals={1} max={14} value={f.sleep} onChange={set('sleep')} />
                  <NumberField label="Strength sessions" unit="/wk" decimals={0} max={14} value={f.workouts} onChange={set('workouts')} />
                  <NumberField label="Cardio sessions" unit="/wk" decimals={0} max={14} value={f.cardio} onChange={set('cardio')} />
                </div>
              </div>
            </UnitsAware>
          )}

          {step === 2 && (
            <div className="grid gap-4">
              <div role="radiogroup" aria-label="Weekly split" className="grid gap-2">
                {PLAN_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={planId === p.id}
                    onClick={() => {
                      setPlanId(p.id);
                      setDays(p.days());
                    }}
                    className={`rounded-2xl border p-4 text-left transition-colors ${planId === p.id ? 'border-lime bg-lime/[0.06]' : 'border-line-soft bg-surface hover:border-line'}`}
                  >
                    <span className="flex items-center justify-between font-semibold">
                      {p.name} {planId === p.id && <Check size={18} className="text-lime" />}
                    </span>
                    <span className="mt-0.5 block text-sm text-muted">{p.description}</span>
                  </button>
                ))}
              </div>
              <div>
                <h2 className="mb-2 text-sm font-semibold">Your week (Monday first — change in Settings)</h2>
                <ol className="grid gap-2">
                  {days.map((d, i) => (
                    <li key={d.id} className="flex items-center gap-2">
                      <span className="w-9 shrink-0 text-xs font-semibold text-faint">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]}</span>
                      <input aria-label={`Day ${i + 1} name`} className="field !min-h-11 flex-1 !py-2 text-sm" value={d.name} onChange={(e) => setDays(days.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                      <select aria-label={`Day ${i + 1} type`} className="field !min-h-11 !w-32 !py-2 text-sm" value={d.kind} onChange={(e) => setDays(days.map((x, j) => (j === i ? { ...x, kind: e.target.value as PlanDay['kind'] } : x)))}>
                        <option value="strength">Strength</option>
                        <option value="cardio">Conditioning</option>
                        <option value="optional">Optional</option>
                        <option value="rest">Rest</option>
                      </select>
                    </li>
                  ))}
                </ol>
                <p className="mt-2 text-xs text-faint">You can attach exercise templates, reorder days and create more plans on the Train screen.</p>
              </div>
            </div>
          )}
        </div>
        <Footer step={step} setStep={setStep} finish={() => finish(false)} />
      </ValidityScope>
    </div>
  );
}

function Footer({ step, setStep, finish }: { step: number; setStep: (n: number) => void; finish: () => void }) {
  const hasErrors = useHasErrors();
  return (
    <div className="sticky bottom-0 mt-8 flex gap-2 bg-bg pt-3 pb-2">
      {step > 0 && <Button variant="secondary" aria-label="Back" icon={<ArrowLeft size={18} />} onClick={() => setStep(step - 1)} />}
      {step < 2 ? (
        <Button variant="primary" size="lg" className="flex-1" disabled={hasErrors} onClick={() => setStep(step + 1)}>
          Continue <ArrowRight size={18} />
        </Button>
      ) : (
        <Button variant="primary" size="lg" className="flex-1" disabled={hasErrors} onClick={finish}>
          Start tracking
        </Button>
      )}
    </div>
  );
}

/** Lets unit-aware fields render with the units chosen in this form before settings are saved. */
function UnitsAware({ units, children }: { units: UnitSystem; children: React.ReactNode }) {
  const s = useSettings();
  return <SettingsProvider settings={{ ...s, units }}>{children}</SettingsProvider>;
}
