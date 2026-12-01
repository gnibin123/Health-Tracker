import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, CircleDot, ClipboardCopy, Footprints, ListChecks, Moon, Plus, RotateCcw, Ruler, Salad, Save, Scale, Sparkles } from 'lucide-react';
import { BackLink, Card, CardHeader, PageHeader } from '@/components/cards/Card';
import { Button } from '@/components/forms/Button';
import { DateStepper } from '@/components/forms/DateStepper';
import { Chips, LengthField, NumberField, Rating, TextField, Toggle, WeightField } from '@/components/forms/fields';
import { ValidityScope, useHasErrors } from '@/components/forms/validity';
import { useToast } from '@/components/feedback/Toast';
import { useQuickActions } from '@/components/layout/QuickActions';
import { db } from '@/database/db';
import { restoreDailyLog, setWeighIn, upsertDailyLog, upsertMeasurement } from '@/database/repo';
import { useDay } from '@/hooks/useDay';
import { useSettings } from '@/hooks/useSettings';
import { useToday } from '@/hooks/useToday';
import { dayNutrition } from '@/calculations/energy';
import { clearDraft, loadDraft, saveDraft } from '@/services/drafts';
import { addDays, isLocalDate } from '@/utils/dates';
import { fmtInt } from '@/utils/format';
import { displayToKm, distanceUnit, kmToDisplay, round } from '@/utils/units';
import type { DailyLog, LocalDate, Measurement } from '@/types';
import { ACTIVITY_LABELS } from '../checkin/QuickSheets';

type LogFields = Omit<DailyLog, 'localDate' | 'updatedAt' | 'nutritionMode'>;
interface Form {
  weight?: number;
  m: Partial<Pick<Measurement, 'waist' | 'chest' | 'arms' | 'thighs' | 'hips' | 'bodyFatPct'>>;
  log: LogFields;
}

const norm = (f: Form) => JSON.stringify(f, (_, v) => (v === '' ? undefined : v));

export function DailyLogPage() {
  const { date: param } = useParams();
  const today = useToday();
  const nav = useNavigate();
  const date = param && isLocalDate(param) && param <= today ? param : today;
  return (
    <div>
      <PageHeader back={<BackLink to="/more" label="More" />} title="Daily log" sub="Everything for one day. Leave anything you didn't track empty." />
      <DateStepper value={date} onChange={(d) => nav(`/log/${d}`, { replace: true })} className="mb-4" />
      <ValidityScope>
        <LogForm key={date} date={date} />
      </ValidityScope>
    </div>
  );
}

function LogForm({ date }: { date: LocalDate }) {
  const s = useSettings();
  const day = useDay(date);
  const toast = useToast();
  const qa = useQuickActions();
  const hidden = new Set(s.display.hiddenMetrics);
  const show = (k: string) => !hidden.has(k);
  const yesterday = useLiveQuery(() => db.dailyLogs.get(addDays(date, -1)), [date]);
  const [f, setF] = useState<Form>();
  const [saved, setSaved] = useState<Form>();
  const [restored, setRestored] = useState(false);
  const draftKey = `log:${date}`;
  const init = useRef(false);

  useEffect(() => {
    if (!day || init.current) return;
    init.current = true;
    const { localDate: _a, updatedAt: _b, nutritionMode: _c, ...log } = day.log ?? ({} as DailyLog);
    void _a, _b, _c;
    const m = day.measurement;
    const stored: Form = { weight: day.weighIn?.weightKg, m: { waist: m?.waist, chest: m?.chest, arms: m?.arms, thighs: m?.thighs, hips: m?.hips, bodyFatPct: m?.bodyFatPct }, log };
    setSaved(stored);
    const draft = loadDraft<Form>(draftKey);
    if (draft && norm(draft) !== norm(stored)) {
      setF(draft);
      setRestored(true);
    } else setF(stored);
  }, [day, draftKey]);

  const dirty = !!f && !!saved && norm(f) !== norm(saved);
  useEffect(() => {
    if (!f) return;
    if (dirty) saveDraft(draftKey, f);
    else clearDraft(draftKey);
  }, [f, dirty, draftKey]);

  const nutrition = useMemo(() => (day ? dayNutrition(day.log, day.food) : undefined), [day]);
  if (!f || !day) return <div className="h-40" />;

  const L = <K extends keyof LogFields>(k: K) => (v: LogFields[K]) => setF({ ...f, log: { ...f.log, [k]: v } });
  const M = (k: keyof Form['m']) => (v?: number) => setF({ ...f, m: { ...f.m, [k]: v } });
  const supps = f.log.supplements ?? [];

  const save = async () => {
    try {
      const prevLog = await db.dailyLogs.get(date);
      const prevW = await setWeighIn(date, f.weight);
      const prevM = await upsertMeasurement(date, f.m);
      const patch: Partial<DailyLog> = {};
      const keys: (keyof LogFields)[] = ['calories', 'protein', 'carbs', 'fat', 'fiber', 'waterL', 'steps', 'walkingKm', 'activeCalories', 'sleepHours', 'sleepQuality', 'energy', 'soreness', 'stress', 'restingHr', 'hrv', 'supplements', 'alcoholUnits', 'cheatMeal', 'notes'];
      for (const k of keys) (patch as Record<string, unknown>)[k] = f.log[k] === '' ? undefined : f.log[k];
      if (nutrition?.mode === 'meals') {
        delete patch.calories;
        delete patch.protein;
        delete patch.carbs;
        delete patch.fat;
      } else if ([f.log.calories, f.log.protein, f.log.carbs, f.log.fat].some((v) => v !== undefined)) patch.nutritionMode = 'totals';
      if (Array.isArray(patch.supplements) && !patch.supplements.length) patch.supplements = undefined;
      if (!patch.cheatMeal) patch.cheatMeal = undefined;
      await upsertDailyLog(date, patch);
      clearDraft(draftKey);
      setSaved(f);
      setRestored(false);
      toast.show('Daily log saved', {
        action: {
          label: 'Undo',
          onClick: async () => {
            await restoreDailyLog(date, prevLog);
            await setWeighIn(date, prevW?.weightKg);
            await upsertMeasurement(date, { waist: prevM?.waist, chest: prevM?.chest, arms: prevM?.arms, thighs: prevM?.thighs, hips: prevM?.hips, bodyFatPct: prevM?.bodyFatPct });
            init.current = false;
          },
        },
      });
    } catch (e) {
      toast.error(e);
    }
  };

  return (
    <div className="grid gap-4 pb-28 lg:grid-cols-2">
      <div className="flex items-center justify-between lg:col-span-2" aria-live="polite">
        <span className={`flex items-center gap-1.5 text-sm ${dirty ? 'text-amber' : 'text-lime'}`}>
          {dirty ? <CircleDot size={14} /> : <Check size={14} />}
          {dirty ? (restored ? 'Unsaved draft restored' : 'Unsaved changes') : 'All changes saved'}
        </span>
        {restored && dirty && (
          <button type="button" className="flex items-center gap-1 text-xs text-muted underline" onClick={() => { setF(saved); setRestored(false); }}>
            <RotateCcw size={12} /> Discard draft
          </button>
        )}
      </div>

      <Card aria-labelledby="body-h">
        <CardHeader id="body-h" title="Body" icon={<Scale size={16} />} />
        <div className="grid grid-cols-2 gap-3">
          <WeightField className="col-span-2" value={f.weight} onChange={(v) => setF({ ...f, weight: v })} stepper />
          <LengthField label="Waist" value={f.m.waist} onChange={M('waist')} />
          {show('bodyFat') && <NumberField label="Body fat" unit="%" min={2} max={70} value={f.m.bodyFatPct} onChange={M('bodyFatPct')} />}
          {show('tape') && (
            <>
              <LengthField label="Chest" value={f.m.chest} onChange={M('chest')} />
              <LengthField label="Arms" value={f.m.arms} onChange={M('arms')} />
              <LengthField label="Thighs" value={f.m.thighs} onChange={M('thighs')} />
              <LengthField label="Hips" value={f.m.hips} onChange={M('hips')} />
            </>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" icon={<Ruler size={14} />} onClick={() => qa.open('measure', { date })}>
            More measurements
          </Button>
          <Link to="/measurements?tab=photos" className="flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-muted hover:bg-raised hover:text-ink">
            <Plus size={14} /> Progress photo
          </Link>
        </div>
      </Card>

      <Card aria-labelledby="nut-h">
        <CardHeader id="nut-h" title="Nutrition" icon={<Salad size={16} />} sub={nutrition?.mode === 'meals' ? `Counted from ${nutrition.mealCount} meal entries` : 'Daily totals'} />
        {nutrition?.mode === 'meals' ? (
          <div className="rounded-xl bg-bg/50 p-3 text-sm">
            {fmtInt(nutrition.calories)} kcal, {fmtInt(nutrition.protein)} g protein, {fmtInt(nutrition.carbs)} g carbs, {fmtInt(nutrition.fat)} g fat.{' '}
            <Link to="/nutrition" className="text-lime underline-offset-2 hover:underline">
              Edit meals
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <NumberField className="col-span-2" label="Calories" unit="kcal" decimals={0} max={15000} value={f.log.calories} onChange={L('calories')} />
            <NumberField label="Protein" unit="g" decimals={0} max={1000} value={f.log.protein} onChange={L('protein')} />
            <NumberField label="Carbs" unit="g" decimals={0} max={2000} value={f.log.carbs} onChange={L('carbs')} />
            <NumberField label="Fat" unit="g" decimals={0} max={800} value={f.log.fat} onChange={L('fat')} />
            {show('fiber') && <NumberField label="Fiber" unit="g" decimals={0} max={300} value={f.log.fiber} onChange={L('fiber')} />}
          </div>
        )}
        <div className="mt-3 grid grid-cols-2 gap-3">
          {nutrition?.mode === 'meals' && show('fiber') && <NumberField label="Fiber" unit="g" decimals={0} max={300} value={f.log.fiber} onChange={L('fiber')} />}
          {show('water') && <NumberField label="Water" unit="L" decimals={1} max={15} value={f.log.waterL} onChange={L('waterL')} />}
        </div>
      </Card>

      <Card aria-labelledby="act-h">
        <CardHeader id="act-h" title="Activity" icon={<Footprints size={16} />} />
        <div className="grid grid-cols-2 gap-3">
          <NumberField className="col-span-2" label="Steps" decimals={0} max={150000} value={f.log.steps} onChange={L('steps')} />
          {show('walkingKm') && <NumberField label="Walking distance" unit={distanceUnit(s.units)} decimals={2} max={200} value={f.log.walkingKm === undefined ? undefined : round(kmToDisplay(f.log.walkingKm, s.units), 2)} onChange={(v) => L('walkingKm')(v === undefined ? undefined : displayToKm(v, s.units))} />}
          {show('activeCalories') && <NumberField label="Active calories" unit="kcal" decimals={0} max={10000} value={f.log.activeCalories} onChange={L('activeCalories')} hint={s.calc.exerciseCalorieMode === 'included' ? 'Shown, not added' : 'Added'} />}
        </div>
        {day.activities.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm text-muted">
            {day.activities.map((a) => (
              <li key={a.id}>
                {a.type === 'other' ? a.customType : ACTIVITY_LABELS[a.type]}
                {a.durationMin ? `, ${a.durationMin} min` : ''}
              </li>
            ))}
          </ul>
        )}
        <Button size="sm" variant="ghost" className="mt-2" icon={<Plus size={14} />} onClick={() => qa.open('activity', { date })}>
          Add cardio or activity
        </Button>
      </Card>

      <Card aria-labelledby="rec-h">
        <CardHeader id="rec-h" title="Recovery" icon={<Moon size={16} />} />
        <div className="grid gap-4">
          <NumberField label="Sleep" unit="hours" decimals={2} max={24} step={0.25} stepper value={f.log.sleepHours} onChange={L('sleepHours')} />
          {show('sleepQuality') && <Rating label="Sleep quality" value={f.log.sleepQuality} onChange={L('sleepQuality')} />}
          <Rating label="Energy" value={f.log.energy} onChange={L('energy')} />
          {show('soreness') && <Rating label="Soreness" scale="inverse" value={f.log.soreness} onChange={L('soreness')} />}
          {show('stress') && <Rating label="Stress" scale="inverse" value={f.log.stress} onChange={L('stress')} />}
          <div className="grid grid-cols-2 gap-3">
            {show('restingHr') && <NumberField label="Resting heart rate" unit="bpm" decimals={0} min={25} max={150} value={f.log.restingHr} onChange={L('restingHr')} />}
            {show('hrv') && <NumberField label="HRV" unit="ms" decimals={0} max={300} value={f.log.hrv} onChange={L('hrv')} />}
          </div>
        </div>
      </Card>

      <Card aria-labelledby="life-h" className="lg:col-span-2">
        <CardHeader id="life-h" title="Lifestyle" icon={<ListChecks size={16} />} />
        <div className="grid gap-4 lg:grid-cols-2">
          {show('supplements') && (
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-muted">Supplements taken</span>
                <span className="flex gap-1">
                  {yesterday?.supplements?.length ? (
                    <Button size="sm" variant="ghost" icon={<ClipboardCopy size={14} />} onClick={() => L('supplements')([...new Set([...supps, ...(yesterday.supplements ?? [])])])}>
                      Same as yesterday
                    </Button>
                  ) : null}
                  {s.display.supplements.length > 0 && (
                    <Button size="sm" variant="ghost" icon={<Sparkles size={14} />} onClick={() => L('supplements')([...s.display.supplements])}>
                      All usual
                    </Button>
                  )}
                </span>
              </div>
              <Chips label="Supplements" options={[...new Set([...s.display.supplements, ...supps])]} selected={supps} onToggle={(v) => L('supplements')(supps.includes(v) ? supps.filter((x) => x !== v) : [...supps, v])} />
              {!s.display.supplements.length && <p className="text-xs text-faint">Add your supplements in Settings to tick them off here.</p>}
            </div>
          )}
          <div className="grid gap-3">
            {show('alcohol') && <NumberField label="Alcohol" unit="drinks" decimals={1} max={50} value={f.log.alcoholUnits} onChange={L('alcoholUnits')} />}
            {show('cheatMeal') && <Toggle label="Cheat meal or free meal" description="Just a note — never penalised." checked={!!f.log.cheatMeal} onChange={(v) => L('cheatMeal')(v || undefined)} />}
          </div>
          <TextField className="lg:col-span-2" label="Notes" multiline value={f.log.notes} onChange={(v) => L('notes')(v || undefined)} placeholder="Anything worth remembering about today" />
        </div>
      </Card>

      <SaveFooter dirty={dirty} onSave={save} />
    </div>
  );
}

function SaveFooter({ dirty, onSave }: { dirty: boolean; onSave: () => void }) {
  const err = useHasErrors();
  return (
    <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-line bg-bg/95 px-4 py-3 backdrop-blur lg:bottom-0 lg:left-60">
      <div className="mx-auto flex max-w-5xl justify-end">
        <Button variant="primary" size="lg" className="w-full sm:w-auto" icon={<Save size={18} />} disabled={!dirty || err} onClick={onSave}>
          Save daily log
        </Button>
      </div>
    </div>
  );
}
