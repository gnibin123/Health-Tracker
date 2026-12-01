import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { LocalDate } from '@/types';

export type QuickKind = 'checkin' | 'weight' | 'food' | 'measure' | 'activity';
interface QuickState {
  kind?: QuickKind;
  date?: LocalDate;
  step?: number;
  /** Existing record to edit (activity sheet). */
  id?: string;
}
interface QuickApi {
  state: QuickState;
  open: (kind: QuickKind, opts?: { date?: LocalDate; step?: number; id?: string }) => void;
  close: () => void;
}

const Ctx = createContext<QuickApi | null>(null);

export function QuickActionsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<QuickState>({});
  const open = useCallback<QuickApi['open']>((kind, opts) => setState({ kind, ...opts }), []);
  const close = useCallback(() => setState({}), []);
  const api = useMemo(() => ({ state, open, close }), [state, open, close]);
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useQuickActions() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useQuickActions outside provider');
  return c;
}
