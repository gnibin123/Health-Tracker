import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, Info, TriangleAlert, X } from 'lucide-react';

type Tone = 'success' | 'info' | 'error';
interface ToastItem {
  id: number;
  message: string;
  tone: Tone;
  action?: { label: string; onClick: () => void | Promise<void> };
}

interface ToastApi {
  show: (message: string, opts?: { tone?: Tone; action?: ToastItem['action']; duration?: number }) => void;
  error: (err: unknown) => void;
}

const Ctx = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const n = useRef(0);
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const show = useCallback<ToastApi['show']>(
    (message, opts = {}) => {
      const id = ++n.current;
      setItems((xs) => [...xs.slice(-2), { id, message, tone: opts.tone ?? 'success', action: opts.action }]);
      setTimeout(() => dismiss(id), opts.duration ?? (opts.action ? 7000 : 3500));
    },
    [dismiss],
  );
  const error = useCallback((err: unknown) => show(err instanceof Error ? err.message : String(err), { tone: 'error', duration: 8000 }), [show]);
  const api = useMemo(() => ({ show, error }), [show, error]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6">
        {items.map((t) => (
          <div key={t.id} role={t.tone === 'error' ? 'alert' : 'status'} className="pointer-events-auto flex w-full max-w-md animate-rise items-center gap-3 rounded-2xl border border-line bg-raised-2 py-2.5 pr-2 pl-4 shadow-2xl shadow-black/40">
            <span className={t.tone === 'error' ? 'text-red' : t.tone === 'info' ? 'text-cyan' : 'text-lime'}>
              {t.tone === 'error' ? <TriangleAlert size={18} /> : t.tone === 'info' ? <Info size={18} /> : <Check size={18} />}
            </span>
            <p className="flex-1 text-sm">{t.message}</p>
            {t.action && (
              <button
                type="button"
                className="min-h-9 rounded-lg px-3 text-sm font-semibold text-lime hover:bg-raised"
                onClick={async () => {
                  dismiss(t.id);
                  try {
                    await t.action!.onClick();
                  } catch (e) {
                    error(e);
                  }
                }}
              >
                {t.action.label}
              </button>
            )}
            <button type="button" aria-label="Dismiss" className="flex size-9 items-center justify-center rounded-lg text-faint hover:text-ink" onClick={() => dismiss(t.id)}>
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): ToastApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('useToast outside ToastProvider');
  return c;
}
