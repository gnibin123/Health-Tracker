/**
 * Unsaved form drafts. A per-device convenience only, so localStorage is fine;
 * every access is guarded because storage may be unavailable.
 */
const PREFIX = 'cuttrack:draft:';

export function loadDraft<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

export function saveDraft(key: string, value: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export function clearDraft(key: string) {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    /* ignore */
  }
}

const PREF = 'cuttrack:pref:';
export function loadPref<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREF + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
export function savePref(key: string, value: unknown) {
  try {
    localStorage.setItem(PREF + key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}
