import { createContext, useContext, type ReactNode } from 'react';
import type { UserSettings } from '@/types';

const SettingsCtx = createContext<UserSettings | null>(null);

export function SettingsProvider({ settings, children }: { settings: UserSettings; children: ReactNode }) {
  return <SettingsCtx.Provider value={settings}>{children}</SettingsCtx.Provider>;
}

export function useSettings(): UserSettings {
  const s = useContext(SettingsCtx);
  if (!s) throw new Error('useSettings must be used inside SettingsProvider');
  return s;
}
