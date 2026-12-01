import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Beef, Copy, Info, Pencil, Plus, Repeat, Trash2, Utensils } from 'lucide-react';
import { Badge, Card, CardHeader, PageHeader, Stat, Tabs } from '@/components/cards/Card';
import { ProgressBar } from '@/components/charts/Progress';
import { CHART, DailyBars, EnergyBalanceChart, MacroSplit, TrendLines } from '@/components/charts/Charts';
import { Button, IconButton } from '@/components/forms/Button';
import { DateStepper } from '@/components/forms/DateStepper';
import { NumberField, Segmented, TextField } from '@/components/forms/fields';
import { ValidityScope, useHasErrors } from '@/components/forms/validity';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useToast } from '@/components/feedback/Toast';
import { useQuickActions } from '@/components/layout/QuickActions';
import { db } from '@/database/db';
import { deleteFoodEntry, deletePreset, repeatMeals, savePreset, setNutritionMode, updateFoodEntry, upsertDailyLog } from '@/database/repo';
import { useData } from '@/hooks/useData';
import { useDay } from '@/hooks/useDay';
import { useSelectedDate } from '@/hooks/useSelectedDate';
import { dayNutrition, macroDistribution, macroProgress, summarizeBalance, withinCalorieRange } from '@/calculations/energy';
import { balanceOn, nutritionOn } from '@/calculations/snapshot';
import { addDays, lastNDays, startOfWeek } from '@/utils/dates';
import { fmtInt, isNum } from '@/utils/format';
import { mean } from '@/utils/stats';
import type { FoodEntry, FoodPreset, FoodPresetItem, LocalDate } from '@/types';
import { MEALS } from '../checkin/QuickSheets';

type Tab = 'today' | 'trends' | 'energy' | 'foods';

export function NutritionPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'today';
  return (
    <div>
      <PageHeader title="Nutrition" sub="Calories, protein and macros — from daily totals or individual meals." />
      <Tabs
        label="Nutrition sections"
        value={tab}
        onChange={(t) => setParams(t === 'today' ? {} : { tab: t }, { replace: true })}
        tabs={[
          { value: 'today', label: 'Day' },
          { value: 'trends', label: 'Trends' },
          { value: 'energy', label: 'Energy balance' },
          { value: 'foods', label: 'My foods' },
        ]}
      />
      {tab === 'today' && <DayView />}
      {tab === 'trends' && <TrendsView />}
      {tab === 'energy' && <EnergyView />}
      {tab === 'foods' && <FoodsView />}
    </div>
  );
}

// ——— Day ———

function DayView() {
  const [date, setDate] = useSelectedDate();
  const day = useDay(date);
  const { snap } = useData();
  const s = snap.settings;
  const n = day ? dayNutrition(day.log, day.food) : undefined;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
      <div className="flex flex-col gap-4">
        <DateStepper value={date} onChange={setDate} />
        <Card aria-label="Source of nutrition data">
          <Segmented
            label="How this day is logged"
            value={n?.mode}
            onChange={(m) => setNutritionMode(date, m)}
            options={[
              { value: 'totals', label: 'Daily totals' },
              { value: 'meals', label: `Meals${day?.food.length ? ` (${day.food.length})` : ''}` },
            ]}
          />
          <p className="mt-2 flex gap-1.5 text-xs text-faint">
            <Info size={13} className="mt-0.5 shrink-0" /> Only the selected source counts for this day, so nothing is double-counted. The other is kept.
          </p>
        </Card>
        {n && <MacroDashboard n={n} />}
        <ProteinCard date={date} />
      </div>
      <div className="flex flex-col gap-4">{day && n && (n.mode === 'totals' ? <TotalsEditor key={date} date={date} /> : <MealsList date={date} entries={day.food} calorieTarget={s.calorieTarget} />)}</div>
    </div>
  );
}

function MacroDashboard({ n }: { n: ReturnType<typeof dayNutrition> }) {
  const s = useData().snap.settings;
  const rows = [
    { key: 'Calories', unit: 'kcal', c: n.calories, t: s.calorieTarget, color: 'bg-lime' },
    { key: 'Protein', unit: 'g', c: n.protein, t: s.macroTargets.protein, color: 'bg-[#84ad34]' },
    { key: 'Carbs', unit: 'g', c: n.carbs, t: s.macroTargets.carbs, color: 'bg-[#3d9fbf]' },
    { key: 'Fat', unit: 'g', c: n.fat, t: s.macroTargets.fat, color: 'bg-[#c98d2e]' },
    { key: 'Fiber', unit: 'g', c: n.fiber, t: s.macroTargets.fiber, color: 'bg-muted' },
  ];
  const dist = macroDistribution(n.protein, n.carbs, n.fat);
  return (
    <Card aria-labelledby="macros-h">
      <CardHeader id="macros-h" title="Macros" sub={n.source === 'none' ? 'Nothing logged for this day' : n.source === 'meals' ? `From ${n.mealCount} meal entries` : 'From daily totals'} />
      <ul className="space-y-3.5">
        {rows.map((r) => {
          const p = macroProgress(r.c, r.t);
          const over = isNum(p.remaining) && p.remaining < 0;
          return (
            <li key={r.key}>
              <div className="mb-1.5 flex items-baseline justify-between text-sm">
                <span className="font-medium">{r.key}</span>
                <span className="text-muted num">
                  <span className="font-semibold text-ink">{fmtInt(r.c)}</span>
                  {isNum(r.t) && ` / ${fmtInt(r.t)}`} {r.unit}
                  {isNum(p.remaining) && <span className={`ml-2 text-xs ${over ? 'text-amber' : 'text-faint'}`}>{over ? `${fmtInt(-p.remaining)} over` : `${fmtInt(p.remaining)} left`}</span>}
                </span>
              </div>
              <ProgressBar value={isNum(r.t) ? p.pct : undefined} color={r.color} label={`${r.key} progress`} />
            </li>
          );
        })}
      </ul>
      {dist && (
        <div className="mt-4 border-t border-line-soft pt-3">
          <div className="mb-2 text-xs text-muted">Calories from each macro</div>
          <MacroSplit protein={dist.protein} carbs={dist.carbs} fat={dist.fat} />
        </div>
      )}
    </Card>
  );
}

function ProteinCard({ date }: { date: LocalDate }) {
  const { snap } = useData();
  const target = snap.settings.macroTargets.protein;
  const today = nutritionOn(snap, date).protein;
  const days = lastNDays(date, 7).map((d) => nutritionOn(snap, d).protein);
  const logged = days.filter(isNum);
  const avg = mean(logged);
  const hits = isNum(target) ? logged.filter((p) => p >= target * 0.95).length : 0;
  const remaining = isNum(target) ? Math.max(0, target - (today ?? 0)) : undefined;
  const msg = !logged.length
    ? 'Log protein for a few days to see your consistency.'
    : hits >= 6
      ? 'Excellent consistency — protein is your best friend while cutting.'
      : hits >= 4
        ? 'Solid week. A protein-rich snack closes most gaps.'
        : hits >= 1
          ? `${hits} target day${hits > 1 ? 's' : ''} this week — every one counts.`
          : 'Building the habit. Start each meal with a protein source.';
  return (
    <Card raised aria-labelledby="protein-h">
      <CardHeader id="protein-h" title="Protein priority" icon={<Beef size={16} />} />
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Eaten" value={fmtInt(today)} unit="g" />
        <Stat label="Remaining" value={isNum(remaining) ? (remaining === 0 ? '✓' : fmtInt(remaining)) : '—'} unit={remaining ? 'g' : undefined} tone={remaining === 0 ? 'lime' : undefined} />
        <Stat label="Target" value={fmtInt(target)} unit="g" />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line-soft pt-3">
        <Stat size="sm" label="7-day average" value={fmtInt(avg)} unit="g" />
        <Stat size="sm" label="Target hit" value={logged.length ? `${Math.round((hits / logged.length) * 100)}%` : '—'} sub={logged.length ? `${hits} of ${logged.length} logged days` : undefined} />
      </div>
      <p className="mt-3 text-sm text-muted">{msg}</p>
    </Card>
  );
}

function TotalsEditor({ date }: { date: LocalDate }) {
  const day = useDay(date);
  const toast = useToast();
  const [v, setV] = useState<{ calories?: number; protein?: number; carbs?: number; fat?: number; fiber?: number; waterL?: number }>();
  useEffect(() => {
    if (day && !v) setV({ calories: day.log?.calories, protein: day.log?.protein, carbs: day.log?.carbs, fat: day.log?.fat, fiber: day.log?.fiber, waterL: day.log?.waterL });
  }, [day, v]);
  if (!v) return null;
  const set = (k: keyof typeof v) => (x?: number) => setV({ ...v, [k]: x });
  const save = async () => {
    try {
      const prev = await upsertDailyLog(date, { ...v, nutritionMode: 'totals' });
      toast.show('Nutrition saved', { action: { label: 'Undo', onClick: async () => void (await upsertDailyLog(date, { calories: prev?.calories, protein: prev?.protein, carbs: prev?.carbs, fat: prev?.fat, fiber: prev?.fiber, waterL: prev?.waterL })) } });
    } catch (e) {
      toast.error(e);
    }
  };
  return (
    <Card aria-labelledby="totals-h">
      <CardHeader id="totals-h" title="Daily totals" sub="Enter what you ate today in total. Leave unknown values empty." />
      <ValidityScope>
        <div className="grid grid-cols-2 gap-3">
          <NumberField className="col-span-2" label="Calories" unit="kcal" decimals={0} max={15000} value={v.calories} onChange={set('calories')} />
          <NumberField label="Protein" unit="g" decimals={0} max={1000} value={v.protein} onChange={set('protein')} />
          <NumberField label="Carbs" unit="g" decimals={0} max={2000} value={v.carbs} onChange={set('carbs')} />
          <NumberField label="Fat" unit="g" decimals={0} max={800} value={v.fat} onChange={set('fat')} />
          <NumberField label="Fiber" unit="g" decimals={0} max={300} value={v.fiber} onChange={set('fiber')} />
          <NumberField className="col-span-2" label="Water" unit="L" decimals={1} max={15} value={v.waterL} onChange={set('waterL')} />
        </div>
        <SaveTotals onSave={save} />
      </ValidityScope>
    </Card>
  );
}

function SaveTotals({ onSave }: { onSave: () => void }) {
  const err = useHasErrors();
  return (
    <Button variant="primary" block className="mt-4" disabled={err} onClick={onSave}>
      Save totals
    </Button>
  );
}

function MealsList({ date, entries, calorieTarget }: { date: LocalDate; entries: FoodEntry[]; calorieTarget?: number }) {
  const qa = useQuickActions();
  const toast = useToast();
  const [editing, setEditing] = useState<string>();
  const yesterday = useLiveQuery(() => db.foodEntries.where('localDate').equals(addDays(date, -1)).toArray(), [date]);
  const groups = [...new Set([...MEALS, ...entries.map((e) => e.mealName)])].map((m) => ({ meal: m, items: entries.filter((e) => e.mealName === m) }));
  const total = entries.reduce((a, e) => a + (e.calories ?? 0), 0);
  const yMeals = [...new Set((yesterday ?? []).map((e) => e.mealName))];

  return (
    <Card aria-labelledby="meals-h">
      <CardHeader
        id="meals-h"
        title="Meals"
        sub={entries.length ? `${fmtInt(total)} kcal${isNum(calorieTarget) ? ` of ${fmtInt(calorieTarget)}` : ''}` : undefined}
        action={
          <Button size="sm" variant="primary" icon={<Plus size={16} />} onClick={() => qa.open('food', { date })}>
            Add food
          </Button>
        }
      />
      {!entries.length ? (
        <EmptyState compact icon={<Utensils size={24} />} title="No meals logged for this day">
          Add foods one by one, or tap a saved food.
          {yMeals.length > 0 && (
            <Button size="sm" className="mt-3" icon={<Repeat size={15} />} onClick={async () => toast.show(`${await repeatMeals(addDays(date, -1), date)} items copied from yesterday`)}>
              Repeat yesterday’s food
            </Button>
          )}
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {groups
            .filter((g) => g.items.length || yMeals.includes(g.meal))
            .map((g) => (
              <section key={g.meal} aria-label={g.meal}>
                <div className="mb-1.5 flex items-center justify-between">
                  <h3 className="text-sm font-semibold">
                    {g.meal} <span className="ml-1 font-normal text-faint num">{g.items.length ? `${fmtInt(g.items.reduce((a, e) => a + (e.calories ?? 0), 0))} kcal` : ''}</span>
                  </h3>
                  {!g.items.length && yMeals.includes(g.meal) && (
                    <button type="button" className="flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs text-muted hover:text-ink" onClick={async () => toast.show(`${await repeatMeals(addDays(date, -1), date, g.meal)} items copied`)}>
                      <Copy size={13} /> Repeat yesterday
                    </button>
                  )}
                </div>
                <ul className="divide-y divide-line-soft rounded-xl bg-bg/40">
                  {g.items.map((e) =>
                    editing === e.id ? (
                      <li key={e.id} className="p-3">
                        <FoodEditRow entry={e} onDone={() => setEditing(undefined)} />
                      </li>
                    ) : (
                      <li key={e.id} className="flex items-center gap-2 py-2 pr-1 pl-3">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm">{e.foodName}</div>
                          <div className="text-xs text-faint num">
                            {e.quantity ? `${e.quantity}, ` : ''}
                            {fmtInt(e.protein)} P / {fmtInt(e.carbs)} C / {fmtInt(e.fat)} F
                          </div>
                        </div>
                        <span className="text-sm font-semibold num">{fmtInt(e.calories)}</span>
                        <IconButton label={`Edit ${e.foodName}`} className="size-9" onClick={() => setEditing(e.id)}>
                          <Pencil size={15} />
                        </IconButton>
                        <IconButton
                          label={`Delete ${e.foodName}`}
                          className="size-9"
                          onClick={async () => {
                            const restore = await deleteFoodEntry(e.id);
                            toast.show(`${e.foodName} removed`, { action: { label: 'Undo', onClick: restore } });
                          }}
                        >
                          <Trash2 size={15} />
                        </IconButton>
                      </li>
                    ),
                  )}
                </ul>
              </section>
            ))}
        </div>
      )}
    </Card>
  );
}

function FoodEditRow({ entry, onDone }: { entry: FoodEntry; onDone: () => void }) {
  const [e, setE] = useState(entry);
  const toast = useToast();
  return (
    <ValidityScope>
      <div className="grid gap-2">
        <div className="grid grid-cols-[1fr_6rem] gap-2">
          <TextField label="Food" value={e.foodName} onChange={(v) => setE({ ...e, foodName: v })} />
          <TextField label="Qty" value={e.quantity} onChange={(v) => setE({ ...e, quantity: v })} />
        </div>
        <div className="grid grid-cols-4 gap-2">
          <NumberField label="kcal" decimals={0} max={10000} value={e.calories} onChange={(v) => setE({ ...e, calories: v })} />
          <NumberField label="P" decimals={1} max={500} value={e.protein} onChange={(v) => setE({ ...e, protein: v })} />
          <NumberField label="C" decimals={1} max={1000} value={e.carbs} onChange={(v) => setE({ ...e, carbs: v })} />
          <NumberField label="F" decimals={1} max={500} value={e.fat} onChange={(v) => setE({ ...e, fat: v })} />
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={!e.foodName.trim()}
            onClick={async () => {
              try {
                await updateFoodEntry(e.id, { foodName: e.foodName, quantity: e.quantity, calories: e.calories, protein: e.protein, carbs: e.carbs, fat: e.fat });
                toast.show('Food updated');
                onDone();
              } catch (err) {
                toast.error(err);
              }
            }}
          >
            Save
          </Button>
        </div>
      </div>
    </ValidityScope>
  );
}

// ——— Trends ———

type Range = '7' | '30' | '90';

function TrendsView() {
  const { snap } = useData();
  const s = snap.settings;
  const [range, setRange] = useState<Range>('30');
  const [weekly, setWeekly] = useState(false);
  const dates = lastNDays(snap.today, Number(range));
  const rows = dates.map((d) => ({ date: d, ...nutritionOn(snap, d) }));
  const logged = rows.filter((r) => isNum(r.calories));

  const weeks = useMemo(() => {
    const map = new Map<string, number[]>();
    rows.forEach((r) => isNum(r.calories) && map.set(startOfWeek(r.date, s.weekStart), [...(map.get(startOfWeek(r.date, s.weekStart)) ?? []), r.calories]));
    return [...map.entries()].map(([date, v]) => ({ date, value: mean(v) }));
  }, [rows, s.weekStart]);

  if (!logged.length)
    return (
      <Card>
        <EmptyState icon={<Utensils size={24} />} title="No nutrition logged in this period">
          Log calories for a few days to see your trends.
        </EmptyState>
      </Card>
    );
  const judged = rows.map((r) => withinCalorieRange(r.calories, s.calorieTarget)).filter((x) => x !== undefined);
  const dist = macroDistribution(mean(rows.map((r) => r.protein)), mean(rows.map((r) => r.carbs)), mean(rows.map((r) => r.fat)));

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Period" className="w-60" value={range} onChange={setRange} options={[{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }]} />
        <Segmented label="Grouping" className="w-52" value={weekly ? 'w' : 'd'} onChange={(v) => setWeekly(v === 'w')} options={[{ value: 'd', label: 'Daily' }, { value: 'w', label: 'Weekly avg' }]} />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card>
          <Stat label="Avg calories" value={fmtInt(mean(logged.map((r) => r.calories)))} unit="kcal" />
        </Card>
        <Card>
          <Stat label="Avg protein" value={fmtInt(mean(rows.map((r) => r.protein)))} unit="g" />
        </Card>
        <Card>
          <Stat label="Days on target" value={judged.length ? `${judged.filter(Boolean).length}/${judged.length}` : '—'} sub="within ±10% of target" />
        </Card>
        <Card>
          <Stat label="Days logged" value={`${logged.length}/${dates.length}`} />
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={weekly ? 'Average calories per week' : 'Calories per day'} />
          <DailyBars data={weekly ? weeks : rows.map((r) => ({ date: r.date, value: r.calories }))} target={s.calorieTarget} unit="kcal" label="Calories" goodWhen="near" />
        </Card>
        <Card>
          <CardHeader title="Protein" />
          <DailyBars data={rows.map((r) => ({ date: r.date, value: r.protein }))} target={s.macroTargets.protein} unit="g" label="Protein" color={CHART.series.protein} goodWhen="over" />
        </Card>
        <Card>
          <CardHeader title="Carbohydrate and fat" />
          <TrendLines
            data={rows.map((r) => ({ date: r.date, carbs: r.carbs, fat: r.fat }))}
            series={[
              { key: 'carbs', name: 'Carbs', color: CHART.series.carbs, unit: 'g' },
              { key: 'fat', name: 'Fat', color: CHART.series.fat, unit: 'g' },
            ]}
            summary={`Average carbs ${fmtInt(mean(rows.map((r) => r.carbs)))} g, average fat ${fmtInt(mean(rows.map((r) => r.fat)))} g.`}
          />
        </Card>
        <Card>
          <CardHeader title="Macro distribution" sub="Average share of calories over the period" />
          {dist ? <MacroSplit protein={dist.protein} carbs={dist.carbs} fat={dist.fat} /> : <p className="text-sm text-muted">Log protein, carbs and fat to see your split.</p>}
          {dist && (
            <dl className="mt-5 grid grid-cols-3 gap-3 text-center">
              {(['protein', 'carbs', 'fat'] as const).map((k) => (
                <div key={k} className="rounded-xl bg-bg/50 p-2">
                  <dt className="text-xs text-muted capitalize">{k}</dt>
                  <dd className="font-semibold num">{fmtInt(mean(rows.map((r) => r[k])))} g</dd>
                </div>
              ))}
            </dl>
          )}
        </Card>
      </div>
    </div>
  );
}

// ——— Energy ———

function EnergyView() {
  const { snap, tdee, trend } = useData();
  const s = snap.settings;
  const [range, setRange] = useState<'7' | '30'>('7');
  const end = addDays(snap.today, -1);
  const series = (n: number) =>
    lastNDays(end, n).map((d) => {
      const b = balanceOn(snap, d, tdee);
      return { date: d, intake: b.nutrition.calories, expenditure: b.expenditure, balance: b.balance?.balance };
    });
  const d7 = series(7);
  const d30 = series(30);
  const s7 = summarizeBalance(d7);
  const s30 = summarizeBalance(d30);
  const data = range === '7' ? d7 : d30;
  const fat = isNum(s7.cumulative) ? s7.cumulative / s.calc.energyPerKg : undefined;

  if (!isNum(tdee.value))
    return (
      <Card>
        <EmptyState icon={<Info size={24} />} title="No expenditure estimate yet">
          {tdee.explanation}
        </EmptyState>
      </Card>
    );

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <Stat label="7-day cumulative" value={isNum(s7.cumulative) ? `${s7.cumulative > 0 ? '+' : '−'}${fmtInt(Math.abs(s7.cumulative))}` : '—'} unit="kcal" tone={isNum(s7.cumulative) ? (s7.cumulative < 0 ? 'cyan' : 'amber') : undefined} sub={`${s7.daysWithData} of 7 days logged`} />
        </Card>
        <Card>
          <Stat label="30-day avg balance" value={isNum(s30.avgBalance) ? `${s30.avgBalance > 0 ? '+' : '−'}${fmtInt(Math.abs(s30.avgBalance))}` : '—'} unit="kcal/day" sub={`${s30.daysWithData} days with data`} />
        </Card>
        <Card>
          <Stat label="Avg daily intake" value={fmtInt(range === '7' ? s7.avgIntake : s30.avgIntake)} unit="kcal" sub={`Last ${range} days`} />
        </Card>
        <Card>
          <Stat label="Est. expenditure" value={fmtInt(tdee.value)} unit="kcal" sub={isNum(tdee.low) ? `Likely ${fmtInt(tdee.low)}–${fmtInt(tdee.high)}` : tdee.label} />
        </Card>
      </div>
      <Card>
        <CardHeader title="Estimated daily balance" sub="Bars below zero are an estimated deficit; above zero a surplus. The shaded band is ‘around maintenance’." action={<Segmented size="sm" label="Period" className="w-36" value={range} onChange={setRange} options={[{ value: '7', label: '7D' }, { value: '30', label: '30D' }]} />} />
        <EnergyBalanceChart data={data} band={s.calc.maintenanceBand} />
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card aria-labelledby="tdee-h">
          <CardHeader id="tdee-h" title="How expenditure is estimated" />
          <div className="space-y-2 text-sm text-muted">
            <p>
              <Badge tone={tdee.source === 'trend' ? 'lime' : 'neutral'}>{tdee.label}</Badge>
            </p>
            <p>{tdee.explanation}</p>
            {trend.status === 'insufficient' ? (
              <p>
                <strong className="text-ink">Trend calibration:</strong> {trend.reason} It uses weekly weight averages against your average intake, so a few heavy or light days don't skew it.
              </p>
            ) : (
              <p>
                <strong className="text-ink">Trend calibration:</strong> average intake {fmtInt(trend.avgIntake)} kcal while your weight trend moved {trend.weightSlopeKgPerWeek >= 0 ? '+' : ''}
                {trend.weightSlopeKgPerWeek.toFixed(2)} kg/week over {trend.weeksUsed} weeks.
              </p>
            )}
            {s.calc.tdeeMode === 'manual' && <p>Your manual value is in use. Switch to automatic in Settings to use the estimate above.</p>}
            <p>No home method measures expenditure exactly. Treat every number here as an estimate.</p>
          </div>
        </Card>
        {s.calc.showFatEquivalent && (
          <Card aria-labelledby="fat-h">
            <CardHeader id="fat-h" title="Theoretical fat equivalent" />
            <Stat label="Last 7 days" value={isNum(fat) ? `${fat < 0 ? '−' : '+'}${Math.abs(fat).toFixed(2)}` : '—'} unit="kg" />
            <p className="mt-3 text-sm text-muted">
              Converts the cumulative estimated balance at {fmtInt(s.calc.energyPerKg)} kcal per kg. This is arithmetic, not measured fat loss. Real weight change also depends on water, glycogen, digestion, metabolic adaptation and estimate error.
            </p>
          </Card>
        )}
      </div>
    </div>
  );
}

// ——— Foods ———

function FoodsView() {
  const presets = useLiveQuery(() => db.foodPresets.orderBy('name').toArray(), []);
  const [editing, setEditing] = useState<FoodPreset | 'new-food' | 'new-meal'>();
  const toast = useToast();
  if (!presets) return null;
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing('new-food')}>
          New food
        </Button>
        <Button icon={<Plus size={16} />} onClick={() => setEditing('new-meal')}>
          New meal
        </Button>
      </div>
      <p className="text-sm text-muted">Saved foods are your own — nothing is pulled from an online database. Starter items marked “example” use typical values; edit them to match your labels.</p>
      {editing && <PresetEditor preset={typeof editing === 'string' ? undefined : editing} kind={editing === 'new-meal' ? 'meal' : typeof editing === 'string' ? 'food' : editing.kind} onDone={() => setEditing(undefined)} />}
      {!presets.length ? (
        <Card>
          <EmptyState icon={<Utensils size={24} />} title="No saved foods">
            Save foods you eat often for one-tap logging.
          </EmptyState>
        </Card>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {presets.map((p) => {
            const kcal = p.items.reduce((a, i) => a + (i.calories ?? 0), 0);
            const prot = p.items.reduce((a, i) => a + (i.protein ?? 0), 0);
            return (
              <li key={p.id} className="card flex items-center gap-3 p-3 pl-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 truncate font-medium">
                    {p.name} {p.isExample && <Badge>example</Badge>} {p.kind === 'meal' && <Badge tone="cyan">meal</Badge>}
                  </div>
                  <div className="text-xs text-faint num">
                    {p.kind === 'meal' ? `${p.items.length} items` : p.items[0]?.quantity}, {fmtInt(kcal)} kcal, {fmtInt(prot)} g protein{p.useCount ? `, used ${p.useCount}×` : ''}
                  </div>
                </div>
                <IconButton label={`Edit ${p.name}`} onClick={() => setEditing(p)}>
                  <Pencil size={16} />
                </IconButton>
                <IconButton
                  label={`Delete ${p.name}`}
                  onClick={async () => {
                    const restore = await deletePreset(p.id);
                    toast.show(`${p.name} deleted`, { action: { label: 'Undo', onClick: restore } });
                  }}
                >
                  <Trash2 size={16} />
                </IconButton>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function PresetEditor({ preset, kind, onDone }: { preset?: FoodPreset; kind: 'food' | 'meal'; onDone: () => void }) {
  const [name, setName] = useState(preset?.name ?? '');
  const [items, setItems] = useState<FoodPresetItem[]>(preset?.items ?? [{ foodName: '' }]);
  const toast = useToast();
  const setItem = (i: number, patch: Partial<FoodPresetItem>) => setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const save = async () => {
    try {
      const clean = items.map((it) => ({ ...it, foodName: kind === 'food' ? name : it.foodName })).filter((it) => it.foodName.trim());
      await savePreset({ id: preset?.id, name: name.trim(), kind, items: clean, useCount: preset?.useCount, isExample: false });
      toast.show(`${name} saved`);
      onDone();
    } catch (e) {
      toast.error(e);
    }
  };
  return (
    <Card raised aria-label="Edit saved food">
      <ValidityScope>
        <div className="grid gap-3">
          <TextField label={kind === 'meal' ? 'Meal name' : 'Food name'} value={name} onChange={setName} />
          {items.map((it, i) => (
            <div key={i} className="grid gap-2 rounded-xl bg-bg/50 p-3">
              {kind === 'meal' && <TextField label={`Item ${i + 1}`} value={it.foodName} onChange={(v) => setItem(i, { foodName: v })} />}
              <TextField label="Quantity" value={it.quantity} onChange={(v) => setItem(i, { quantity: v })} placeholder="e.g. 100 g" />
              <div className="grid grid-cols-4 gap-2">
                <NumberField label="kcal" decimals={0} max={10000} value={it.calories} onChange={(v) => setItem(i, { calories: v })} />
                <NumberField label="Protein" decimals={1} max={500} value={it.protein} onChange={(v) => setItem(i, { protein: v })} />
                <NumberField label="Carbs" decimals={1} max={1000} value={it.carbs} onChange={(v) => setItem(i, { carbs: v })} />
                <NumberField label="Fat" decimals={1} max={500} value={it.fat} onChange={(v) => setItem(i, { fat: v })} />
              </div>
              {kind === 'meal' && items.length > 1 && (
                <Button size="sm" variant="ghost" icon={<Trash2 size={14} />} onClick={() => setItems(items.filter((_, j) => j !== i))}>
                  Remove item
                </Button>
              )}
            </div>
          ))}
          {kind === 'meal' && (
            <Button size="sm" icon={<Plus size={14} />} onClick={() => setItems([...items, { foodName: '' }])}>
              Add item
            </Button>
          )}
          <PresetSave disabled={!name.trim()} onSave={save} onCancel={onDone} />
        </div>
      </ValidityScope>
    </Card>
  );
}

function PresetSave({ disabled, onSave, onCancel }: { disabled: boolean; onSave: () => void; onCancel: () => void }) {
  const err = useHasErrors();
  return (
    <div className="flex gap-2">
      <Button variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
      <Button variant="primary" className="flex-1" disabled={disabled || err} onClick={onSave}>
        Save
      </Button>
    </div>
  );
}
