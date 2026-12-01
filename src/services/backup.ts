import JSZip from 'jszip';
import { CURRENT_SCHEMA_VERSION, db, describeDbError } from '@/database/db';
import type { ProgressPhoto, UserSettings } from '@/types';

/** Settings without credentials, for files that leave the app. */
export function stripSecrets(s: UserSettings): UserSettings {
  if (!s.hevy?.apiKey) return s;
  const { apiKey: _k, ...hevy } = s.hevy;
  void _k;
  return { ...s, hevy };
}
import { isLocalDate } from '@/utils/dates';

export const BACKUP_APP_ID = 'cut-track';
export const BACKUP_FORMAT = 1;

/** Tables included in a backup, in restore order. Photos are handled separately. */
export const BACKUP_TABLES = [
  'settings',
  'exercises',
  'templates',
  'plans',
  'overrides',
  'foodPresets',
  'dailyLogs',
  'weighIns',
  'measurements',
  'foodEntries',
  'sessions',
  'activities',
  'achievements',
  'meta',
] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];

export interface PhotoRef {
  id: string;
  localDate: string;
  category: ProgressPhoto['category'];
  mime: string;
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: string;
  file?: string;
  thumbFile?: string;
}

export interface BackupFile {
  app: typeof BACKUP_APP_ID;
  format: number;
  schemaVersion: number;
  exportedAt: string;
  data: Record<BackupTable, unknown[]>;
  photos: PhotoRef[];
  /** True when photos are listed as references only (JSON export). */
  photosOmitted?: boolean;
}

const photoRef = (p: ProgressPhoto, withFiles: boolean): PhotoRef => ({
  id: p.id,
  localDate: p.localDate,
  category: p.category,
  mime: p.mime,
  width: p.width,
  height: p.height,
  sizeBytes: p.sizeBytes,
  createdAt: p.createdAt,
  ...(withFiles ? { file: `photos/${p.id}.jpg`, thumbFile: `photos/${p.id}_thumb.jpg` } : {}),
});

export async function buildBackup(withPhotoFiles = false): Promise<{ backup: BackupFile; photos: ProgressPhoto[] }> {
  const data = {} as Record<BackupTable, unknown[]>;
  for (const t of BACKUP_TABLES) data[t] = await db.table(t).toArray();
  // Never write the Hevy API key into a backup file.
  data.settings = (data.settings as UserSettings[]).map(stripSecrets);
  const photos = await db.photos.toArray();
  return {
    backup: {
      app: BACKUP_APP_ID,
      format: BACKUP_FORMAT,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      data,
      photos: photos.map((p) => photoRef(p, withPhotoFiles)),
      photosOmitted: !withPhotoFiles && photos.length > 0 ? true : undefined,
    },
    photos,
  };
}

export async function exportJson(): Promise<Blob> {
  const { backup } = await buildBackup(false);
  return new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
}

/** Full archive: backup.json + every photo and thumbnail. */
export async function exportArchive(): Promise<Blob> {
  const { backup, photos } = await buildBackup(true);
  const zip = new JSZip();
  zip.file('backup.json', JSON.stringify(backup, null, 2));
  for (const p of photos) {
    zip.file(`photos/${p.id}.jpg`, p.blob);
    zip.file(`photos/${p.id}_thumb.jpg`, p.thumb);
  }
  return zip.generateAsync({ type: 'blob' });
}

// ——— Validation ———

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  counts: Partial<Record<BackupTable | 'photos', number>>;
  backup?: BackupFile;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const optNum = (v: unknown) => v === undefined || (typeof v === 'number' && Number.isFinite(v));

const NUMERIC_LOG_FIELDS = ['calories', 'protein', 'carbs', 'fat', 'fiber', 'waterL', 'steps', 'walkingKm', 'activeCalories', 'sleepHours', 'sleepQuality', 'energy', 'soreness', 'stress', 'restingHr', 'hrv', 'alcoholUnits'];
const SESSION_STATUS = new Set(['in_progress', 'completed', 'skipped']);
const PHOTO_CATS = new Set(['front', 'side', 'back']);

type Check = (r: Record<string, unknown>) => string | undefined;

const CHECKS: Record<BackupTable, Check> = {
  settings: (r) => (r.id !== 'user' ? 'settings record must have id "user"' : !isObj(r.calc) ? 'settings missing calculation preferences' : undefined),
  dailyLogs: (r) =>
    !isLocalDate(r.localDate)
      ? 'invalid localDate'
      : NUMERIC_LOG_FIELDS.find((k) => !optNum(r[k]))
        ? `non-numeric value in ${NUMERIC_LOG_FIELDS.find((k) => !optNum(r[k]))}`
        : undefined,
  weighIns: (r) => (!isStr(r.id) ? 'missing id' : !isLocalDate(r.localDate) ? 'invalid localDate' : typeof r.weightKg !== 'number' || !(r.weightKg > 0) ? 'invalid weightKg' : undefined),
  measurements: (r) => (!isStr(r.id) ? 'missing id' : !isLocalDate(r.localDate) ? 'invalid localDate' : undefined),
  foodEntries: (r) => (!isStr(r.id) ? 'missing id' : !isLocalDate(r.localDate) ? 'invalid localDate' : typeof r.foodName !== 'string' ? 'missing foodName' : !optNum(r.calories) ? 'invalid calories' : undefined),
  foodPresets: (r) => (!isStr(r.id) ? 'missing id' : !isStr(r.name) ? 'missing name' : !Array.isArray(r.items) ? 'items must be a list' : undefined),
  exercises: (r) => (!isStr(r.id) ? 'missing id' : !isStr(r.name) ? 'missing name' : undefined),
  templates: (r) => (!isStr(r.id) ? 'missing id' : !Array.isArray(r.exercises) ? 'exercises must be a list' : undefined),
  plans: (r) => (!isStr(r.id) ? 'missing id' : !Array.isArray(r.days) || r.days.length !== 7 ? 'plan must have 7 days' : undefined),
  overrides: (r) => (!isLocalDate(r.localDate) ? 'invalid localDate' : !isObj(r.day) ? 'missing day' : undefined),
  sessions: (r) =>
    !isStr(r.id)
      ? 'missing id'
      : !isLocalDate(r.localDate)
        ? 'invalid localDate'
        : !SESSION_STATUS.has(r.status as string)
          ? 'invalid status'
          : !Array.isArray(r.exercises)
            ? 'exercises must be a list'
            : undefined,
  activities: (r) => (!isStr(r.id) ? 'missing id' : !isLocalDate(r.localDate) ? 'invalid localDate' : !isStr(r.type) ? 'missing type' : !optNum(r.durationMin) ? 'invalid duration' : undefined),
  achievements: (r) => (!isStr(r.id) ? 'missing id' : undefined),
  meta: (r) => (!isStr(r.key) ? 'missing key' : undefined),
};

/** Validate an already-parsed backup. Nothing is written. */
export function validateBackup(raw: unknown): ValidationResult {
  const errors: string[] = [];
  const counts: ValidationResult['counts'] = {};
  if (!isObj(raw)) return { ok: false, errors: ['File is not a CUT//TRACK backup (expected a JSON object).'], counts };
  if (raw.app !== BACKUP_APP_ID) errors.push('File is not a CUT//TRACK backup (missing app identifier).');
  if (typeof raw.schemaVersion !== 'number') errors.push('Backup has no schema version.');
  else if (raw.schemaVersion > CURRENT_SCHEMA_VERSION) errors.push('Backup was made by a newer version of CUT//TRACK. Update the app first.');
  if (!isObj(raw.data)) {
    errors.push('Backup has no data section.');
    return { ok: false, errors, counts };
  }
  const data = raw.data as Record<string, unknown>;
  for (const t of BACKUP_TABLES) {
    const rows = data[t];
    if (rows === undefined) {
      counts[t] = 0;
      continue;
    }
    if (!Array.isArray(rows)) {
      errors.push(`${t}: expected a list.`);
      continue;
    }
    counts[t] = rows.length;
    rows.forEach((r, i) => {
      if (!isObj(r)) errors.push(`${t}[${i}]: not a record.`);
      else {
        const e = CHECKS[t](r);
        if (e) errors.push(`${t}[${i}]: ${e}.`);
      }
    });
  }
  // Unique-per-day tables must not contain duplicate dates.
  for (const t of ['weighIns', 'measurements', 'dailyLogs'] as const) {
    const rows = (data[t] as Record<string, unknown>[] | undefined) ?? [];
    const seen = new Set<string>();
    for (const r of rows) {
      if (isObj(r) && typeof r.localDate === 'string') {
        if (seen.has(r.localDate)) errors.push(`${t}: duplicate entry for ${r.localDate}.`);
        seen.add(r.localDate);
      }
    }
  }
  const photos = raw.photos;
  if (photos !== undefined && !Array.isArray(photos)) errors.push('photos: expected a list.');
  if (Array.isArray(photos)) {
    counts.photos = photos.length;
    photos.forEach((p, i) => {
      if (!isObj(p) || !isStr(p.id) || !isLocalDate(p.localDate) || !PHOTO_CATS.has(p.category as string)) errors.push(`photos[${i}]: invalid photo reference.`);
    });
  }
  const limited = errors.length > 12 ? [...errors.slice(0, 12), `…and ${errors.length - 12} more problems.`] : errors;
  return { ok: errors.length === 0, errors: limited, counts, backup: errors.length ? undefined : (raw as unknown as BackupFile) };
}

/** Read a .json or .zip file and validate it. */
export async function readBackupFile(file: File | Blob, name = (file as File).name ?? ''): Promise<ValidationResult & { photoBlobs?: Map<string, { blob: Blob; thumb?: Blob }> }> {
  const isZip = name.toLowerCase().endsWith('.zip') || file.type === 'application/zip';
  try {
    if (isZip) {
      const zip = await JSZip.loadAsync(file);
      const json = await zip.file('backup.json')?.async('string');
      if (!json) return { ok: false, errors: ['Archive does not contain backup.json.'], counts: {} };
      const res = validateBackup(JSON.parse(json));
      if (!res.ok || !res.backup) return res;
      const photoBlobs = new Map<string, { blob: Blob; thumb?: Blob }>();
      const missing: string[] = [];
      for (const ref of res.backup.photos ?? []) {
        const f = ref.file ? zip.file(ref.file) : null;
        if (!f) {
          missing.push(ref.id);
          continue;
        }
        const blob = new Blob([await f.async('arraybuffer')], { type: ref.mime || 'image/jpeg' });
        const tf = ref.thumbFile ? zip.file(ref.thumbFile) : null;
        const thumb = tf ? new Blob([await tf.async('arraybuffer')], { type: 'image/jpeg' }) : undefined;
        photoBlobs.set(ref.id, { blob, thumb });
      }
      if (missing.length) return { ...res, ok: false, backup: undefined, errors: [`Archive is missing ${missing.length} photo file(s).`] };
      return { ...res, photoBlobs };
    }
    const text = await (file as Blob).text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { ok: false, errors: ['File is not valid JSON.'], counts: {} };
    }
    return validateBackup(parsed);
  } catch (err) {
    return { ok: false, errors: [`Couldn't read the file: ${(err as Error).message}`], counts: {} };
  }
}

export type ImportMode = 'replace' | 'merge';

/**
 * Write a validated backup in one transaction — on any failure nothing changes.
 * `replace` clears existing data first; `merge` overwrites matching records and keeps the rest.
 * Photos present only as references (JSON backup) are skipped and reported.
 */
export async function applyBackup(
  backup: BackupFile,
  mode: ImportMode,
  photoBlobs?: Map<string, { blob: Blob; thumb?: Blob }>,
): Promise<{ written: number; photosImported: number; photosSkipped: number }> {
  let written = 0;
  let photosImported = 0;
  let photosSkipped = 0;
  try {
    // Keep this device's Hevy key: backups never contain it.
    const currentKey = (await db.settings.get('user'))?.hevy?.apiKey;
    await db.transaction('rw', db.tables, async () => {
      if (mode === 'replace') {
        for (const t of [...BACKUP_TABLES, 'photos']) {
          // Keep existing photos on replace when the backup has no image files for them.
          if (t === 'photos' && !photoBlobs) continue;
          await db.table(t).clear();
        }
      }
      for (const t of BACKUP_TABLES) {
        const rows = backup.data[t] ?? [];
        if (!rows.length) continue;
        if (t === 'weighIns' || t === 'measurements') {
          // Unique per date: drop any existing record on the same date with a different id.
          for (const r of rows as { id: string; localDate: string }[]) {
            const clash = await db.table(t).where('localDate').equals(r.localDate).first();
            if (clash && clash.id !== r.id) await db.table(t).delete(clash.id);
          }
        }
        const toPut = t === 'settings' && currentKey ? (rows as UserSettings[]).map((r) => ({ ...r, hevy: { autoSync: true, importBody: true, ...r.hevy, apiKey: currentKey } })) : rows;
        await db.table(t).bulkPut(toPut);
        written += rows.length;
      }
      for (const ref of backup.photos ?? []) {
        const files = photoBlobs?.get(ref.id);
        if (!files) {
          photosSkipped++;
          continue;
        }
        await db.photos.put({ ...ref, blob: files.blob, thumb: files.thumb ?? files.blob } as ProgressPhoto);
        photosImported++;
      }
    });
  } catch (err) {
    throw new Error(`Import failed and no changes were made. ${describeDbError(err)}`);
  }
  return { written, photosImported, photosSkipped };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
