import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

export function Card({ children, className = '', raised, as: As = 'section', ...rest }: { children: ReactNode; className?: string; raised?: boolean; as?: 'section' | 'div' | 'article'; 'aria-label'?: string; 'aria-labelledby'?: string }) {
  return (
    <As className={`${raised ? 'card-raised' : 'card'} min-w-0 p-4 sm:p-5 ${className}`} {...rest}>
      {children}
    </As>
  );
}

export function CardHeader({ title, icon, action, to, sub, id }: { title: ReactNode; icon?: ReactNode; action?: ReactNode; to?: string; sub?: ReactNode; id?: string }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className="flex items-center gap-2 text-[15px] font-semibold text-ink">
          {icon && <span className="text-muted">{icon}</span>}
          {title}
        </h2>
        {sub && <p className="mt-0.5 text-xs text-faint">{sub}</p>}
      </div>
      {action}
      {to && !action && (
        <Link to={to} className="-mt-1 -mr-2 flex min-h-9 items-center gap-0.5 rounded-lg px-2 text-xs font-medium text-muted hover:text-ink">
          Details <ChevronRight size={14} />
        </Link>
      )}
    </div>
  );
}

export function Stat({ label, value, unit, sub, tone, size = 'md' }: { label: ReactNode; value: ReactNode; unit?: ReactNode; sub?: ReactNode; tone?: 'lime' | 'cyan' | 'amber' | 'red' | 'green'; size?: 'sm' | 'md' | 'lg' }) {
  const toneCls = tone ? { lime: 'text-lime', cyan: 'text-cyan', amber: 'text-amber', red: 'text-red', green: 'text-green' }[tone] : 'text-ink';
  const sz = { sm: 'text-xl', md: 'text-[1.7rem]', lg: 'text-5xl' }[size];
  return (
    <div className="min-w-0">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className={`mt-1 flex items-baseline gap-1 ${toneCls}`}>
        <span className={`display ${sz}`}>{value}</span>
        {unit && <span className="text-sm font-medium text-faint">{unit}</span>}
      </div>
      {sub && <div className="mt-0.5 text-xs text-faint">{sub}</div>}
    </div>
  );
}

export function Badge({ children, tone = 'neutral', className = '' }: { children: ReactNode; tone?: 'neutral' | 'lime' | 'cyan' | 'amber' | 'red' | 'green'; className?: string }) {
  const t = {
    neutral: 'bg-raised-2 text-muted',
    lime: 'bg-lime/15 text-lime',
    cyan: 'bg-cyan/15 text-cyan',
    amber: 'bg-amber/15 text-amber',
    red: 'bg-red/15 text-red',
    green: 'bg-green/15 text-green',
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${t} ${className}`}>{children}</span>;
}

export function PageHeader({ title, sub, action, back }: { title: ReactNode; sub?: ReactNode; action?: ReactNode; back?: ReactNode }) {
  return (
    <header className="mb-5 flex items-end justify-between gap-3 pt-2">
      <div className="min-w-0">
        {back}
        <h1 className="text-[1.75rem] font-extrabold sm:text-3xl">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
      </div>
      {action && <div className="flex shrink-0 gap-2">{action}</div>}
    </header>
  );
}

export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="mb-1 -ml-1 inline-flex min-h-9 items-center gap-1 rounded-lg px-1 text-sm text-muted hover:text-ink">
      <ChevronRight size={16} className="rotate-180" /> {label}
    </Link>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs, label }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: string }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="scrollbar-none -mx-4 mb-4 flex gap-1 overflow-x-auto px-4">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          type="button"
          aria-selected={t.value === value}
          onClick={() => onChange(t.value)}
          className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-medium transition-colors ${t.value === value ? 'bg-ink text-bg' : 'bg-surface text-muted hover:text-ink'}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
