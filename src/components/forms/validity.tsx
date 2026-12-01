import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

interface ValidityCtx {
  report: (id: string, valid: boolean) => void;
  invalid: Set<string>;
}
const Ctx = createContext<ValidityCtx | null>(null);

/** Collects validity from fields inside it so a Save button can be disabled. */
export function ValidityScope({ children }: { children: ReactNode }) {
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const report = useCallback((id: string, valid: boolean) => {
    setInvalid((prev) => {
      if (valid === !prev.has(id)) return prev;
      const next = new Set(prev);
      if (valid) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const value = useMemo(() => ({ report, invalid }), [report, invalid]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useValidityReporter() {
  return useContext(Ctx)?.report;
}

export function useHasErrors() {
  const c = useContext(Ctx);
  return (c?.invalid.size ?? 0) > 0;
}
