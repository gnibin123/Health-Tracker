import { isNum } from './format';

export function mean(values: (number | undefined | null)[]): number | undefined {
  const xs = values.filter(isNum);
  if (!xs.length) return undefined;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

export function sum(values: (number | undefined | null)[]): number | undefined {
  const xs = values.filter(isNum);
  if (!xs.length) return undefined;
  return xs.reduce((a, b) => a + b, 0);
}

export interface Regression {
  slope: number;
  intercept: number;
  /** Standard error of the slope (undefined with < 3 points). */
  slopeSE?: number;
  n: number;
}

/** Ordinary least squares on (x, y) points. */
export function linearRegression(points: { x: number; y: number }[]): Regression | undefined {
  const n = points.length;
  if (n < 2) return undefined;
  const mx = points.reduce((a, p) => a + p.x, 0) / n;
  const my = points.reduce((a, p) => a + p.y, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (const p of points) {
    sxx += (p.x - mx) ** 2;
    sxy += (p.x - mx) * (p.y - my);
  }
  if (sxx === 0) return undefined;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  let slopeSE: number | undefined;
  if (n >= 3) {
    const sse = points.reduce((a, p) => a + (p.y - (intercept + slope * p.x)) ** 2, 0);
    slopeSE = Math.sqrt(sse / (n - 2) / sxx);
  }
  return { slope, intercept, slopeSE, n };
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
