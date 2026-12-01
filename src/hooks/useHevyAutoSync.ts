import { useEffect, useRef } from 'react';
import { useToast } from '@/components/feedback/Toast';
import { describeResult, syncHevy } from '@/services/hevy/sync';
import { useSettings } from './useSettings';

const MIN_GAP_MS = 30 * 60 * 1000;

/** Background sync on open / return to foreground — only if the user connected Hevy and kept auto-sync on. */
export function useHevyAutoSync() {
  const s = useSettings();
  const toast = useToast();
  const hv = s.hevy;
  const latest = useRef(hv);
  latest.current = hv;

  useEffect(() => {
    const maybeSync = () => {
      const h = latest.current;
      if (!h?.apiKey || !h.autoSync || document.visibilityState !== 'visible' || !navigator.onLine) return;
      if (h.lastSyncAt && Date.now() - new Date(h.lastSyncAt).getTime() < MIN_GAP_MS) return;
      if (h.lastError && /rejected the API key/.test(h.lastError)) return; // wait for the user to reconnect
      syncHevy()
        .then((r) => {
          if (r.added || r.updated || r.deleted || r.weighIns || r.measurements) toast.show(describeResult(r));
        })
        .catch((e) => toast.show(`Hevy sync failed: ${e instanceof Error ? e.message : e}`, { tone: 'error' }));
    };
    const t = setTimeout(maybeSync, 1500);
    document.addEventListener('visibilitychange', maybeSync);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', maybeSync);
    };
  }, [toast]);
}
