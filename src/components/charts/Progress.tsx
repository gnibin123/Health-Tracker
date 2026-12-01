import { useEffect, useState, type ReactNode } from 'react';
import { clamp } from '@/utils/stats';

/** Circular progress. `value` is 0–1 (values above 1 show a full ring plus a marker). */
export function ProgressRing({ value, size = 64, stroke = 7, color = 'var(--color-lime)', track = 'var(--color-raised-2)', children, label }: { value: number | undefined; size?: number; stroke?: number; color?: string; track?: string; children?: ReactNode; label: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  // Start empty and fill on mount so a fresh save visibly animates.
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(clamp(value ?? 0, 0, 1)));
    return () => cancelAnimationFrame(id);
  }, [value]);
  const v = shown;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${label}: ${value === undefined ? 'no data' : `${Math.round((value ?? 0) * 100)}%`}`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
          style={{ transition: 'stroke-dashoffset 700ms cubic-bezier(0.22,1,0.36,1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}

export function ProgressBar({ value, color = 'bg-lime', className = '', label, height = 'h-2' }: { value: number | undefined; color?: string; className?: string; label: string; height?: string }) {
  const v = clamp(value ?? 0, 0, 1);
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} className={`${height} w-full overflow-hidden rounded-full bg-raised-2 ${className}`}>
      <div className={`h-full rounded-full ${color}`} style={{ width: `${v * 100}%`, transition: 'width 600ms cubic-bezier(0.22,1,0.36,1)' }} />
    </div>
  );
}

/** Small live indicator dot. */
export function PulseDot({ tone = 'lime' }: { tone?: 'lime' | 'cyan' | 'amber' }) {
  const c = { lime: 'bg-lime', cyan: 'bg-cyan', amber: 'bg-amber' }[tone];
  return <span aria-hidden className={`inline-block size-2 animate-pulse-dot rounded-full ${c}`} />;
}
