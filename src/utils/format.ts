import type { UnitSystem } from '@/types';
import { cmToDisplay, distanceUnit, kgToDisplay, kmToDisplay, lengthUnit, weightUnit } from './units';

const nf0 = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1, minimumFractionDigits: 1 });

export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function fmtInt(v: number | undefined | null, empty = '—'): string {
  return isNum(v) ? nf0.format(Math.round(v)) : empty;
}

export function fmt1(v: number | undefined | null, empty = '—'): string {
  return isNum(v) ? nf1.format(v) : empty;
}

export function fmtSigned(v: number | undefined | null, dp = 0, empty = '—'): string {
  if (!isNum(v)) return empty;
  const r = dp === 0 ? Math.round(v) : Math.round(v * 10 ** dp) / 10 ** dp;
  const s = dp === 0 ? nf0.format(Math.abs(r)) : nf1.format(Math.abs(r));
  if (r === 0) return dp === 0 ? '0' : nf1.format(0);
  return `${r > 0 ? '+' : '−'}${s}`;
}

export function fmtWeight(kg: number | undefined | null, u: UnitSystem, withUnit = true): string {
  if (!isNum(kg)) return '—';
  return `${fmt1(kgToDisplay(kg, u))}${withUnit ? ` ${weightUnit(u)}` : ''}`;
}

export function fmtWeightDelta(kg: number | undefined | null, u: UnitSystem, withUnit = true): string {
  if (!isNum(kg)) return '—';
  return `${fmtSigned(kgToDisplay(kg, u), 1)}${withUnit ? ` ${weightUnit(u)}` : ''}`;
}

export function fmtLength(cm: number | undefined | null, u: UnitSystem, withUnit = true): string {
  if (!isNum(cm)) return '—';
  return `${fmt1(cmToDisplay(cm, u))}${withUnit ? ` ${lengthUnit(u)}` : ''}`;
}

export function fmtLengthDelta(cm: number | undefined | null, u: UnitSystem): string {
  if (!isNum(cm)) return '—';
  return `${fmtSigned(cmToDisplay(cm, u), 1)} ${lengthUnit(u)}`;
}

export function fmtDistance(km: number | undefined | null, u: UnitSystem): string {
  if (!isNum(km)) return '—';
  return `${fmt1(kmToDisplay(km, u))} ${distanceUnit(u)}`;
}

export function fmtHours(h: number | undefined | null): string {
  if (!isNum(h)) return '—';
  const hrs = Math.floor(h);
  const mins = Math.round((h - hrs) * 60);
  if (mins === 60) return `${hrs + 1}h`;
  return mins ? `${hrs}h ${mins}m` : `${hrs}h`;
}

export function fmtMinutes(m: number | undefined | null): string {
  if (!isNum(m)) return '—';
  if (m < 60) return `${Math.round(m)} min`;
  return fmtHours(m / 60);
}

export function fmtBytes(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 ** 2) return `${(b / 1024).toFixed(0)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  return `${(b / 1024 ** 3).toFixed(2)} GB`;
}

export function plural(n: number, word: string, pluralWord = `${word}s`): string {
  return `${n} ${n === 1 ? word : pluralWord}`;
}
