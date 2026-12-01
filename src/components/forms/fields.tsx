import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useSettings } from '@/hooks/useSettings';
import { cmToDisplay, displayToCm, displayToKg, kgToDisplay, lengthUnit, round, weightUnit } from '@/utils/units';
import { useValidityReporter } from './validity';

export function FieldLabel({ htmlFor, children, hint }: { htmlFor?: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-1.5 flex items-baseline justify-between gap-2">
      <label htmlFor={htmlFor} className="text-sm font-medium text-muted">
        {children}
      </label>
      {hint && <span className="text-xs text-faint">{hint}</span>}
    </div>
  );
}

const fmtInput = (v: number | undefined, decimals: number) => (v === undefined ? '' : String(round(v, decimals)));

export interface NumberFieldProps {
  label: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  unit?: string;
  min?: number;
  max?: number;
  decimals?: number;
  step?: number;
  placeholder?: string;
  hint?: ReactNode;
  autoFocus?: boolean;
  stepper?: boolean;
  hideLabel?: boolean;
  className?: string;
  inputClassName?: string;
  id?: string;
}

/**
 * Numeric input that keeps "empty" distinct from zero. Uses the numeric keyboard on
 * mobile, validates range inline, and only emits valid values (empty → undefined).
 */
export function NumberField({
  label,
  value,
  onChange,
  unit,
  min = 0,
  max,
  decimals = 1,
  step,
  placeholder,
  hint,
  autoFocus,
  stepper,
  hideLabel,
  className = '',
  inputClassName = '',
  id: idProp,
}: NumberFieldProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const [text, setText] = useState(fmtInput(value, decimals));
  const [error, setError] = useState<string>();
  // True only while the user is typing; external value changes (e.g. data that
  // finishes loading after an autofocus) still sync into a focused-but-untouched field.
  const typing = useRef(false);
  const report = useValidityReporter();

  useEffect(() => {
    if (!typing.current) {
      setText(fmtInput(value, decimals));
      setError(undefined);
    }
  }, [value, decimals]);

  useEffect(() => () => report?.(id, true), [id, report]);

  const commit = (raw: string) => {
    typing.current = true;
    setText(raw);
    const t = raw.trim().replace(',', '.');
    if (t === '') {
      setError(undefined);
      report?.(id, true);
      onChange(undefined);
      return;
    }
    const n = Number(t);
    let err: string | undefined;
    if (!Number.isFinite(n)) err = 'Enter a number';
    else if (n < min) err = `Must be at least ${min}`;
    else if (max !== undefined && n > max) err = `Must be ${max} or less`;
    else if (decimals === 0 && !Number.isInteger(n)) err = 'Whole numbers only';
    setError(err);
    report?.(id, !err);
    if (!err) onChange(n);
  };

  const bump = (dir: 1 | -1) => {
    const s = step ?? (decimals === 0 ? 1 : 0.1);
    const next = round((value ?? (min > 0 ? min : 0)) + dir * s, decimals);
    if (next < min || (max !== undefined && next > max)) return;
    setText(fmtInput(next, decimals));
    setError(undefined);
    report?.(id, true);
    onChange(next);
  };

  return (
    <div className={className}>
      {!hideLabel && (
        <FieldLabel htmlFor={id} hint={hint}>
          {label}
        </FieldLabel>
      )}
      <div className="flex items-stretch gap-1.5">
        {stepper && (
          <button type="button" aria-label={`Decrease ${label}`} onClick={() => bump(-1)} className="flex w-11 shrink-0 items-center justify-center rounded-xl bg-raised text-muted hover:text-ink">
            <Minus size={18} />
          </button>
        )}
        <div className="relative min-w-0 flex-1">
          <input
            id={id}
            type="text"
            inputMode={decimals === 0 ? 'numeric' : 'decimal'}
            pattern={decimals === 0 ? '[0-9]*' : undefined}
            autoComplete="off"
            enterKeyHint="next"
            aria-label={hideLabel ? label : undefined}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-err` : undefined}
            autoFocus={autoFocus}
            className={`field text-lg ${unit ? 'pr-14' : ''} ${inputClassName}`}
            value={text}
            placeholder={placeholder ?? '—'}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={() => {
              typing.current = false;
              if (!error) setText(fmtInput(value, decimals));
            }}
            onChange={(e) => commit(e.target.value)}
          />
          {unit && <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-sm text-faint">{unit}</span>}
        </div>
        {stepper && (
          <button type="button" aria-label={`Increase ${label}`} onClick={() => bump(1)} className="flex w-11 shrink-0 items-center justify-center rounded-xl bg-raised text-muted hover:text-ink">
            <Plus size={18} />
          </button>
        )}
      </div>
      {error && (
        <p id={`${id}-err`} role="alert" className="mt-1 text-xs text-red">
          {error}
        </p>
      )}
    </div>
  );
}

/** Weight stored in kg, shown in the user's unit. */
export function WeightField({ value, onChange, label = 'Weight', ...rest }: Omit<NumberFieldProps, 'unit' | 'label'> & { label?: string }) {
  const { units } = useSettings();
  const lim = units === 'imperial' ? 900 : 400;
  return (
    <NumberField
      label={label}
      unit={weightUnit(units)}
      max={lim}
      decimals={1}
      {...rest}
      value={value === undefined ? undefined : round(kgToDisplay(value, units), 1)}
      onChange={(v) => onChange(v === undefined ? undefined : displayToKg(v, units))}
    />
  );
}

/** Length stored in cm, shown in the user's unit. */
export function LengthField({ value, onChange, label, ...rest }: Omit<NumberFieldProps, 'unit'>) {
  const { units } = useSettings();
  return (
    <NumberField
      label={label}
      unit={lengthUnit(units)}
      max={units === 'imperial' ? 120 : 300}
      decimals={1}
      {...rest}
      value={value === undefined ? undefined : round(cmToDisplay(value, units), 1)}
      onChange={(v) => onChange(v === undefined ? undefined : displayToCm(v, units))}
    />
  );
}

export function TextField({ label, value, onChange, placeholder, hideLabel, multiline, className = '', maxLength = 500 }: { label: string; value: string | undefined; onChange: (v: string) => void; placeholder?: string; hideLabel?: boolean; multiline?: boolean; className?: string; maxLength?: number }) {
  const id = useId();
  return (
    <div className={className}>
      {!hideLabel && <FieldLabel htmlFor={id}>{label}</FieldLabel>}
      {multiline ? (
        <textarea id={id} aria-label={hideLabel ? label : undefined} className="field min-h-20 resize-y" value={value ?? ''} placeholder={placeholder} maxLength={2000} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} aria-label={hideLabel ? label : undefined} className="field" value={value ?? ''} placeholder={placeholder} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}

export function SelectField<T extends string>({ label, value, onChange, options, hideLabel, className = '' }: { label: string; value: T | undefined; onChange: (v: T) => void; options: { value: T; label: string }[]; hideLabel?: boolean; className?: string }) {
  const id = useId();
  return (
    <div className={className}>
      {!hideLabel && <FieldLabel htmlFor={id}>{label}</FieldLabel>}
      <select id={id} aria-label={hideLabel ? label : undefined} className="field appearance-none bg-[length:16px] bg-[right_0.875rem_center] bg-no-repeat pr-10" style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23a3aab2' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }} value={value ?? ''} onChange={(e) => onChange(e.target.value as T)}>
        {value === undefined && <option value="">Choose…</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Segmented<T extends string | number>({ label, value, onChange, options, size = 'md', className = '' }: { label: string; value: T | undefined; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; size?: 'sm' | 'md'; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex rounded-xl bg-bg p-1 ring-1 ring-line ${className}`}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`flex-1 rounded-lg px-2 font-medium transition-colors ${size === 'sm' ? 'min-h-8 text-xs' : 'min-h-10 text-sm'} ${active ? 'bg-raised-2 text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const RATING_WORDS: Record<string, string[]> = {
  default: ['Very low', 'Low', 'OK', 'Good', 'Great'],
  inverse: ['None', 'Mild', 'Moderate', 'High', 'Very high'],
};

/** 1–5 scale. Tapping the selected value clears it (missing ≠ zero). */
export function Rating({ label, value, onChange, scale = 'default' }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void; scale?: 'default' | 'inverse' }) {
  const words = RATING_WORDS[scale];
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-sm font-medium text-muted" id={`${label}-l`}>
          {label}
        </span>
        <span className="text-xs text-faint">{value ? words[value - 1] : 'Not set'}</span>
      </div>
      <div role="radiogroup" aria-labelledby={`${label}-l`} className="grid grid-cols-5 gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => {
          const active = value === n;
          const tint = scale === 'inverse' ? (n >= 4 ? 'bg-amber text-bg' : 'bg-cyan text-bg') : n >= 4 ? 'bg-lime text-lime-ink' : 'bg-cyan text-bg';
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={`${n} — ${words[n - 1]}`}
              onClick={() => onChange(active ? undefined : n)}
              className={`min-h-11 rounded-xl text-base font-semibold transition-colors ${active ? tint : 'bg-raised text-muted hover:text-ink'}`}
            >
              {n}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Toggle({ label, checked, onChange, description }: { label: string; checked: boolean; onChange: (v: boolean) => void; description?: ReactNode }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <div className="min-w-0">
        <label htmlFor={id} className="text-[15px] text-ink">
          {label}
        </label>
        {description && <p className="text-xs text-faint">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? 'bg-lime' : 'bg-raised-2'}`}
      >
        <span className={`absolute top-1 size-5 rounded-full transition-all ${checked ? 'left-6 bg-lime-ink' : 'left-1 bg-muted'}`} />
      </button>
    </div>
  );
}

export function Chips({ label, options, selected, onToggle }: { label: string; options: string[]; selected: string[]; onToggle: (v: string) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = selected.includes(o);
        return (
          <button
            key={o}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(o)}
            className={`min-h-10 rounded-full px-4 text-sm font-medium transition-colors ${on ? 'bg-lime text-lime-ink' : 'bg-raised text-muted hover:text-ink'}`}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}
