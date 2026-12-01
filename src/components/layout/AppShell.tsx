import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Activity, BarChart3, CalendarRange, Database, Dumbbell, Footprints, LayoutGrid, Moon, Plus, Ruler, Salad, Scale, Settings, Sun, Trophy, Utensils, X } from 'lucide-react';
import { Logo } from './Logo';
import { useQuickActions } from './QuickActions';
import { useHevyAutoSync } from '@/hooks/useHevyAutoSync';

const PRIMARY = [
  { to: '/', label: 'Today', icon: Sun, end: true },
  { to: '/nutrition', label: 'Nutrition', icon: Salad },
  { to: '/train', label: 'Train', icon: Dumbbell },
  { to: '/progress', label: 'Progress', icon: BarChart3 },
  { to: '/more', label: 'More', icon: LayoutGrid },
];

export const MORE_LINKS = [
  { to: '/review', label: 'Weekly review', icon: CalendarRange, desc: 'Last 7 days, coach insights, 30-day overview' },
  { to: '/measurements', label: 'Measurements', icon: Ruler, desc: 'Waist, chest, arms and photos' },
  { to: '/activity', label: 'Activity', icon: Footprints, desc: 'Steps, cardio and sessions' },
  { to: '/recovery', label: 'Recovery', icon: Moon, desc: 'Sleep, energy, soreness, stress' },
  { to: '/achievements', label: 'Milestones', icon: Trophy, desc: 'Streaks, badges and records' },
  { to: '/settings', label: 'Settings', icon: Settings, desc: 'Targets, units, calculations' },
  { to: '/data', label: 'Data management', icon: Database, desc: 'Backup, import, export, delete' },
];

const MORE_PATHS = ['/more', ...MORE_LINKS.map((l) => l.to)];

function FabMenu() {
  const [open, setOpen] = useState(false);
  const qa = useQuickActions();
  const nav = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onClick = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);
  const items = [
    { label: 'Log weight', icon: Scale, run: () => qa.open('weight') },
    { label: 'Add food / macros', icon: Utensils, run: () => qa.open('food') },
    { label: 'Log workout', icon: Dumbbell, run: () => nav('/train?start=1') },
    { label: 'Add measurements', icon: Ruler, run: () => qa.open('measure') },
    { label: 'Log activity', icon: Activity, run: () => qa.open('activity') },
  ];
  return (
    <div ref={ref} className="fixed right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 flex flex-col items-end gap-2 lg:right-8 lg:bottom-8">
      {open && (
        <ul className="mb-1 flex animate-rise flex-col items-end gap-2" role="menu" aria-label="Quick actions">
          {items.map((it) => (
            <li key={it.label} role="none">
              <button
                role="menuitem"
                type="button"
                onClick={() => {
                  setOpen(false);
                  it.run();
                }}
                className="flex min-h-12 items-center gap-3 rounded-2xl border border-line bg-raised-2 py-2 pr-4 pl-3 text-sm font-medium shadow-xl shadow-black/40 hover:border-lime/50"
              >
                <span className="flex size-8 items-center justify-center rounded-xl bg-bg text-lime">
                  <it.icon size={17} />
                </span>
                {it.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        aria-label={open ? 'Close quick actions' : 'Quick actions'}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
        className="flex size-14 items-center justify-center rounded-2xl bg-lime text-lime-ink shadow-lg shadow-lime/20 transition-transform active:scale-95"
      >
        {open ? <X size={24} /> : <Plus size={26} strokeWidth={2.5} />}
      </button>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const loc = useLocation();
  const moreActive = MORE_PATHS.some((p) => loc.pathname.startsWith(p));
  const hideFab = ['/train/session', '/log', '/settings'].some((p) => loc.pathname.startsWith(p));
  useHevyAutoSync();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);

  return (
    <div className="min-h-dvh lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded-lg focus:bg-lime focus:px-3 focus:py-2 focus:text-lime-ink">
        Skip to content
      </a>
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line-soft bg-surface/60 px-3 py-5 lg:flex">
        <div className="px-3 pb-6 text-xl">
          <Logo />
        </div>
        <nav aria-label="Main" className="flex flex-col gap-1">
          {PRIMARY.filter((p) => p.to !== '/more').map((p) => (
            <NavLink key={p.to} to={p.to} end={p.end} className={({ isActive }) => `flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition-colors ${isActive ? 'bg-lime text-lime-ink' : 'text-muted hover:bg-raised hover:text-ink'}`}>
              <p.icon size={19} />
              {p.label}
            </NavLink>
          ))}
          <div className="mt-5 mb-1 px-3 text-xs font-semibold text-faint">More</div>
          {MORE_LINKS.map((p) => (
            <NavLink key={p.to} to={p.to} className={({ isActive }) => `flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors ${isActive ? 'bg-raised text-ink' : 'text-muted hover:bg-raised hover:text-ink'}`}>
              <p.icon size={17} />
              {p.label}
            </NavLink>
          ))}
        </nav>
        <p className="mt-auto px-3 text-xs leading-relaxed text-faint">Stored only on this device. Back up from Data management.</p>
      </aside>

      <main id="main" className="mx-auto w-full max-w-5xl min-w-0 flex-1 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[calc(7rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-10 lg:pt-8 lg:pb-16">
        {children}
      </main>

      {!hideFab && <FabMenu />}

      {/* Mobile bottom nav */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line-soft bg-bg/90 pb-safe backdrop-blur-lg lg:hidden">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {PRIMARY.map((p) => {
            const forceActive = p.to === '/more' && moreActive;
            return (
              <li key={p.to}>
                <NavLink
                  to={p.to}
                  end={p.end}
                  className={({ isActive }) => {
                    const on = isActive || forceActive;
                    return `flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${on ? 'text-lime' : 'text-faint hover:text-ink'}`;
                  }}
                >
                  {({ isActive }) => {
                    const on = isActive || forceActive;
                    return (
                      <>
                        <span className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${on ? 'bg-lime/15' : ''}`}>
                          <p.icon size={21} strokeWidth={on ? 2.4 : 2} />
                        </span>
                        {p.label}
                      </>
                    );
                  }}
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
