export interface StorageInfo {
  usage?: number;
  quota?: number;
  persisted?: boolean;
}

export async function storageInfo(): Promise<StorageInfo> {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (!nav?.storage?.estimate) return {};
  const [est, persisted] = await Promise.all([nav.storage.estimate(), nav.storage.persisted?.() ?? Promise.resolve(undefined)]);
  return { usage: est.usage, quota: est.quota, persisted };
}

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export const PHOTO_WARN_BYTES = 150 * 1024 * 1024;
