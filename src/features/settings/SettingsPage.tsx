import { useEffect, useMemo, useState } from "react";
import { Plus, Save, TriangleAlert, X } from "lucide-react";
import { Card, CardHeader, PageHeader } from "@/components/cards/Card";
import { Button } from "@/components/forms/Button";
import {
  LengthField,
  NumberField,
  Segmented,
  SelectField,
  TextField,
  Toggle,
  WeightField,
} from "@/components/forms/fields";
import { ValidityScope, useHasErrors } from "@/components/forms/validity";
import { useToast } from "@/components/feedback/Toast";
import { saveSettings } from "@/database/repo";
import { useData } from "@/hooks/useData";
import { SettingsProvider, useSettings } from "@/hooks/useSettings";
import { ACTIVITY_LABELS, formulaTdee } from "@/calculations/tdee";
import { currentWeight } from "@/calculations/snapshot";
import { fmtInt } from "@/utils/format";
import type { ActivityLevel, Phase, UserSettings } from "@/types";

export const OPTIONAL_METRICS: { key: string; label: string }[] = [
  { key: "bodyFat", label: "Body fat %" },
  { key: "tape", label: "Chest, arms, thighs, hips" },
  { key: "fiber", label: "Fiber" },
  { key: "water", label: "Water" },
  { key: "walkingKm", label: "Walking distance" },
  { key: "activeCalories", label: "Active calories" },
  { key: "sleepQuality", label: "Sleep quality" },
  { key: "soreness", label: "Soreness" },
  { key: "stress", label: "Stress" },
  { key: "restingHr", label: "Resting heart rate" },
  { key: "hrv", label: "HRV" },
  { key: "supplements", label: "Supplements" },
  { key: "alcohol", label: "Alcohol" },
  { key: "cheatMeal", label: "Cheat meal" },
];

function omitHevy(s: UserSettings): UserSettings {
  const { hevy: _h, ...rest } = s;
  void _h;
  return rest as UserSettings;
}

export function SettingsPage() {
  const saved = useSettings();
  const { snap } = useData();
  const toast = useToast();
  // The Hevy block is managed by its own card/sync; keep it out of this form so a background
  // sync can't discard edits here and a save here can't overwrite sync state.
  const savedForm = useMemo(() => omitHevy(saved), [saved]);
  const savedKey = JSON.stringify(savedForm);
  const [d, setD] = useState<UserSettings>(savedForm);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setD(savedForm), [savedKey]);
  const dirty = JSON.stringify(d) !== savedKey;
  const set =
    <K extends keyof UserSettings>(k: K) =>
    (v: UserSettings[K]) =>
      setD((p) => ({ ...p, [k]: v }));
  const setCalc =
    <K extends keyof UserSettings["calc"]>(k: K) =>
    (v: UserSettings["calc"][K]) =>
      setD((p) => ({ ...p, calc: { ...p.calc, [k]: v } }));
  const setMacro = (k: keyof UserSettings["macroTargets"]) => (v?: number) =>
    setD((p) => ({ ...p, macroTargets: { ...p.macroTargets, [k]: v } }));
  const setAct = (k: keyof UserSettings["activityTargets"]) => (v?: number) =>
    setD((p) => ({ ...p, activityTargets: { ...p.activityTargets, [k]: v } }));
  const setDisp =
    <K extends keyof UserSettings["display"]>(k: K) =>
    (v: UserSettings["display"][K]) =>
      setD((p) => ({ ...p, display: { ...p.display, [k]: v } }));
  const formula = formulaTdee(d, currentWeight(snap));

  return (
    <SettingsProvider settings={d}>
      <ValidityScope>
        <PageHeader
          title="Settings"
          sub="Targets, units and how numbers are calculated. Nothing here leaves your device."
        />
        <div className="grid gap-4 pb-24 lg:grid-cols-2">
          <Card aria-labelledby="profile-h">
            <CardHeader id="profile-h" title="Profile" />
            <div className="grid gap-3">
              <TextField
                label="Name"
                value={d.name}
                onChange={(v) => set("name")(v || undefined)}
              />
              <Segmented
                label="Units"
                value={d.units}
                onChange={set("units")}
                options={[
                  { value: "metric", label: "kg, cm, km" },
                  { value: "imperial", label: "lb, in, mi" },
                ]}
              />
              <div className="grid grid-cols-2 gap-3">
                <NumberField
                  label="Age"
                  decimals={0}
                  min={13}
                  max={100}
                  value={d.age}
                  onChange={set("age")}
                />
                <LengthField
                  label="Height"
                  value={d.heightCm}
                  onChange={set("heightCm")}
                />
              </div>
              <SelectField
                label="Sex (for the expenditure formula)"
                value={d.sex}
                onChange={set("sex")}
                options={[
                  { value: "male", label: "Male" },
                  { value: "female", label: "Female" },
                  { value: "unspecified", label: "Prefer not to say" },
                ]}
              />
              <SelectField
                label="Activity level"
                value={d.activityLevel}
                onChange={set("activityLevel")}
                options={Object.entries(ACTIVITY_LABELS).map(([value, v]) => ({
                  value: value as ActivityLevel,
                  label: `${v.label} — ${v.hint}`,
                }))}
              />
              <SelectField
                label="Phase"
                value={d.phase}
                onChange={set("phase")}
                options={
                  [
                    { value: "cutting", label: "Cutting" },
                    { value: "recomposition", label: "Recomposition" },
                    { value: "maintenance", label: "Maintenance" },
                    { value: "bulking", label: "Bulking" },
                  ] as { value: Phase; label: string }[]
                }
              />
              <Segmented
                label="Week starts on"
                value={String(d.weekStart)}
                onChange={(v) => set("weekStart")(Number(v) as 0 | 1)}
                options={[
                  { value: "1", label: "Monday" },
                  { value: "0", label: "Sunday" },
                ]}
              />
            </div>
          </Card>

          <Card aria-labelledby="goals-h">
            <CardHeader id="goals-h" title="Goals and targets" />
            <div className="grid grid-cols-2 gap-3">
              <WeightField
                label="Starting weight"
                value={d.startingWeightKg}
                onChange={set("startingWeightKg")}
              />
              <WeightField
                label="Goal weight"
                value={d.goalWeightKg}
                onChange={set("goalWeightKg")}
              />
              <NumberField
                label="Preferred loss rate"
                unit="%/wk"
                decimals={2}
                max={1.5}
                value={d.targetRatePctPerWeek}
                onChange={set("targetRatePctPerWeek")}
              />
              <NumberField
                label="Calorie target"
                unit="kcal"
                decimals={0}
                min={800}
                max={8000}
                value={d.calorieTarget}
                onChange={set("calorieTarget")}
              />
              <NumberField
                label="Protein"
                unit="g"
                decimals={0}
                max={500}
                value={d.macroTargets.protein}
                onChange={setMacro("protein")}
              />
              <NumberField
                label="Carbs"
                unit="g"
                decimals={0}
                max={1000}
                value={d.macroTargets.carbs}
                onChange={setMacro("carbs")}
              />
              <NumberField
                label="Fat"
                unit="g"
                decimals={0}
                max={400}
                value={d.macroTargets.fat}
                onChange={setMacro("fat")}
              />
              <NumberField
                label="Fiber"
                unit="g"
                decimals={0}
                max={150}
                value={d.macroTargets.fiber}
                onChange={setMacro("fiber")}
              />
              <NumberField
                label="Daily steps"
                decimals={0}
                max={60000}
                value={d.activityTargets.steps}
                onChange={setAct("steps")}
              />
              <NumberField
                label="Sleep"
                unit="h"
                decimals={1}
                max={14}
                value={d.activityTargets.sleepHours}
                onChange={setAct("sleepHours")}
              />
              <NumberField
                label="Strength sessions"
                unit="/wk"
                decimals={0}
                max={14}
                value={d.activityTargets.weeklyWorkouts}
                onChange={setAct("weeklyWorkouts")}
              />
              <NumberField
                label="Cardio sessions"
                unit="/wk"
                decimals={0}
                max={21}
                value={d.activityTargets.weeklyCardioSessions}
                onChange={setAct("weeklyCardioSessions")}
              />
              <NumberField
                label="Water"
                unit="L"
                decimals={1}
                max={10}
                value={d.activityTargets.waterLiters}
                onChange={setAct("waterLiters")}
              />
            </div>
          </Card>

          <Card aria-labelledby="calc-h">
            <CardHeader
              id="calc-h"
              title="Expenditure and energy balance"
              sub="All expenditure figures are estimates."
            />
            <div className="grid gap-3">
              <Segmented
                label="Maintenance estimate"
                value={d.calc.tdeeMode}
                onChange={setCalc("tdeeMode")}
                options={[
                  { value: "auto", label: "Automatic" },
                  { value: "manual", label: "Manual (overrides)" },
                ]}
              />
              {d.calc.tdeeMode === "manual" ? (
                <NumberField
                  label="Your maintenance calories"
                  unit="kcal"
                  decimals={0}
                  min={800}
                  max={8000}
                  value={d.maintenanceCalories}
                  onChange={set("maintenanceCalories")}
                />
              ) : (
                <p className="text-sm text-muted">
                  Starts from the formula (
                  {formula
                    ? `${fmtInt(formula.value)} kcal`
                    : "needs age, height and weight"}
                  ) and switches to a trend-calibrated estimate once you have
                  about 3–4 weeks of consistent weigh-ins and calorie logs.
                </p>
              )}
              <SelectField
                label="Exercise calories"
                value={d.calc.exerciseCalorieMode}
                onChange={setCalc("exerciseCalorieMode")}
                options={[
                  {
                    value: "included",
                    label: "Already included in my maintenance (recommended)",
                  },
                  {
                    value: "add_logged",
                    label: "Add logged exercise calories on top",
                  },
                ]}
              />
              {d.calc.exerciseCalorieMode === "add_logged" && (
                <p className="flex gap-2 rounded-xl bg-amber/10 p-3 text-xs text-amber">
                  <TriangleAlert size={14} className="mt-0.5 shrink-0" /> Only
                  use this if your maintenance number excludes exercise (for
                  example, a sedentary activity level). Otherwise exercise gets
                  counted twice and your deficit looks bigger than it is.
                </p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <NumberField
                  label="Maintenance band"
                  unit="± kcal"
                  decimals={0}
                  min={0}
                  max={500}
                  value={d.calc.maintenanceBand}
                  onChange={(v) => setCalc("maintenanceBand")(v ?? 150)}
                  hint="Counts as ‘around maintenance’"
                />
                <NumberField
                  label="Energy per kg"
                  unit="kcal"
                  decimals={0}
                  min={5000}
                  max={9000}
                  value={d.calc.energyPerKg}
                  onChange={(v) => setCalc("energyPerKg")(v ?? 7700)}
                  hint="Conversion assumption"
                />
              </div>
              <Toggle
                label="Show theoretical fat equivalent"
                description="A labelled conversion of your energy balance — never measured fat loss."
                checked={d.calc.showFatEquivalent}
                onChange={setCalc("showFatEquivalent")}
              />
            </div>
          </Card>

          <Card aria-labelledby="warn-h">
            <CardHeader
              id="warn-h"
              title="Safety warnings"
              sub="You'll see a gentle warning when these are exceeded."
            />
            <div className="grid grid-cols-2 gap-3">
              <NumberField
                label="Average deficit above"
                unit="kcal"
                decimals={0}
                min={300}
                max={2000}
                value={d.calc.deficitWarning}
                onChange={(v) => setCalc("deficitWarning")(v ?? 1000)}
              />
              <NumberField
                label="Weekly loss above"
                unit="% BW"
                decimals={2}
                min={0.25}
                max={2}
                value={d.calc.lossRateWarningPct}
                onChange={(v) => setCalc("lossRateWarningPct")(v ?? 1)}
              />
            </div>
            <div className="mt-4 border-t border-line-soft pt-3">
              <Toggle
                label="Show readiness summary"
                description="An optional, fully explained average of your own recovery ratings."
                checked={d.calc.showReadiness}
                onChange={setCalc("showReadiness")}
              />
            </div>
          </Card>

          <Card aria-labelledby="log-h" className="lg:col-span-2">
            <CardHeader
              id="log-h"
              title="Daily log"
              sub="Hide metrics you don't track. Hidden metrics keep their history."
            />
            <div className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
              {OPTIONAL_METRICS.map((m) => (
                <Toggle
                  key={m.key}
                  label={m.label}
                  checked={!d.display.hiddenMetrics.includes(m.key)}
                  onChange={(on) =>
                    setDisp("hiddenMetrics")(
                      on
                        ? d.display.hiddenMetrics.filter((x) => x !== m.key)
                        : [...d.display.hiddenMetrics, m.key],
                    )
                  }
                />
              ))}
            </div>
            <div className="mt-5 grid gap-5 lg:grid-cols-2">
              <ListEditor
                label="Supplement checklist"
                items={d.display.supplements}
                onChange={setDisp("supplements")}
                placeholder="e.g. Vitamin D"
              />
              <ListEditor
                label="Custom measurements"
                items={d.display.measurementFields}
                onChange={setDisp("measurementFields")}
                placeholder="e.g. Neck"
              />
            </div>
          </Card>
        </div>
        <SaveBar
          dirty={dirty}
          onReset={() => setD(savedForm)}
          onSave={async () => {
            try {
              await saveSettings(omitHevy(d));
              toast.show("Settings saved");
            } catch (e) {
              toast.error(e);
            }
          }}
        />
      </ValidityScope>
    </SettingsProvider>
  );
}

function SaveBar({
  dirty,
  onSave,
  onReset,
}: {
  dirty: boolean;
  onSave: () => void;
  onReset: () => void;
}) {
  const err = useHasErrors();
  if (!dirty) return null;
  return (
    <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 animate-rise border-t border-line bg-raised-2/95 px-4 py-3 backdrop-blur lg:bottom-0 lg:left-60">
      <div className="mx-auto flex max-w-5xl items-center gap-3">
        <span className="flex-1 text-sm text-amber">Unsaved changes</span>
        <Button variant="ghost" onClick={onReset}>
          Discard
        </Button>
        <Button
          variant="primary"
          icon={<Save size={16} />}
          disabled={err}
          onClick={onSave}
        >
          Save settings
        </Button>
      </div>
    </div>
  );
}

function ListEditor({
  label,
  items,
  onChange,
  placeholder,
}: {
  label: string;
  items: string[];
  onChange: (v: string[]) => void;
  placeholder: string;
}) {
  const [v, setV] = useState("");
  const add = () => {
    const t = v.trim();
    if (t && !items.includes(t)) onChange([...items, t]);
    setV("");
  };
  return (
    <div>
      <div className="mb-1.5 text-sm font-medium text-muted">{label}</div>
      <ul className="mb-2 flex flex-wrap gap-2">
        {items.map((it) => (
          <li
            key={it}
            className="flex items-center gap-1 rounded-full bg-raised py-1 pr-1 pl-3 text-sm"
          >
            {it}
            <button
              type="button"
              aria-label={`Remove ${it}`}
              className="flex size-7 items-center justify-center rounded-full text-faint hover:bg-raised-2 hover:text-ink"
              onClick={() => onChange(items.filter((x) => x !== it))}
            >
              <X size={14} />
            </button>
          </li>
        ))}
        {!items.length && <li className="text-sm text-faint">None yet</li>}
      </ul>
      <div className="flex gap-2">
        <input
          aria-label={`Add to ${label}`}
          className="field"
          value={v}
          placeholder={placeholder}
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
        />
        <Button icon={<Plus size={16} />} onClick={add} disabled={!v.trim()}>
          Add
        </Button>
      </div>
    </div>
  );
}
