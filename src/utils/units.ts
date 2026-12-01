import type { UnitSystem } from '@/types';

export const KG_PER_LB = 0.45359237;
export const CM_PER_IN = 2.54;
export const KM_PER_MI = 1.609344;

export const weightUnit = (u: UnitSystem) => (u === 'imperial' ? 'lb' : 'kg');
export const lengthUnit = (u: UnitSystem) => (u === 'imperial' ? 'in' : 'cm');
export const distanceUnit = (u: UnitSystem) => (u === 'imperial' ? 'mi' : 'km');

export const kgToDisplay = (kg: number, u: UnitSystem) => (u === 'imperial' ? kg / KG_PER_LB : kg);
export const displayToKg = (v: number, u: UnitSystem) => (u === 'imperial' ? v * KG_PER_LB : v);
export const cmToDisplay = (cm: number, u: UnitSystem) => (u === 'imperial' ? cm / CM_PER_IN : cm);
export const displayToCm = (v: number, u: UnitSystem) => (u === 'imperial' ? v * CM_PER_IN : v);
export const kmToDisplay = (km: number, u: UnitSystem) => (u === 'imperial' ? km / KM_PER_MI : km);
export const displayToKm = (v: number, u: UnitSystem) => (u === 'imperial' ? v * KM_PER_MI : v);

export function round(v: number, dp = 1): number {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}

/** Map an optional value through a converter, preserving `undefined`. */
export function mapOpt<T>(v: number | undefined, fn: (n: number) => T): T | undefined {
  return v === undefined || v === null || Number.isNaN(v) ? undefined : fn(v);
}
