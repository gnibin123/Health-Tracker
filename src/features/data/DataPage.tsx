import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, Database, Download, FileJson, FileSpreadsheet, HardDrive, RefreshCw, Smartphone, Sparkles, Trash2, TriangleAlert, Upload } from 'lucide-react';
import { Badge, Card, CardHeader, PageHeader } from '@/components/cards/Card';
import { Button, IconButton } from '@/components/forms/Button';
import { DateStepper } from '@/components/forms/DateStepper';
import { Segmented } from '@/components/forms/fields';
import { useToast } from '@/components/feedback/Toast';
import { db } from '@/database/db';
import { deleteActivity, deleteAllData, deleteDailyLog, deleteFoodEntry, deleteMeasurement, deleteSession, deleteWeighIn, saveSettings } from '@/database/repo';
import { useData } from '@/hooks/useData';
import { HevyCard } from './HevyCard';
import { applyBackup, downloadBlob, exportArchive, exportJson, readBackupFile, type ImportMode, type ValidationResult } from '@/services/backup';
import { dailyCsv, measurementsCsv, workoutsCsv } from '@/services/csv';
import { isDatabaseEmpty, loadSampleData } from '@/services/sampleData';
import { storageInfo, requestPersistence, type StorageInfo } from '@/services/storage';
import { applyUpdate, pwaState, subscribePwa } from '@/services/pwa';
import { daysBetween, formatDate, today } from '@/utils/dates';
import { fmtBytes, fmtInt, fmtWeight } from '@/utils/format';

const stamp = () => today();

export function DataPage() {
  const { snap } = useData();
  const s = snap.settings;
  const toast = useToast();
  const [info, setInfo] = useState<StorageInfo>({});
  const [busy, setBusy] = useState<string>();
  const photoCount = useLiveQuery(() => db.photos.count(), []);
  const empty = useLiveQuery(() => isDatabaseEmpty(), [snap]);
  const pwa = useSyncExternalStore(subscribePwa, pwaState, pwaState);
  useEffect(() => {
    storageInfo().then(setInfo);
  }, [snap]);

  const markBackup = () => saveSettings({ display: { ...s.display, lastBackupAt: new Date().toISOString() } });
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(undefined);
    }
  };

  const last = s.display.lastBackupAt;
  return (
    <div>
      <PageHeader title="Data management" sub="Everything is stored in this browser on this device. You own it — export it any time." />
      <div className="grid gap-4 lg:grid-cols-2">
        <HevyCard />
        <Card raised aria-labelledby="backup-h">
          <CardHeader id="backup-h" title="Backup" icon={<Archive size={16} />} sub={last ? `Last backup ${formatDate(last.slice(0, 10), 'long')} (${daysBetween(last.slice(0, 10), today())} days ago)` : 'No backup yet'} />
          <p className="mb-3 flex gap-2 rounded-xl bg-bg/60 p-3 text-sm text-muted">
            <TriangleAlert size={16} className="mt-0.5 shrink-0 text-amber" /> Browser storage can be cleared by the browser, by “clear site data”, or by uninstalling. It is not a substitute for a backup you keep somewhere else.
          </p>
          <div className="grid gap-2">
            <Button
              variant="primary"
              icon={<Archive size={16} />}
              disabled={!!busy}
              onClick={() =>
                run('zip', async () => {
                  downloadBlob(await exportArchive(), `cut-track-backup-${stamp()}.zip`);
                  await markBackup();
                  toast.show(`Full backup exported${photoCount ? ` with ${photoCount} photos` : ''}`);
                })
              }
            >
              {busy === 'zip' ? 'Preparing…' : 'Export full backup (.zip, includes photos)'}
            </Button>
            <Button
              icon={<FileJson size={16} />}
              disabled={!!busy}
              onClick={() =>
                run('json', async () => {
                  downloadBlob(await exportJson(), `cut-track-backup-${stamp()}.json`);
                  await markBackup();
                  toast.show(photoCount ? `Backup exported. ${photoCount} photos are listed but not included — use the .zip to keep them.` : 'Backup exported', { tone: photoCount ? 'info' : 'success', duration: 7000 });
                })
              }
            >
              Export data only (.json)
            </Button>
          </div>
          <div className="mt-4 flex items-center gap-3 border-t border-line-soft pt-3 text-sm">
            <span className="text-muted">Remind me every</span>
            <Segmented size="sm" label="Backup reminder interval" className="w-56" value={String(s.display.backupReminderDays)} onChange={(v) => saveSettings({ display: { ...s.display, backupReminderDays: Number(v) } })} options={[{ value: '7', label: '7 days' }, { value: '14', label: '14 days' }, { value: '30', label: '30 days' }]} />
          </div>
        </Card>

        <ImportCard />

        <Card aria-labelledby="csv-h">
          <CardHeader id="csv-h" title="Export spreadsheets (CSV)" icon={<FileSpreadsheet size={16} />} sub="Missing values stay blank — never zero." />
          <div className="grid gap-2">
            <Button icon={<Download size={16} />} onClick={() => run('csv1', async () => downloadBlob(new Blob([await dailyCsv()], { type: 'text/csv' }), `cut-track-daily-${stamp()}.csv`))}>
              Daily health records
            </Button>
            <Button icon={<Download size={16} />} onClick={() => run('csv2', async () => downloadBlob(new Blob([await workoutsCsv()], { type: 'text/csv' }), `cut-track-workouts-${stamp()}.csv`))}>
              Workout sessions (one row per set)
            </Button>
            <Button icon={<Download size={16} />} onClick={() => run('csv3', async () => downloadBlob(new Blob([await measurementsCsv()], { type: 'text/csv' }), `cut-track-measurements-${stamp()}.csv`))}>
              Measurements
            </Button>
          </div>
        </Card>

        <Card aria-labelledby="storage-h">
          <CardHeader id="storage-h" title="Storage" icon={<HardDrive size={16} />} />
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-muted">Used</dt>
              <dd className="font-semibold num">{info.usage !== undefined ? fmtBytes(info.usage) : 'Unknown'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Available to this site</dt>
              <dd className="font-semibold num">{info.quota !== undefined ? fmtBytes(info.quota) : 'Unknown'}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-muted">Protected from automatic clearing</dt>
              <dd className="flex items-center gap-2">
                {info.persisted ? <Badge tone="lime">Yes</Badge> : <Badge>Not granted</Badge>}
                {!info.persisted && (
                  <Button size="sm" variant="ghost" onClick={async () => { const ok = await requestPersistence(); setInfo(await storageInfo()); toast.show(ok ? 'Storage protection granted' : 'The browser declined — installing the app usually helps', { tone: ok ? 'success' : 'info' }); }}>
                    Request
                  </Button>
                )}
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-faint">
            {snap.logs.size} daily logs, {snap.weighIns.length} weigh-ins, {snap.sessions.length} workouts, {snap.measurements.length} measurements, {photoCount ?? 0} photos.
          </p>
        </Card>

        <DayManager />

        <InstallCard needRefresh={pwa.needRefresh} offlineReady={pwa.offlineReady} />

        {empty && (
          <Card aria-labelledby="sample-h">
            <CardHeader id="sample-h" title="Explore with sample data" icon={<Sparkles size={16} />} />
            <p className="text-sm text-muted">Fill the app with eight weeks of example weigh-ins, meals, workouts and recovery so you can see every screen working. It never overwrites anything you logged. Remove it later with “Delete all data”.</p>
            <Button className="mt-3" disabled={!!busy} onClick={() => run('sample', async () => { await loadSampleData(); toast.show('Sample data loaded'); })}>
              Load sample data
            </Button>
          </Card>
        )}

        <DangerZone />
      </div>
    </div>
  );
}

function ImportCard() {
  const toast = useToast();
  const ref = useRef<HTMLInputElement>(null);
  const [res, setRes] = useState<ValidationResult & { photoBlobs?: Map<string, { blob: Blob; thumb?: Blob }>; name?: string }>();
  const [mode, setMode] = useState<ImportMode>('merge');
  const [busy, setBusy] = useState(false);
  return (
    <Card aria-labelledby="import-h">
      <CardHeader id="import-h" title="Import a backup" icon={<Upload size={16} />} sub="Checked in full before anything changes." />
      <Button
        icon={<Upload size={16} />}
        onClick={() => ref.current?.click()}
      >
        Choose .json or .zip backup
      </Button>
      <input
        ref={ref}
        type="file"
        accept=".json,.zip,application/json,application/zip"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setRes({ ...(await readBackupFile(f, f.name)), name: f.name });
          e.target.value = '';
        }}
      />
      {res && (
        <div className="mt-4 rounded-xl border border-line-soft p-3">
          <p className="text-sm font-medium">{res.name}</p>
          {res.ok ? (
            <>
              <p className="mt-1 text-sm text-lime">Backup is valid.</p>
              <p className="mt-1 text-xs text-muted">
                {Object.entries(res.counts)
                  .filter(([, n]) => n)
                  .map(([k, n]) => `${n} ${k}`)
                  .join(', ')}
                {res.backup?.photosOmitted ? '. Photos are listed but not included in this file.' : ''}
              </p>
              <Segmented
                className="mt-3"
                label="Import mode"
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'merge', label: 'Merge with my data' },
                  { value: 'replace', label: 'Replace my data' },
                ]}
              />
              <p className="mt-2 text-xs text-faint">{mode === 'merge' ? 'Records from the backup overwrite matching records; everything else is kept.' : 'All current data is removed first, then the backup is restored. Export a backup first if unsure.'}</p>
              <div className="mt-3 flex gap-2">
                <Button variant="ghost" onClick={() => setRes(undefined)}>
                  Cancel
                </Button>
                <Button
                  variant={mode === 'replace' ? 'danger' : 'primary'}
                  className="flex-1"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const r = await applyBackup(res.backup!, mode, res.photoBlobs);
                      toast.show(`Imported ${fmtInt(r.written)} records${r.photosImported ? ` and ${r.photosImported} photos` : ''}${r.photosSkipped ? `. ${r.photosSkipped} photos had no image file and were skipped.` : ''}`, { duration: 7000 });
                      setRes(undefined);
                    } catch (e) {
                      toast.error(e);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {mode === 'replace' ? 'Replace and import' : 'Import'}
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="mt-1 text-sm text-red">This file can't be imported. Nothing was changed.</p>
              <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-muted">
                {res.errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </Card>
  );
}

function DayManager() {
  const { snap } = useData();
  const u = snap.settings.units;
  const toast = useToast();
  const [date, setDate] = useState(snap.today);
  const log = snap.logs.get(date);
  const w = snap.weighIns.find((x) => x.localDate === date);
  const m = snap.measurements.find((x) => x.localDate === date);
  const food = snap.food.get(date) ?? [];
  const sessions = snap.sessions.filter((x) => x.localDate === date);
  const acts = snap.activities.filter((x) => x.localDate === date);
  const del = (label: string, fn: () => Promise<() => Promise<void>>) => async () => {
    const restore = await fn();
    toast.show(`${label} deleted`, { action: { label: 'Undo', onClick: restore } });
  };
  const rows: { label: string; detail: string; onDelete: () => void }[] = [
    ...(w ? [{ label: 'Weigh-in', detail: fmtWeight(w.weightKg, u), onDelete: del('Weigh-in', () => deleteWeighIn(w.id)) }] : []),
    ...(log ? [{ label: 'Daily log', detail: `${Object.keys(log).length - 2} fields`, onDelete: del('Daily log', () => deleteDailyLog(date)) }] : []),
    ...(m ? [{ label: 'Measurements', detail: 'tape / body fat', onDelete: del('Measurements', () => deleteMeasurement(m.id)) }] : []),
    ...food.map((f) => ({ label: `Food: ${f.foodName}`, detail: `${fmtInt(f.calories)} kcal`, onDelete: del(f.foodName, () => deleteFoodEntry(f.id)) })),
    ...sessions.map((x) => ({ label: `Workout: ${x.name}`, detail: x.status.replace('_', ' '), onDelete: del('Workout', () => deleteSession(x.id)) })),
    ...acts.map((a) => ({ label: `Activity: ${a.customType ?? a.type}`, detail: a.durationMin ? `${a.durationMin} min` : '', onDelete: del('Activity', () => deleteActivity(a.id)) })),
  ];
  return (
    <Card aria-labelledby="day-h">
      <CardHeader id="day-h" title="Entries by day" icon={<Database size={16} />} sub="Review or delete individual records for any date." />
      <DateStepper value={date} onChange={setDate} />
      {rows.length ? (
        <ul className="mt-3 divide-y divide-line-soft">
          {rows.map((r, i) => (
            <li key={i} className="flex items-center gap-3 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{r.label}</span>
                <span className="block text-xs text-faint">{r.detail}</span>
              </span>
              <IconButton label={`Delete ${r.label}`} className="size-9" onClick={r.onDelete}>
                <Trash2 size={15} />
              </IconButton>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-muted">Nothing stored for this date.</p>
      )}
    </Card>
  );
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

function InstallCard({ needRefresh, offlineReady }: { needRefresh: boolean; offlineReady: boolean }) {
  const [evt, setEvt] = useState<BeforeInstallPromptEvent>();
  const standalone = typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches;
  useEffect(() => {
    const h = (e: Event) => {
      e.preventDefault();
      setEvt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);
  return (
    <Card aria-labelledby="install-h">
      <CardHeader id="install-h" title="Install and offline use" icon={<Smartphone size={16} />} />
      {needRefresh && (
        <div className="mb-3 flex items-center gap-3 rounded-xl bg-lime/10 p-3 text-sm">
          <span className="flex-1">A new version of CUT//TRACK is ready.</span>
          <Button size="sm" variant="primary" icon={<RefreshCw size={14} />} onClick={() => applyUpdate()}>
            Update
          </Button>
        </div>
      )}
      {standalone ? (
        <p className="text-sm text-muted">You're using the installed app. It works fully offline.</p>
      ) : (
        <>
          {evt && (
            <Button variant="primary" className="mb-3" onClick={() => evt.prompt()}>
              Install CUT//TRACK
            </Button>
          )}
          <ul className="space-y-1.5 text-sm text-muted">
            <li><strong className="text-ink">iPhone / iPad:</strong> open in Safari, tap Share, then “Add to Home Screen”.</li>
            <li><strong className="text-ink">Android:</strong> in Chrome, open the ⋮ menu and choose “Install app”.</li>
            <li><strong className="text-ink">Desktop:</strong> in Chrome or Edge, click the install icon in the address bar.</li>
          </ul>
        </>
      )}
      <p className="mt-3 text-xs text-faint">{offlineReady ? 'Offline ready: all app files are cached on this device.' : 'After the first visit, the app keeps working without a connection.'} No data is ever sent anywhere.</p>
    </Card>
  );
}

function DangerZone() {
  const toast = useToast();
  const [text, setText] = useState('');
  return (
    <Card aria-labelledby="danger-h" className="border-red/30">
      <CardHeader id="danger-h" title="Delete all data" icon={<Trash2 size={16} />} />
      <p className="text-sm text-muted">Permanently removes every log, workout, measurement, photo and setting from this device. This can't be undone. Export a backup first.</p>
      <label className="mt-3 block text-sm text-muted">
        Type <strong className="text-ink">DELETE</strong> to confirm
        <input className="field mt-1.5" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
      </label>
      <Button
        variant="danger"
        className="mt-3"
        block
        disabled={text !== 'DELETE'}
        onClick={async () => {
          try {
            await deleteAllData();
            toast.show('All data deleted');
            setText('');
          } catch (e) {
            toast.error(e);
          }
        }}
      >
        Delete everything
      </Button>
    </Card>
  );
}
