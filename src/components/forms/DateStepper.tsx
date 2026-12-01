import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { LocalDate } from '@/types';
import { addDays, relativeDayLabel } from '@/utils/dates';
import { useToday } from '@/hooks/useToday';

/** Previous/next day plus a native date picker for jumping to any past day. */
export function DateStepper({ value, onChange, className = '' }: { value: LocalDate; onChange: (d: LocalDate) => void; className?: string }) {
  const today = useToday();
  return (
    <div className={`flex items-center gap-1 rounded-2xl bg-surface p-1 ring-1 ring-line-soft ${className}`}>
      <button type="button" aria-label="Previous day" onClick={() => onChange(addDays(value, -1))} className="flex size-10 items-center justify-center rounded-xl text-muted hover:bg-raised hover:text-ink">
        <ChevronLeft size={18} />
      </button>
      <label className="relative flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-xl px-2 text-sm font-semibold hover:bg-raised">
        <span>{relativeDayLabel(value, today)}</span>
        <input
          type="date"
          aria-label="Choose date"
          className="absolute inset-0 cursor-pointer opacity-0"
          value={value}
          max={today}
          onChange={(e) => e.target.value && onChange(e.target.value > today ? today : e.target.value)}
        />
      </label>
      <button type="button" aria-label="Next day" disabled={value >= today} onClick={() => onChange(addDays(value, 1))} className="flex size-10 items-center justify-center rounded-xl text-muted hover:bg-raised hover:text-ink disabled:opacity-30">
        <ChevronRight size={18} />
      </button>
    </div>
  );
}
