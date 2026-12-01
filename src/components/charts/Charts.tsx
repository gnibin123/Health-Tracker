import { useId, useState, type ReactNode } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Table2 } from 'lucide-react';
import { formatDate } from '@/utils/dates';
import { fmtInt, isNum } from '@/utils/format';

/** Chart colors. Multi-series hues are validated for the dark surface (see CLAUDE.md). */
export const CHART = {
  grid: '#2a2f35',
  axis: '#737b84',
  text: '#a3aab2',
  ink: '#eef0ea',
  lime: '#c8f560',
  cyan: '#5ec8e5',
  amber: '#f2b544',
  muted: '#5b636c',
  series: { protein: '#84ad34', carbs: '#3d9fbf', fat: '#c98d2e' },
  deficit: '#3d9fbf',
  surplus: '#c98d2e',
  maintenance: '#737b84',
};

const axisProps = {
  stroke: CHART.axis,
  tick: { fill: CHART.axis, fontSize: 11 },
  tickLine: false,
  axisLine: false,
} as const;

const shortDate = (d: string) => (typeof d === 'string' && d.length === 10 ? formatDate(d, 'day') : d);

/** Wraps every chart with a title, a screen-reader summary and an optional table view. */
export function ChartFrame({ title, summary, children, table, height = 220, legend }: { title?: ReactNode; summary: string; children: ReactNode; table?: { headers: string[]; rows: (string | number)[][] }; height?: number; legend?: ReactNode }) {
  const [showTable, setShowTable] = useState(false);
  const id = useId();
  return (
    <figure aria-describedby={id} className="m-0">
      {(title || table || legend) && (
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
            {title && <figcaption className="text-sm font-semibold">{title}</figcaption>}
            {legend}
          </div>
          {table && (
            <button type="button" aria-pressed={showTable} onClick={() => setShowTable((v) => !v)} className="flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs text-faint hover:text-ink" aria-label={showTable ? 'Show chart' : 'Show data table'}>
              <Table2 size={14} /> {showTable ? 'Chart' : 'Table'}
            </button>
          )}
        </div>
      )}
      <p id={id} className="sr-only">
        {summary}
      </p>
      {showTable && table ? (
        <div className="relative max-h-64 overflow-auto rounded-xl border border-line-soft" style={{ minHeight: height }}>
          <table className="w-full text-left text-sm num">
            <thead className="sticky top-0 bg-raised text-xs text-muted">
              <tr>
                {table.headers.map((h) => (
                  <th key={h} className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i} className="border-t border-line-soft">
                  {r.map((c, j) => (
                    <td key={j} className="px-3 py-1.5">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div aria-hidden style={{ height }} className="-mx-1">
          {children}
        </div>
      )}
    </figure>
  );
}

export function LegendKey({ color, label, kind = 'line' }: { color: string; label: string; kind?: 'line' | 'dot' | 'bar' | 'dash' }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted">
      {kind === 'line' && <span className="h-0.5 w-4 rounded" style={{ background: color }} />}
      {kind === 'dash' && <span className="w-4 border-t-2 border-dashed" style={{ borderColor: color }} />}
      {kind === 'dot' && <span className="size-2 rounded-full" style={{ background: color }} />}
      {kind === 'bar' && <span className="size-2.5 rounded-sm" style={{ background: color }} />}
      {label}
    </span>
  );
}

interface TipRow {
  label: string;
  value: string;
  color?: string;
}

function TooltipBox({ title, rows }: { title: string; rows: TipRow[] }) {
  return (
    <div className="rounded-xl border border-line bg-raised-2/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      <div className="mb-1 font-semibold text-ink">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4 text-muted">
          <span className="flex items-center gap-1.5">
            {r.color && <span className="size-2 rounded-full" style={{ background: r.color }} />}
            {r.label}
          </span>
          <span className="font-semibold text-ink num">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

type AnyTipProps = { active?: boolean; payload?: { payload: Record<string, unknown> }[]; label?: string | number };

function makeTip(fn: (row: Record<string, unknown>) => { title?: string; rows: TipRow[] } | undefined) {
  return function Tip({ active, payload }: AnyTipProps) {
    if (!active || !payload?.length) return null;
    const row = payload[0].payload;
    const r = fn(row);
    if (!r || !r.rows.length) return null;
    return <TooltipBox title={r.title ?? shortDate(String(row.date))} rows={r.rows} />;
  };
}

// ——— Weight trend ———

export interface WeightPoint {
  date: string;
  weight?: number; // display units
  avg?: number;
}

export function WeightChart({ data, goal, unit, height = 240 }: { data: WeightPoint[]; goal?: number; unit: string; height?: number }) {
  const gid = useId().replace(/:/g, '');
  const vals = data.flatMap((d) => [d.weight, d.avg]).filter(isNum);
  if (isNum(goal)) vals.push(goal);
  const lo = Math.floor(Math.min(...vals) - 0.5);
  const hi = Math.ceil(Math.max(...vals) + 0.5);
  const first = data.find((d) => isNum(d.avg));
  const last = [...data].reverse().find((d) => isNum(d.avg));
  const Tip = makeTip((r) => ({
    rows: [
      ...(isNum(r.weight) ? [{ label: 'Weigh-in', value: `${(r.weight as number).toFixed(1)} ${unit}`, color: CHART.text }] : []),
      ...(isNum(r.avg) ? [{ label: '7-day average', value: `${(r.avg as number).toFixed(1)} ${unit}`, color: CHART.lime }] : []),
    ],
  }));
  return (
    <ChartFrame
      height={height}
      summary={`Weight trend from ${first ? shortDate(first.date) : ''} to ${last ? shortDate(last.date) : ''}. Seven-day average moved from ${first?.avg?.toFixed(1)} to ${last?.avg?.toFixed(1)} ${unit}.${isNum(goal) ? ` Goal ${goal.toFixed(1)} ${unit}.` : ''}`}
      legend={
        <>
          <LegendKey color={CHART.lime} label="7-day average" />
          <LegendKey color={CHART.text} label="Weigh-in" kind="dot" />
          {isNum(goal) && <LegendKey color={CHART.cyan} label="Goal" kind="dash" />}
        </>
      }
      table={{ headers: ['Date', `Weigh-in (${unit})`, `7-day avg (${unit})`], rows: data.filter((d) => isNum(d.weight)).map((d) => [shortDate(d.date), d.weight!.toFixed(1), d.avg?.toFixed(1) ?? '—']).reverse() }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={CHART.lime} stopOpacity={0.28} />
              <stop offset="100%" stopColor={CHART.lime} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey="date" tickFormatter={shortDate} {...axisProps} minTickGap={28} />
          <YAxis domain={[lo, hi]} {...axisProps} width={44} tickFormatter={(v) => String(v)} />
          <Tooltip content={<Tip />} cursor={{ stroke: CHART.axis, strokeDasharray: '3 3' }} />
          {isNum(goal) && <ReferenceLine y={goal} stroke={CHART.cyan} strokeDasharray="5 4" strokeWidth={1.5} />}
          <Area type="monotone" dataKey="avg" stroke={CHART.lime} strokeWidth={2.5} fill={`url(#${gid})`} connectNulls dot={false} activeDot={{ r: 5, stroke: '#1c1f23', strokeWidth: 2 }} isAnimationActive={false} />
          <Scatter dataKey="weight" fill={CHART.text} shape={(p: { cx?: number; cy?: number }) => (isNum(p.cy) ? <circle cx={p.cx} cy={p.cy} r={3} fill={CHART.text} stroke="#1c1f23" strokeWidth={1.5} /> : <g />)} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

// ——— Energy balance (diverging around zero) ———

export interface BalancePoint {
  date: string;
  balance?: number;
  intake?: number;
  expenditure?: number;
}

export function EnergyBalanceChart({ data, band = 150, height = 220 }: { data: BalancePoint[]; band?: number; height?: number }) {
  const withData = data.filter((d) => isNum(d.balance));
  const raw = Math.max(400, ...withData.map((d) => Math.abs(d.balance!)));
  const step = raw <= 600 ? 200 : raw <= 1200 ? 400 : raw <= 2000 ? 500 : 1000;
  const max = Math.ceil((raw * 1.05) / step) * step;
  const ticks = Array.from({ length: (2 * max) / step + 1 }, (_, i) => -max + i * step);
  const Tip = makeTip((r) =>
    isNum(r.balance)
      ? {
          rows: [
            { label: 'Intake', value: `${fmtInt(r.intake as number)} kcal` },
            { label: 'Est. expenditure', value: `${fmtInt(r.expenditure as number)} kcal` },
            {
              label: (r.balance as number) < -band ? 'Est. deficit' : (r.balance as number) > band ? 'Est. surplus' : 'Around maintenance',
              value: `${(r.balance as number) > 0 ? '+' : (r.balance as number) < 0 ? '−' : ''}${fmtInt(Math.abs(r.balance as number))} kcal`,
              color: (r.balance as number) < -band ? CHART.deficit : (r.balance as number) > band ? CHART.surplus : CHART.maintenance,
            },
          ],
        }
      : { rows: [{ label: 'No intake logged', value: '' }] },
  );
  return (
    <ChartFrame
      height={height}
      summary={`Estimated daily energy balance. ${withData.length} days with data. ${withData.filter((d) => d.balance! < -band).length} deficit days, ${withData.filter((d) => d.balance! > band).length} surplus days.`}
      legend={
        <>
          <LegendKey color={CHART.deficit} label="Deficit" kind="bar" />
          <LegendKey color={CHART.surplus} label="Surplus" kind="bar" />
          <LegendKey color={CHART.maintenance} label="Maintenance" kind="bar" />
        </>
      }
      table={{ headers: ['Date', 'Intake', 'Est. expenditure', 'Balance'], rows: withData.map((d) => [shortDate(d.date), fmtInt(d.intake), fmtInt(d.expenditure), `${d.balance! > 0 ? '+' : ''}${fmtInt(d.balance)}`]).reverse() }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -6 }} barCategoryGap="22%">
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey="date" tickFormatter={shortDate} {...axisProps} minTickGap={24} />
          <YAxis domain={[-max, max]} ticks={ticks} interval={0} {...axisProps} width={46} tickFormatter={(v: number) => (v === 0 ? '0' : `${v > 0 ? '+' : '−'}${Math.abs(v) >= 1000 ? `${Math.abs(v) / 1000}k` : Math.abs(v)}`)} />
          <ReferenceArea y1={-band} y2={band} fill={CHART.maintenance} fillOpacity={0.1} />
          <ReferenceLine y={0} stroke={CHART.text} strokeWidth={1} />
          <Tooltip content={<Tip />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
          <Bar dataKey="balance" radius={[4, 4, 4, 4]} isAnimationActive={false} maxBarSize={28}>
            {data.map((d) => (
              <Cell key={d.date} fill={!isNum(d.balance) ? 'transparent' : d.balance < -band ? CHART.deficit : d.balance > band ? CHART.surplus : CHART.maintenance} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

// ——— Simple daily bars with a target line ———

export function DailyBars({ data, target, color = CHART.lime, unit, label, height = 200, decimals = 0, goodWhen = 'over' }: { data: { date: string; value?: number }[]; target?: number; color?: string; unit: string; label: string; height?: number; decimals?: number; goodWhen?: 'over' | 'near' | 'none' }) {
  const vals = data.map((d) => d.value).filter(isNum);
  const fmt = (v: number) => (decimals ? v.toFixed(decimals) : fmtInt(v));
  const Tip = makeTip((r) => (isNum(r.value) ? { rows: [{ label, value: `${fmt(r.value as number)} ${unit}`, color }, ...(isNum(target) ? [{ label: 'Target', value: `${fmt(target)} ${unit}` }] : [])] } : { rows: [{ label: 'Not logged', value: '' }] }));
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : undefined;
  return (
    <ChartFrame
      height={height}
      summary={`${label} per day. ${vals.length} days logged${isNum(avg) ? `, average ${fmt(avg)} ${unit}` : ''}${isNum(target) ? `, target ${fmt(target)} ${unit}` : ''}.`}
      legend={isNum(target) ? <LegendKey color={CHART.ink} label={`Target ${fmt(target)}`} kind="dash" /> : undefined}
      table={{ headers: ['Date', `${label} (${unit})`], rows: data.filter((d) => isNum(d.value)).map((d) => [shortDate(d.date), fmt(d.value!)]).reverse() }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -10 }} barCategoryGap="24%">
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey="date" tickFormatter={shortDate} {...axisProps} minTickGap={24} />
          <YAxis {...axisProps} width={44} tickFormatter={(v: number) => (v >= 10000 ? `${Math.round(v / 1000)}k` : String(v))} />
          <Tooltip content={<Tip />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
          <Bar dataKey="value" radius={[4, 4, 0, 0]} isAnimationActive={false} maxBarSize={26}>
            {data.map((d) => {
              const hit = isNum(d.value) && isNum(target) && (goodWhen === 'over' ? d.value >= target : goodWhen === 'near' ? Math.abs(d.value - target) <= target * 0.1 : false);
              return <Cell key={d.date} fill={color} fillOpacity={goodWhen === 'none' || !isNum(target) || hit ? 1 : 0.5} />;
            })}
          </Bar>
          {isNum(target) && <ReferenceLine y={target} stroke={CHART.ink} strokeDasharray="5 4" strokeOpacity={0.7} />}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

// ——— Multi-series lines ———

export interface LineSeries {
  key: string;
  name: string;
  color: string;
  unit?: string;
  decimals?: number;
  dashed?: boolean;
}

export function TrendLines({ data, series, height = 220, summary, yDomain, target }: { data: Record<string, unknown>[]; series: LineSeries[]; height?: number; summary: string; yDomain?: [number | 'auto' | 'dataMin', number | 'auto' | 'dataMax']; target?: { value: number; label: string } }) {
  const Tip = makeTip((r) => ({
    rows: series.filter((s) => isNum(r[s.key])).map((s) => ({ label: s.name, value: `${(r[s.key] as number).toFixed(s.decimals ?? 0)}${s.unit ? ` ${s.unit}` : ''}`, color: s.color })),
  }));
  return (
    <ChartFrame
      height={height}
      summary={summary}
      legend={
        series.length > 1 || target ? (
          <>
            {series.map((s) => (
              <LegendKey key={s.key} color={s.color} label={s.name} kind={s.dashed ? 'dash' : 'line'} />
            ))}
            {target && <LegendKey color={CHART.ink} label={target.label} kind="dash" />}
          </>
        ) : undefined
      }
      table={{ headers: ['Date', ...series.map((s) => s.name)], rows: data.map((d) => [shortDate(String(d.date)), ...series.map((s) => (isNum(d[s.key]) ? (d[s.key] as number).toFixed(s.decimals ?? 0) : '—'))]).reverse() }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -10 }}>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey="date" tickFormatter={shortDate} {...axisProps} minTickGap={24} />
          <YAxis {...axisProps} width={44} domain={yDomain ?? ['auto', 'auto']} />
          <Tooltip content={<Tip />} cursor={{ stroke: CHART.axis, strokeDasharray: '3 3' }} />
          {target && <ReferenceLine y={target.value} stroke={CHART.ink} strokeDasharray="5 4" strokeOpacity={0.6} />}
          {series.map((s) => (
            <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? '5 4' : undefined} dot={data.length < 20 ? { r: 3, fill: s.color, strokeWidth: 0 } : false} activeDot={{ r: 5, stroke: '#1c1f23', strokeWidth: 2 }} connectNulls isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

// ——— Calendar heatmap ———

/**
 * GitHub-style calendar. `levels` is 0–4 per date (sequential lime), undefined = no data.
 * Rows are weekdays starting at the user's week start.
 */
export function Heatmap({ weeks, levels, titles, weekdayLabels, label }: { weeks: string[][]; levels: Map<string, number>; titles: Map<string, string>; weekdayLabels: string[]; label: string }) {
  const shades = ['bg-raised-2', 'bg-lime/25', 'bg-lime/45', 'bg-lime/70', 'bg-lime'];
  const active = [...levels.values()].filter((v) => v > 0).length;
  return (
    <figure className="m-0">
      <p className="sr-only">{`${label}: ${active} active days shown.`}</p>
      <div className="flex gap-1.5">
        <div aria-hidden className="grid grid-rows-7 gap-[3px] pt-0 text-[10px] leading-none text-faint">
          {weekdayLabels.map((w, i) => (
            <span key={w} className="flex h-3.5 items-center sm:h-4">
              {i % 2 === 0 ? w.slice(0, 1) : ''}
            </span>
          ))}
        </div>
        <div className="scrollbar-none flex flex-1 gap-[3px] overflow-x-auto">
          {weeks.map((wk, i) => (
            <div key={i} className="grid grid-rows-7 gap-[3px]">
              {wk.map((d) => {
                const lv = levels.get(d);
                return <div key={d} title={titles.get(d) ?? d} className={`size-3.5 rounded-[3px] sm:size-4 ${lv === undefined ? 'bg-surface ring-1 ring-line-soft ring-inset' : shades[lv]}`} />;
              })}
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden className="mt-2 flex items-center justify-end gap-1 text-[10px] text-faint">
        Less
        {shades.map((s) => (
          <span key={s} className={`size-2.5 rounded-[2px] ${s}`} />
        ))}
        More
      </div>
    </figure>
  );
}

/** Horizontal stacked bar for macro calorie share — direct-labelled, 2px gaps. */
export function MacroSplit({ protein, carbs, fat }: { protein: number; carbs: number; fat: number }) {
  const parts = [
    { k: 'Protein', v: protein, c: CHART.series.protein },
    { k: 'Carbs', v: carbs, c: CHART.series.carbs },
    { k: 'Fat', v: fat, c: CHART.series.fat },
  ];
  return (
    <figure className="m-0">
      <p className="sr-only">{`Calories from protein ${Math.round(protein * 100)}%, carbs ${Math.round(carbs * 100)}%, fat ${Math.round(fat * 100)}%.`}</p>
      <div aria-hidden className="flex h-3 gap-[2px] overflow-hidden rounded-full">
        {parts.map((p) => (p.v > 0 ? <div key={p.k} style={{ width: `${p.v * 100}%`, background: p.c }} /> : null))}
      </div>
      <div aria-hidden className="mt-2 flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-muted">
        {parts.map((p) => (
          <span key={p.k} className="flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: p.c }} />
            {p.k} <span className="font-semibold text-ink num">{Math.round(p.v * 100)}%</span>
          </span>
        ))}
      </div>
    </figure>
  );
}

export type RangeKey = '7' | '30' | '90' | '180' | 'all';
export const RANGE_OPTIONS: { value: RangeKey; label: string }[] = [
  { value: '7', label: '7D' },
  { value: '30', label: '30D' },
  { value: '90', label: '90D' },
  { value: '180', label: '6M' },
  { value: 'all', label: 'All' },
];
