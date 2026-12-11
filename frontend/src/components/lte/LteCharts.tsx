import { useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Icon } from '@/components/Icon';
import { LTE_GRAY, axisProps, gridProps, ltePrimary } from '@/lib/chartTheme';
import { Change, pctChange, useCardMaximized } from './Card';

// Dashboard v3's two charts: this period in the primary colour against the
// earlier period in gray, bold axis labels, horizontal grid lines only, a square
// legend under the chart. Interactive: the legend turns a series off and on, the
// tooltip shows the change against the earlier period, the hovered bar group
// stands out, a Table button shows the same numbers as a table, and with
// onSelect a bar (or its table row) opens what it stands for. No entrance
// animation: DESIGN.md MOTION 1 allows hover and focus states only.
export type LteSeries = { name: string; data: Array<number | null>; color?: string };

type Props = {
  labels: string[];
  series: LteSeries[];
  height?: number;
  label: string;
  /** Opens what a month or bar stands for (e.g. a program's records). */
  onSelect?: (index: number) => void;
  /** Shown in the tooltip and table as the action, e.g. "Open records". */
  selectHint?: string;
};

// Read at draw time, so a dark mode switch recolours on the next render.
const defaultColor = (i: number) => (i % 2 === 0 ? ltePrimary() : LTE_GRAY);
const fmt = (n: number) => new Intl.NumberFormat('en-PH', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

function rows(labels: string[], series: LteSeries[]) {
  return labels.map((label, i) => Object.fromEntries([['label', label], ...series.map((s) => [s.name, s.data[i] === undefined ? 0 : s.data[i]])]));
}

// Which series are switched off, shared by the chart, legend and table.
function useSeries(series: LteSeries[]) {
  const [hidden, setHidden] = useState<string[]>([]);
  const color = (i: number) => series[i]!.color ?? defaultColor(i);
  const shown = series.filter((s) => !hidden.includes(s.name));
  function toggle(name: string) {
    setHidden((h) => {
      if (h.includes(name)) return h.filter((n) => n !== name);
      // Keep at least one series on the chart.
      return series.length - h.length <= 1 ? h : [...h, name];
    });
  }
  return { hidden, color, shown, toggle };
}

type TipEntry = { name?: string | number; value?: number | string | null; color?: string; payload?: Record<string, unknown> };

// Dark AdminLTE tooltip. With two series on (this period and the one before),
// it adds the change between them.
function Tip({ active, payload, label, pair, hint }: {
  active?: boolean;
  payload?: TipEntry[];
  label?: string | number;
  pair: [string, string] | null;
  hint?: string;
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload ?? {};
  const now = pair ? row[pair[0]] : null;
  const before = pair ? row[pair[1]] : null;
  const ch = typeof now === 'number' && typeof before === 'number' ? pctChange(now, before) : null;
  return (
    <div className="ws-chart-tip lte-tip">
      {label != null && label !== '' && <div className="ws-chart-tip-label">{label}</div>}
      {payload.map((p, i) => (
        <div key={i} className="ws-chart-tip-row">
          <span className="ws-chart-tip-dot" style={{ background: p.color }} aria-hidden="true" />
          <span className="ws-chart-tip-name">{p.name}</span>
          <span className="ws-chart-tip-value">{typeof p.value === 'number' ? p.value.toLocaleString() : (p.value ?? '–')}</span>
        </div>
      ))}
      {pair && ch != null && (
        <div className="lte-tip-change">
          <Change pct={ch} small /> <span>vs {pair[1]}</span>
        </div>
      )}
      {hint && <div className="lte-tip-hint">{hint}</div>}
    </div>
  );
}

// Legend squares that switch a series off and on, plus the Table / Chart switch.
function Controls({ series, color, hidden, toggle, table, setTable }: {
  series: LteSeries[];
  color: (i: number) => string;
  hidden: string[];
  toggle: (name: string) => void;
  table: boolean;
  setTable: (v: boolean) => void;
}) {
  return (
    <div className="lte-legend lte-legend--interactive">
      <button type="button" className="btn btn-tool lte-view-switch" onClick={() => setTable(!table)} aria-pressed={table} title={table ? 'Show the chart' : 'Show the numbers as a table'}>
        <Icon name={table ? 'chart' : 'grid'} size={13} /> {table ? 'Chart' : 'Table'}
      </button>
      <span className="lte-legend-items">
        {series.map((s, i) => {
          const off = hidden.includes(s.name);
          return (
            <button key={s.name} type="button" className={`lte-legend-item${off ? ' is-off' : ''}`} aria-pressed={!off}
              onClick={() => toggle(s.name)} title={off ? `Show ${s.name}` : `Hide ${s.name}`}>
              <i className="lte-square" style={{ background: color(i) }} aria-hidden="true" /> {s.name}
            </button>
          );
        })}
      </span>
    </div>
  );
}

// The same numbers as a table: the keyboard and screen-reader way into the chart.
function DataTable({ labels, series, label, onSelect, selectHint }: Props) {
  return (
    <div className="table-responsive lte-chart-table mb-2">
      <table className="table table-sm table-striped mb-0">
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr>
            <th scope="col" />
            {series.map((s) => <th key={s.name} scope="col" className="text-right">{s.name}</th>)}
            {series.length === 2 && <th scope="col" className="text-right">Change</th>}
            {onSelect && <th scope="col"><span className="sr-only">Open</span></th>}
          </tr>
        </thead>
        <tbody>
          {labels.map((l, i) => {
            const a = series[0]?.data[i];
            const b = series[1]?.data[i];
            const ch = series.length === 2 && typeof a === 'number' && typeof b === 'number' ? pctChange(a, b) : null;
            return (
              <tr key={`${l}-${i}`}>
                <th scope="row">{l}</th>
                {series.map((s) => <td key={s.name} className="text-right">{s.data[i] == null ? '–' : s.data[i]!.toLocaleString()}</td>)}
                {series.length === 2 && <td className="text-right">{ch != null ? <Change pct={ch} small /> : '–'}</td>}
                {onSelect && (
                  <td className="text-right">
                    <button type="button" className="btn btn-tool" onClick={() => onSelect(i)} aria-label={`${selectHint ?? 'Open'}: ${l}`} title={selectHint ?? 'Open'}>
                      <Icon name="chevR" size={14} />
                    </button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Frame({ props, chart, state }: { props: Props; chart: ReactNode; state: ReturnType<typeof useSeries> & { table: boolean; setTable: (v: boolean) => void } }) {
  return (
    <>
      {state.table ? <DataTable {...props} /> : (
        <div className="position-relative mb-2 lte-chart" role="img" aria-label={props.label}>{chart}</div>
      )}
      <Controls series={props.series} color={state.color} hidden={state.hidden} toggle={state.toggle} table={state.table} setTable={state.setTable} />
    </>
  );
}

// Two series named by period: compare the first with the second while both are on.
function pairOf(series: LteSeries[], hidden: string[]): [string, string] | null {
  return series.length === 2 && !hidden.length ? [series[0]!.name, series[1]!.name] : null;
}

export function LteLineChart(props: Props) {
  const { labels, series, height = 200, onSelect, selectHint } = props;
  const max = useCardMaximized();
  const s = useSeries(series);
  const [table, setTable] = useState(false);
  const chart = (
    <ResponsiveContainer width="100%" height={max ? Math.max(height, window.innerHeight - 260) : height}>
      <LineChart data={rows(labels, series)} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
        onClick={onSelect ? (st) => { const i = Number(st?.activeTooltipIndex); if (Number.isInteger(i) && i >= 0) onSelect(i); } : undefined}
        style={onSelect ? { cursor: 'pointer' } : undefined}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" />
        <YAxis {...axisProps} allowDecimals={false} tickFormatter={fmt} width={44} />
        <Tooltip content={<Tip pair={pairOf(series, s.hidden)} hint={onSelect ? selectHint : undefined} />}
          cursor={{ stroke: 'var(--chart-axis, #adb5bd)', strokeWidth: 1, strokeDasharray: '4 4' }} />
        {series.map((ser, i) => (
          <Line key={ser.name} type="monotone" dataKey={ser.name} hide={s.hidden.includes(ser.name)} stroke={s.color(i)} strokeWidth={2}
            dot={{ r: 3, fill: s.color(i), stroke: s.color(i) }}
            activeDot={{ r: 6, fill: s.color(i), stroke: 'var(--bg-card, #fff)', strokeWidth: 2 }}
            isAnimationActive={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
  return <Frame props={props} chart={chart} state={{ ...s, table, setTable }} />;
}

export function LteBarChart(props: Props) {
  const { labels, series, height = 200, onSelect, selectHint } = props;
  const max = useCardMaximized();
  const s = useSeries(series);
  const [table, setTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const chart = (
    <ResponsiveContainer width="100%" height={max ? Math.max(height, window.innerHeight - 260) : height}>
      <BarChart data={rows(labels, series)} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barCategoryGap="22%" barGap={2}
        onMouseMove={(st) => { const i = Number(st?.activeTooltipIndex); setHover(Number.isInteger(i) && i >= 0 ? i : null); }}
        onMouseLeave={() => setHover(null)}
        onClick={onSelect ? (st) => { const i = Number(st?.activeTooltipIndex); if (Number.isInteger(i) && i >= 0) onSelect(i); } : undefined}
        style={onSelect ? { cursor: 'pointer' } : undefined}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="label" {...axisProps} interval={0} tickFormatter={(v: string) => (v.length > 12 ? `${v.slice(0, 11)}…` : v)} />
        <YAxis {...axisProps} allowDecimals={false} tickFormatter={fmt} width={44} />
        <Tooltip content={<Tip pair={pairOf(series, s.hidden)} hint={onSelect ? selectHint : undefined} />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
        {series.map((ser, i) => (
          <Bar key={ser.name} dataKey={ser.name} hide={s.hidden.includes(ser.name)} fill={s.color(i)} radius={[4, 4, 0, 0]}
            isAnimationActive={false}>
            {labels.map((_, j) => <Cell key={j} fillOpacity={hover == null || hover === j ? 1 : 0.35} style={{ transition: 'fill-opacity .15s ease' }} />)}
          </Bar>
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
  return <Frame props={props} chart={chart} state={{ ...s, table, setTable }} />;
}
