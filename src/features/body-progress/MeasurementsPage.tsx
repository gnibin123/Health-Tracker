import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, Columns2, ImagePlus, Pencil, Ruler, Trash2, TriangleAlert } from 'lucide-react';
import { Card, CardHeader, PageHeader, Tabs } from '@/components/cards/Card';
import { CHART, TrendLines } from '@/components/charts/Charts';
import { Button, IconButton } from '@/components/forms/Button';
import { Segmented, SelectField } from '@/components/forms/fields';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useToast } from '@/components/feedback/Toast';
import { useQuickActions } from '@/components/layout/QuickActions';
import { db } from '@/database/db';
import { addPhoto, deleteMeasurement, deletePhoto } from '@/database/repo';
import { useData } from '@/hooks/useData';
import { measurementChange, measurementSeries, type MeasureField } from '@/calculations/weight';
import { compressImage } from '@/services/images';
import { PHOTO_WARN_BYTES, storageInfo } from '@/services/storage';
import { formatDate, today } from '@/utils/dates';
import { fmtBytes, fmtLength, fmtLengthDelta, isNum } from '@/utils/format';
import { cmToDisplay, lengthUnit } from '@/utils/units';
import type { MeasurementKey, PhotoCategory, ProgressPhoto } from '@/types';
import { MEASURE_LABELS } from '../checkin/QuickSheets';

export function MeasurementsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'photos' ? 'photos' : 'measurements';
  return (
    <div>
      <PageHeader title="Measurements" sub="The tape and the mirror often show progress the scale hides." />
      <Tabs label="Measurement sections" value={tab} onChange={(t) => setParams(t === 'photos' ? { tab: 'photos' } : {}, { replace: true })} tabs={[{ value: 'measurements', label: 'Tape measurements' }, { value: 'photos', label: 'Photos' }]} />
      {tab === 'measurements' ? <MeasurementsView /> : <PhotosView />}
    </div>
  );
}

function MeasurementsView() {
  const { snap } = useData();
  const s = snap.settings;
  const u = s.units;
  const qa = useQuickActions();
  const toast = useToast();
  const fields: { key: MeasureField; label: string; pct?: boolean }[] = [
    ...(Object.keys(MEASURE_LABELS) as MeasurementKey[]).map((k) => ({ key: k as MeasureField, label: MEASURE_LABELS[k] })),
    { key: 'bodyFatPct', label: 'Body fat', pct: true },
    ...s.display.measurementFields.map((n) => ({ key: `custom:${n}` as MeasureField, label: n })),
  ];
  const [sel, setSel] = useState<MeasureField>('waist');
  const series = measurementSeries(snap.measurements, sel);
  const selField = fields.find((f) => f.key === sel)!;
  const fmtV = (v: number | undefined, pct?: boolean) => (pct ? (isNum(v) ? `${v.toFixed(1)}%` : '—') : fmtLength(v, u));
  const fmtD = (v: number | undefined, pct?: boolean) => (pct ? (isNum(v) ? `${v > 0 ? '+' : ''}${v.toFixed(1)} pts` : '—') : isNum(v) ? fmtLengthDelta(v, u) : '—');

  if (!snap.measurements.length)
    return (
      <Card>
        <EmptyState icon={<Ruler size={24} />} title="No measurements yet" action={<Button variant="primary" onClick={() => qa.open('measure')}>Add measurements</Button>}>
          Waist is the most useful one while cutting — measure it weekly at the same time of day.
        </EmptyState>
      </Card>
    );

  return (
    <div className="grid gap-4">
      <div className="flex justify-end">
        <Button variant="primary" icon={<Ruler size={16} />} onClick={() => qa.open('measure')}>
          Add measurements
        </Button>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {fields.map((f) => {
          const c = measurementChange(snap.measurements, f.key);
          if (!c.latest) return null;
          const down = isNum(c.change) && c.change < 0;
          return (
            <li key={f.key}>
              <button type="button" aria-pressed={sel === f.key} onClick={() => setSel(f.key)} className={`card w-full p-4 text-left ${sel === f.key ? 'border-lime/60' : 'hover:border-line'}`}>
                <div className="text-xs text-muted">{f.label}</div>
                <div className="display mt-1 text-2xl">{fmtV(c.latest.value, f.pct)}</div>
                <div className="mt-0.5 text-xs text-faint">
                  {isNum(c.change) ? <span className={down && (f.key === 'waist' || f.key === 'bodyFatPct' || f.key === 'hips') ? 'text-lime' : ''}>{fmtD(c.change, f.pct)} since {formatDate(c.first!.date, 'day')}</span> : 'One reading so far'}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      <Card>
        <CardHeader title={`${selField.label} over time`} />
        {series.length >= 2 ? (
          <TrendLines data={series.map((p) => ({ date: p.date, v: selField.pct ? p.value : Math.round(cmToDisplay(p.value, u) * 10) / 10 }))} series={[{ key: 'v', name: selField.label, color: CHART.cyan, unit: selField.pct ? '%' : lengthUnit(u), decimals: 1 }]} summary={`${selField.label}: ${series.length} readings.`} />
        ) : (
          <EmptyState compact title="One reading so far">
            Add another measurement to see a trend.
          </EmptyState>
        )}
      </Card>
      <Card>
        <CardHeader title="History" />
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm num">
            <thead className="text-xs text-muted">
              <tr>
                <th className="py-2 font-medium">Date</th>
                {fields.map((f) => (
                  <th key={f.key} className="font-medium">{f.label}</th>
                ))}
                <th><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {[...snap.measurements].reverse().map((m) => (
                <tr key={m.id} className="border-t border-line-soft">
                  <td className="py-1.5">{formatDate(m.localDate)}</td>
                  {fields.map((f) => {
                    const v = f.key.startsWith('custom:') ? m.custom?.[f.key.slice(7)] : (m as unknown as Record<string, number | undefined>)[f.key];
                    return <td key={f.key}>{isNum(v) ? (f.pct ? v.toFixed(1) : cmToDisplay(v, u).toFixed(1)) : '—'}</td>;
                  })}
                  <td className="whitespace-nowrap text-right">
                    <IconButton label={`Edit ${m.localDate}`} className="size-9" onClick={() => qa.open('measure', { date: m.localDate })}>
                      <Pencil size={15} />
                    </IconButton>
                    <IconButton label={`Delete ${m.localDate}`} className="size-9" onClick={async () => { const r = await deleteMeasurement(m.id); toast.show('Measurement deleted', { action: { label: 'Undo', onClick: r } }); }}>
                      <Trash2 size={15} />
                    </IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

// ——— Photos ———

function useObjectUrl(blob?: Blob) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

function Thumb({ photo, onOpen, onDelete }: { photo: ProgressPhoto; onOpen: () => void; onDelete: () => void }) {
  const url = useObjectUrl(photo.thumb);
  return (
    <div className="group relative overflow-hidden rounded-xl bg-raised">
      <button type="button" onClick={onOpen} className="block w-full" aria-label={`Open ${photo.category} photo from ${formatDate(photo.localDate)}`}>
        {url && <img src={url} alt="" className="aspect-[3/4] w-full object-cover" />}
      </button>
      <span className="absolute bottom-1.5 left-1.5 rounded-md bg-bg/80 px-1.5 py-0.5 text-[11px] capitalize">{photo.category}</span>
      <IconButton label="Delete photo" className="absolute top-1 right-1 size-9 bg-bg/70" onClick={onDelete}>
        <Trash2 size={15} />
      </IconButton>
    </div>
  );
}

function FullPhoto({ photo, label }: { photo?: ProgressPhoto; label: string }) {
  const url = useObjectUrl(photo?.blob);
  return (
    <figure className="m-0">
      <div className="overflow-hidden rounded-xl bg-raised">{url ? <img src={url} alt={`${photo?.category} photo, ${label}`} className="aspect-[3/4] w-full object-cover" /> : <div className="flex aspect-[3/4] items-center justify-center text-sm text-faint">No photo</div>}</div>
      <figcaption className="mt-1 text-center text-xs text-muted">{label}</figcaption>
    </figure>
  );
}

function PhotosView() {
  const photos = useLiveQuery(() => db.photos.orderBy('localDate').reverse().toArray(), []);
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [cat, setCat] = useState<PhotoCategory>('front');
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState<ProgressPhoto>();
  const [compare, setCompare] = useState<{ cat: PhotoCategory; a?: string; b?: string }>({ cat: 'front' });
  const [quota, setQuota] = useState<{ usage?: number; quota?: number }>({});
  useEffect(() => {
    storageInfo().then(setQuota);
  }, [photos?.length]);
  const total = (photos ?? []).reduce((a, p) => a + p.sizeBytes + (p.thumb?.size ?? 0), 0);

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const f of Array.from(files)) {
        if (!f.type.startsWith('image/')) continue;
        const full = await compressImage(f, 1600, 0.82);
        const thumb = await compressImage(f, 360, 0.7);
        await addPhoto({ localDate: date, category: cat, blob: full.blob, thumb: thumb.blob, mime: 'image/jpeg', width: full.width, height: full.height, sizeBytes: full.blob.size });
      }
      toast.show('Photo saved on this device');
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const byDate = useMemo(() => {
    const m = new Map<string, ProgressPhoto[]>();
    (photos ?? []).forEach((p) => m.set(p.localDate, [...(m.get(p.localDate) ?? []), p]));
    return [...m.entries()];
  }, [photos]);
  const catDates = [...new Set((photos ?? []).filter((p) => p.category === compare.cat).map((p) => p.localDate))].sort();
  const a = compare.a ?? catDates[0];
  const b = compare.b ?? catDates[catDates.length - 1];
  const pick = (d?: string) => photos?.find((p) => p.category === compare.cat && p.localDate === d);

  return (
    <div className="grid gap-4">
      <Card aria-labelledby="add-photo-h">
        <CardHeader id="add-photo-h" title="Add a photo" sub="Photos are compressed and kept in this browser only. They are never uploaded." />
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
          <Segmented label="Pose" value={cat} onChange={setCat} options={[{ value: 'front', label: 'Front' }, { value: 'side', label: 'Side' }, { value: 'back', label: 'Back' }]} />
          <label className="grid gap-1.5 text-sm text-muted">
            Date
            <input type="date" className="field" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </label>
          <Button variant="primary" icon={<ImagePlus size={16} />} disabled={busy} onClick={() => fileRef.current?.click()}>
            {busy ? 'Saving…' : 'Choose photo'}
          </Button>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => onFiles(e.target.files)} />
        </div>
        <p className="mt-3 text-xs text-faint">
          {photos?.length ?? 0} photos, {fmtBytes(total)}
          {isNum(quota.usage) && isNum(quota.quota) ? `. Browser storage used: ${fmtBytes(quota.usage)} of ${fmtBytes(quota.quota)}.` : '.'}
        </p>
        {(total > PHOTO_WARN_BYTES || (isNum(quota.usage) && isNum(quota.quota) && quota.usage / quota.quota > 0.8)) && (
          <p role="alert" className="mt-2 flex gap-2 rounded-xl bg-amber/10 p-3 text-sm text-amber">
            <TriangleAlert size={16} className="mt-0.5 shrink-0" /> Photos are using a lot of browser storage. Export a full archive backup, then delete older photos you no longer need.
          </p>
        )}
      </Card>

      {!photos?.length ? (
        <Card>
          <EmptyState icon={<Camera size={24} />} title="No progress photos yet">
            Same spot, same light, same time of day — once every week or two is plenty.
          </EmptyState>
        </Card>
      ) : (
        <>
          {catDates.length >= 2 || (photos?.length ?? 0) >= 2 ? (
            <Card aria-labelledby="cmp-h">
              <CardHeader id="cmp-h" title="Before and after" icon={<Columns2 size={16} />} />
              <div className="mb-3 grid grid-cols-3 gap-2">
                <SelectField hideLabel label="Pose" value={compare.cat} onChange={(c) => setCompare({ cat: c })} options={[{ value: 'front', label: 'Front' }, { value: 'side', label: 'Side' }, { value: 'back', label: 'Back' }]} />
                <SelectField hideLabel label="Before date" value={a} onChange={(v) => setCompare({ ...compare, a: v })} options={catDates.map((d) => ({ value: d, label: formatDate(d) }))} />
                <SelectField hideLabel label="After date" value={b} onChange={(v) => setCompare({ ...compare, b: v })} options={catDates.map((d) => ({ value: d, label: formatDate(d) }))} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <FullPhoto photo={pick(a)} label={a ? formatDate(a) : 'Before'} />
                <FullPhoto photo={pick(b)} label={b ? formatDate(b) : 'After'} />
              </div>
            </Card>
          ) : null}
          <Card aria-labelledby="tl-h">
            <CardHeader id="tl-h" title="Timeline" />
            <ol className="grid gap-5">
              {byDate.map(([d, ps]) => (
                <li key={d}>
                  <h3 className="mb-2 text-sm font-semibold">{formatDate(d, 'long')}</h3>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {ps.map((p) => (
                      <Thumb
                        key={p.id}
                        photo={p}
                        onOpen={() => setViewing(p)}
                        onDelete={async () => {
                          const r = await deletePhoto(p.id);
                          toast.show('Photo deleted', { action: { label: 'Undo', onClick: r } });
                        }}
                      />
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </>
      )}
      {viewing && (
        <div role="dialog" aria-modal="true" aria-label="Photo" className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4" onClick={() => setViewing(undefined)} onKeyDown={(e) => e.key === 'Escape' && setViewing(undefined)}>
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <FullPhoto photo={viewing} label={`${viewing.category}, ${formatDate(viewing.localDate, 'long')}`} />
            <Button block className="mt-3" autoFocus onClick={() => setViewing(undefined)}>
              Close
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
