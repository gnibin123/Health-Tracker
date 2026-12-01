import { useEffect, useState } from 'react';
import type { BalanceState } from '@/calculations/energy';
import { isNum } from '@/utils/format';
import { clamp } from '@/utils/stats';

const START = 150; // degrees, SVG coordinate space (0 = 3 o'clock)
const SWEEP = 240;

function polar(cx: number, cy: number, r: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

function arc(cx: number, cy: number, r: number, from: number, to: number) {
  if (to - from <= 0.01) return '';
  const a = polar(cx, cy, r, from);
  const b = polar(cx, cy, r, to);
  return `M ${a.x} ${a.y} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${b.x} ${b.y}`;
}

/**
 * The energy-balance gauge. Lime = eaten, hatched cyan "//" = estimated deficit
 * (the cut), amber = estimated surplus. Ticks mark the intake target and the
 * estimated expenditure.
 */
export function EnergyGauge({ intake, expenditure, target, state }: { intake?: number; expenditure?: number; target?: number; state?: BalanceState }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setT(1));
    return () => cancelAnimationFrame(id);
  }, [intake, expenditure]);

  const size = 260;
  const cx = size / 2;
  const cy = size / 2 + 6;
  const r = 104;
  const w = 16;
  const max = Math.max(1000, ...[intake, expenditure, target].filter(isNum)) * 1.1;
  const deg = (v: number) => START + SWEEP * clamp(v / max, 0, 1);
  const i = isNum(intake) ? intake * t : 0;

  const tick = (v: number, color: string, len = 14) => {
    const a = polar(cx, cy, r - w / 2 - 4, deg(v));
    const b = polar(cx, cy, r + w / 2 + len - 10, deg(v));
    return <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={3} strokeLinecap="round" />;
  };

  return (
    <svg viewBox={`0 0 ${size} ${size - 34}`} className="w-full max-w-[300px]" aria-hidden>
      <defs>
        <pattern id="cut-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
          <rect width="7" height="7" fill="rgb(94 200 229 / 0.12)" />
          <rect width="2.4" height="7" fill="var(--color-cyan)" />
        </pattern>
      </defs>
      <path d={arc(cx, cy, r, START, START + SWEEP)} fill="none" stroke="var(--color-raised-2)" strokeWidth={w} strokeLinecap="round" />
      {isNum(intake) && isNum(expenditure) && state === 'deficit' && (
        <path d={arc(cx, cy, r, deg(i), deg(expenditure))} fill="none" stroke="url(#cut-hatch)" strokeWidth={w} style={{ transition: 'all 700ms' }} />
      )}
      {isNum(intake) && intake > 0 && (
        <path
          d={arc(cx, cy, r, START, deg(isNum(expenditure) && state === 'surplus' ? Math.min(i, expenditure) : i))}
          fill="none"
          stroke="var(--color-lime)"
          strokeWidth={w}
          strokeLinecap="round"
        />
      )}
      {isNum(intake) && isNum(expenditure) && state === 'surplus' && <path d={arc(cx, cy, r, deg(expenditure), deg(i))} fill="none" stroke="var(--color-amber)" strokeWidth={w} strokeLinecap="round" />}
      {isNum(target) && tick(target, 'var(--color-ink)')}
      {isNum(expenditure) && tick(expenditure, 'var(--color-cyan)', 18)}
    </svg>
  );
}
