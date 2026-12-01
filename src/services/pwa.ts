/** Service worker registration with an "update available" signal for the UI. */
type Listener = () => void;
let updateFn: ((reload?: boolean) => Promise<void>) | undefined;
let needRefresh = false;
let offlineReady = false;
const listeners = new Set<Listener>();
let snapshot = { needRefresh, offlineReady };
const emit = () => {
  snapshot = { needRefresh, offlineReady };
  listeners.forEach((l) => l());
};

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  import('virtual:pwa-register')
    .then(({ registerSW }) => {
      updateFn = registerSW({
        onNeedRefresh() {
          needRefresh = true;
          emit();
        },
        onOfflineReady() {
          offlineReady = true;
          emit();
        },
      });
    })
    .catch(() => undefined);
}

/** Stable snapshot for useSyncExternalStore. */
export const pwaState = () => snapshot;
export const subscribePwa = (l: Listener) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const applyUpdate = () => updateFn?.(true);
