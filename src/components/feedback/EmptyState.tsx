import type { ReactNode } from 'react';

/** Friendly placeholder for screens and charts with no data yet. */
export function EmptyState({ icon, title, children, action, compact }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={`flex flex-col items-center text-center ${compact ? 'gap-2 px-4 py-6' : 'gap-3 px-6 py-10'}`}>
      {icon && (
        <div className="relative flex size-14 items-center justify-center rounded-2xl bg-raised text-lime">
          {icon}
          <span aria-hidden className="absolute -right-1 -bottom-1 text-xs font-black text-cyan wide">//</span>
        </div>
      )}
      <h3 className="text-base font-semibold">{title}</h3>
      {children && <div className="max-w-sm text-sm text-muted">{children}</div>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
