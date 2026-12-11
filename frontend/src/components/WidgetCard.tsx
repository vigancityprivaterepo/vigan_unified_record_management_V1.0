import { useEffect, useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Icon } from '@/components/Icon';
import { IconButton } from '@/components/IconButton';
import { EDIT_ICON, TRASH_ICON } from '@/lib/actionIcons';
import { api, ApiError, type DashboardWidget, type WidgetSeriesRow } from '@/lib/api';
import { axisProps, capSlices, ChartTooltip, gridProps, legendProps, MAX_DONUT_SLICES, mutedColor, seriesColor } from '@/lib/chartTheme';
import { widgetSeries } from '@/lib/widgetSeries';

// Peso totals reach the millions; the axis shows them short (1.2M).
const compact = (n: number) => new Intl.NumberFormat('en-PH', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

// Chart styling comes from lib/chartTheme (palette, axes, tooltip card).
// DESIGN.md sets MOTION 1 (hover and focus only), so charts draw without an
// entrance animation; they respond to the pointer instead: the hovered bar or
// slice stays solid while the rest fade, the donut's centre shows the hovered
// group and its share, legend entries switch a series off and on, and the
// footer shows the numbers as a table or downloads them (CSV) or the chart (PNG).

// Category names under the bars: every name shown, wrapped to two lines that
// fit its bar's width, the rest cut with "…" (the tooltip and table give it whole).
type TickProps = { x?: number; y?: number; payload?: { value?: unknown }; width?: number; visibleTicksCount?: number };
function WrapTick({ x = 0, y = 0, payload, width = 0, visibleTicksCount = 1 }: TickProps) {
  const text = String(payload?.value ?? '');
  const max = Math.max(4, Math.floor(width / Math.max(visibleTicksCount, 1) / 6.5));
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (next.length <= max) { line = next; continue; }
    if (line) lines.push(line);
    line = word;
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, 2).map((l, i, all) => {
    const cut = l.length > max ? `${l.slice(0, max - 1)}…` : l;
    return i === all.length - 1 && lines.length > 2 && !cut.endsWith('…') ? `${cut.slice(0, Math.max(1, max - 1))}…` : cut;
  });
  return (
    <text x={x} y={y + 12} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--chart-tick)">
      <title>{text}</title>
      {shown.map((l, i) => <tspan key={i} x={x} dy={i === 0 ? 0 : 14}>{l}</tspan>)}
    </text>
  );
}

function fileName(title: string, ext: string): string {
  return `${title.trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-').toLowerCase() || 'chart'}.${ext}`;
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(v: unknown): string {
  const t = v == null ? '' : String(v);
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

// The chart's SVG drawn onto a white canvas at 2x, saved as PNG.
function savePng(box: HTMLElement | null, title: string) {
  const svg = box?.querySelector('svg.recharts-surface');
  if (!svg) return;
  const { width, height } = svg.getBoundingClientRect();
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('width', String(width));
  copy.setAttribute('height', String(height));
  // A saved picture cannot load the page's web font; use the system sans serif.
  copy.setAttribute('style', 'font-family: "Source Sans 3", "Segoe UI", Arial, sans-serif');
  // Resolve theme variables, which a detached SVG cannot read.
  const css = getComputedStyle(document.documentElement);
  const xml = new XMLSerializer().serializeToString(copy).replace(/var\((--[\w-]+)(?:,\s*([^)]+))?\)/g, (_m, name: string, fb?: string) => css.getPropertyValue(name).trim() || fb || '#888');
  const img = new Image();
  img.onload = () => {
    const scale = 2;
    const pad = 16;
    const canvas = document.createElement('canvas');
    canvas.width = (width + pad * 2) * scale;
    canvas.height = (height + pad * 2 + 28) * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(scale, scale);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width + pad * 2, height + pad * 2 + 28);
    ctx.fillStyle = '#212529';
    ctx.font = '600 15px "Source Sans 3", "Segoe UI", sans-serif';
    ctx.fillText(title, pad, pad + 12);
    ctx.drawImage(img, pad, pad + 28, width, height);
    canvas.toBlob((b) => { if (b) save(b, fileName(title, 'png')); }, 'image/png');
  };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
}

// Renders one saved widget's chart -- shared by the Visualizations page
// (where it's built/managed, `onEdit`/`onDelete` present) and the Dashboard
// (where it's just displayed alongside the KPI strip, both omitted).
export function WidgetCard({
  widget,
  onEdit,
  onDelete,
  loadData,
  onSelect,
  selected,
  tall = false,
  bare = false,
}: {
  widget: DashboardWidget;
  // Inside a window that already names the chart: no frame, title or source line.
  bare?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  // Office boards fetch through the office's own route.
  loadData?: (id: string) => Promise<WidgetSeriesRow[]>;
  // Clicking a bar, slice or point picks that group (its label).
  onSelect?: (label: string) => void;
  selected?: string | null;
  // Opened on its own (full-screen view): the chart takes most of the height.
  tall?: boolean;
}) {
  const [rows, setRows] = useState<WidgetSeriesRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The group under the pointer, the series switched off in the legend, and
  // whether the numbers show as a table.
  const [hover, setHover] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [table, setTable] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const chartHeight = tall ? 'clamp(280px, 55vh, 620px)' : 220;

  useEffect(() => {
    (loadData ?? api.getDashboardWidgetData)(widget.id)
      .then(setRows)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load data'));
    // loadData is a fresh closure each render; refetch only for a different widget.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widget.id]);

  // One series per program and measure (lib/widgetSeries.ts). Recharts wants
  // one row per point with a key per series: `row[series.key] = value`.
  // Months read left to right (the API orders groups by size).
  const series = widgetSeries(widget);
  const firstMeasure = series.filter((x) => x.measureIndex === 0);
  const hasRight = series.some((x) => x.axis === 'right');
  const byMonth = widget.groupBy[0] === 'month';
  const chartData = rows
    ?.map((r) => ({
      label: r.label,
      ...Object.fromEntries(series.map((x) => [x.key, r.counts[x.index] ?? 0])),
    }))
    .sort((a, b) => (byMonth ? String(a.label).localeCompare(String(b.label)) : 0));
  // A donut and the big number add up one measure (a donut always has one).
  const slices = capSlices((rows ?? []).map((r) => ({ label: r.label ?? '(blank)', value: firstMeasure.reduce((a, x) => a + (r.counts[x.index] ?? 0), 0) })));
  const ariaLabel = `${widget.title}: ${widget.chartType} chart of ${series.map((x) => x.name).join(', ')}`;

  const total = firstMeasure.reduce((sum, x) => sum + (rows?.[0]?.counts[x.index] ?? 0), 0);
  // Past the slice limit the last donut slice is several small groups added
  // together, so there is no single group to open.
  const isMerged = (i: number) => (rows?.length ?? 0) > MAX_DONUT_SLICES && i === slices.length - 1;
  const clickable = onSelect ? { cursor: 'pointer' as const } : undefined;
  // A picked group stays solid; the rest fade back. While pointing, the
  // hovered group is the one that stands out.
  const focus = hover ?? selected ?? null;
  const dim = (label: unknown) => (focus != null && label !== focus ? 0.35 : 1);
  const fade = { transition: 'fill-opacity .15s ease' };
  const sliceTotal = slices.reduce((a, sl) => a + sl.value, 0);
  const hovered = hover != null ? slices.find((sl) => sl.label === hover) : undefined;
  const share = (v: number) => (sliceTotal ? `${((v / sliceTotal) * 100).toFixed(v / sliceTotal < 0.1 ? 1 : 0)}%` : '0%');
  const toggle = (key: string) => setHidden((h) => (h.includes(key) ? h.filter((k) => k !== key) : series.length - h.length <= 1 ? h : [...h, key]));
  const pointLabel = (st: { activeLabel?: unknown } | null | undefined) => (st?.activeLabel != null ? String(st.activeLabel) : null);
  const isChart = widget.chartType === 'bar' || widget.chartType === 'line' || widget.chartType === 'donut';

  function downloadCsv() {
    const lines = widget.chartType === 'donut'
      ? [['Group', 'Value', 'Share'], ...slices.map((sl) => [sl.label, sl.value, share(sl.value)])]
      : [['Group', ...series.map((x) => x.name)], ...(chartData ?? []).map((d) => [d.label ?? '(blank)', ...series.map((x) => (d as Record<string, unknown>)[x.key])])];
    save(new Blob([`\uFEFF${lines.map((l) => l.map(csvCell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }), fileName(widget.title, 'csv'));
  }

  // Legend entries that switch a series off and on (bar and line charts).
  const seriesLegend = series.length > 1 && (
    <div className="lte-legend-items ws-chart-legend">
      {series.map((x, i) => {
        const off = hidden.includes(x.key);
        return (
          <button key={x.key} type="button" className={`lte-legend-item${off ? ' is-off' : ''}`} aria-pressed={!off} onClick={() => toggle(x.key)} title={off ? `Show ${x.name}` : `Hide ${x.name}`}>
            <i className="lte-square" style={{ background: seriesColor(i) }} aria-hidden="true" /> {x.name}
          </button>
        );
      })}
    </div>
  );

  const filterParts = [
    widget.filterBarangayName ? `Barangay: ${widget.filterBarangayName}` : null,
    widget.filterSex ? `Sex: ${widget.filterSex === 'M' ? 'Male' : 'Female'}` : null,
    widget.filterMonth ? `Month: ${widget.filterMonth}` : null,
    widget.filterFieldValue ? `Only: ${widget.filterFieldValue}` : null,
    widget.filterAlsoInModuleName ? `Also in ${widget.filterAlsoInModuleName}` : null,
  ].filter((p): p is string => p !== null);

  return (
    <div ref={box} style={bare ? { height: '100%' } : { border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: 16, height: '100%' }}>
      {!bare && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div>
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--t-base)', display: 'block' }}>{widget.title}</span>
          <span style={{ fontSize: 12, color: 'var(--t-muted)' }}>
            {widget.sourceModules.map((m) => m.name).join(', ')}
            {filterParts.length > 0 ? ` · ${filterParts.join(' · ')}` : ''}
          </span>
        </div>
        {(onEdit || onDelete) && (
          <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
            {onEdit && <IconButton label="Edit" icon={EDIT_ICON} onClick={onEdit} />}
            {onDelete && <IconButton label="Delete" icon={TRASH_ICON} danger onClick={onDelete} />}
          </div>
        )}
      </div>}

      {error && <div className="invalid-feedback d-block">{error}</div>}
      {rows === null && !error && <span className="spinner-border spinner-border-sm " />}

      {rows && rows.length === 0 && (
        <p style={{ fontSize: 13, color: 'var(--t-muted)', textAlign: 'center', padding: '32px 0' }}>
          No records yet in {widget.sourceModules.map((m) => m.name).join(' / ')}. It fills in once staff submit
          registrations there.
        </p>
      )}

      {rows && rows.length > 0 && widget.chartType === 'number' && (
        <div>
          <div style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: 32, color: 'var(--t-base)', fontVariantNumeric: 'tabular-nums' }}>
            {total.toLocaleString()}
          </div>
          {series.length > 1 && (
            <ul style={{ marginTop: 8, fontSize: 12, color: 'var(--t-muted)', display: 'flex', flexDirection: 'column', gap: 2 }}>
              {series.map((x) => (
                <li key={x.key}>
                  {x.name}: {(rows[0]?.counts[x.index] ?? 0).toLocaleString()}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {!table && chartData && chartData.length > 0 && widget.chartType === 'bar' && (
        <div style={{ height: chartHeight }} role="img" aria-label={ariaLabel}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 4, right: 4, bottom: 0, left: -8 }} style={clickable} barGap={2}
              onMouseMove={(st) => setHover(pointLabel(st))} onMouseLeave={() => setHover(null)}
              onClick={(e) => { if (onSelect && e?.activeLabel != null) onSelect(String(e.activeLabel)); }}>
              <CartesianGrid {...gridProps} />
              {byMonth
                ? <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={8} />
                : <XAxis dataKey="label" {...axisProps} interval={0} height={36} tick={<WrapTick />} />}
              <YAxis yAxisId="left" {...axisProps} allowDecimals={false} width={44} domain={[0, 'auto']} tickFormatter={compact} />
              {hasRight && <YAxis yAxisId="right" orientation="right" {...axisProps} width={48} domain={[0, 'auto']} tickFormatter={compact} />}
              <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--primary)', fillOpacity: 0.06 }} />
              {series.map((x, i) => (
                <Bar key={x.key} yAxisId={x.axis} dataKey={x.key} name={x.name} fill={seriesColor(i)} radius={[4, 4, 0, 0]} isAnimationActive={false} hide={hidden.includes(x.key)}>
                  {chartData.map((d) => <Cell key={String(d.label)} fillOpacity={dim(d.label)} style={fade} />)}
                </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {!table && rows && rows.length > 0 && widget.chartType === 'donut' && (
        <div style={{ height: tall ? chartHeight : 240, position: 'relative' }} role="img" aria-label={ariaLabel}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={slices} dataKey="value" nameKey="label" innerRadius="58%" outerRadius="85%" paddingAngle={1} isAnimationActive={false}
                onMouseEnter={(_sector, index) => setHover(slices[index]?.label ?? null)} onMouseLeave={() => setHover(null)}
                onClick={(_sector, index) => { const sl = slices[index]; if (onSelect && sl && !isMerged(index)) onSelect(sl.label); }}>
                {slices.map((sl, i) => (
                  <Cell key={sl.label} fill={sl.label === 'Other' ? mutedColor() : seriesColor(i, MAX_DONUT_SLICES)} stroke="var(--bg-card)" strokeWidth={2}
                    fillOpacity={dim(sl.label)} style={{ ...fade, ...(onSelect && !isMerged(i) ? clickable : {}) }} />
                ))}
              </Pie>
              <Tooltip content={<ChartTooltip />} />
              <Legend {...legendProps} formatter={(v) => <span style={{ color: 'var(--t-base)' }}>{v}</span>} />
            </PieChart>
          </ResponsiveContainer>
          {/* The centre: the whole while resting, the hovered group and its share while pointing. */}
          <div className="ws-donut-center" aria-hidden="true">
            <span className="ws-donut-value">{(hovered ? hovered.value : sliceTotal).toLocaleString()}</span>
            <span className="ws-donut-label">{hovered ? `${hovered.label} · ${share(hovered.value)}` : 'Total'}</span>
          </div>
        </div>
      )}

      {!table && chartData && chartData.length > 0 && widget.chartType === 'line' && (
        <div style={{ height: chartHeight }} role="img" aria-label={ariaLabel}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: -8 }} style={clickable}
              onMouseMove={(st) => setHover(pointLabel(st))} onMouseLeave={() => setHover(null)}
              onClick={(e) => { if (onSelect && e?.activeLabel != null) onSelect(String(e.activeLabel)); }}>
              <CartesianGrid {...gridProps} />
              {byMonth
                ? <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={8} />
                : <XAxis dataKey="label" {...axisProps} interval={0} height={36} tick={<WrapTick />} />}
              <YAxis yAxisId="left" {...axisProps} allowDecimals={false} width={44} domain={[0, 'auto']} tickFormatter={compact} />
              {hasRight && <YAxis yAxisId="right" orientation="right" {...axisProps} width={48} domain={[0, 'auto']} tickFormatter={compact} />}
              <Tooltip content={<ChartTooltip />} cursor={{ stroke: 'var(--t-light)', strokeWidth: 1, strokeDasharray: '4 4' }} />
              {series.map((x, i) => (
                <Line key={x.key} yAxisId={x.axis} type="monotone" dataKey={x.key} name={x.name} stroke={seriesColor(i)} strokeWidth={i === 0 ? 2.5 : 1.75} isAnimationActive={false} hide={hidden.includes(x.key)}
                  activeDot={{ r: 6, fill: seriesColor(i), stroke: 'var(--bg-card)', strokeWidth: 2 }}
                  dot={selected != null ? (p: { cx?: number; cy?: number; payload?: { label?: string | null } }) => (p.payload?.label === selected ? <circle key={`${x.key}-${p.payload.label}`} cx={p.cx} cy={p.cy} r={5} fill={seriesColor(i)} /> : <g key={`${x.key}-${p.payload?.label}`} />) : false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {table && rows && rows.length > 0 && isChart && (
        <div className="table-responsive lte-chart-table" style={{ maxHeight: tall ? '55vh' : 220 }}>
          <table className="table table-sm table-striped mb-0">
            <caption className="sr-only">{widget.title}</caption>
            {widget.chartType === 'donut' ? (
              <>
                <thead><tr><th scope="col">Group</th><th scope="col" className="text-right">Value</th><th scope="col" className="text-right">Share</th></tr></thead>
                <tbody>
                  {slices.map((sl) => (
                    <tr key={sl.label}><th scope="row">{sl.label}</th><td className="text-right">{sl.value.toLocaleString()}</td><td className="text-right">{share(sl.value)}</td></tr>
                  ))}
                </tbody>
              </>
            ) : (
              <>
                <thead><tr><th scope="col">Group</th>{series.map((x) => <th key={x.key} scope="col" className="text-right">{x.name}</th>)}</tr></thead>
                <tbody>
                  {(chartData ?? []).map((d) => (
                    <tr key={String(d.label)}>
                      <th scope="row">{d.label ?? '(blank)'}</th>
                      {series.map((x) => { const v = (d as Record<string, unknown>)[x.key]; return <td key={x.key} className="text-right">{typeof v === 'number' ? v.toLocaleString() : '–'}</td>; })}
                    </tr>
                  ))}
                </tbody>
              </>
            )}
          </table>
        </div>
      )}

      {rows && rows.length > 0 && isChart && (
        <div className="ws-chart-foot">
          {widget.chartType !== 'donut' && seriesLegend}
          <span className="ws-chart-actions">
            <button type="button" className="btn btn-tool lte-view-switch" onClick={() => setTable((t) => !t)} aria-pressed={table} title={table ? 'Show the chart' : 'Show the numbers as a table'}>
              <Icon name={table ? 'chart' : 'grid'} size={13} /> {table ? 'Chart' : 'Table'}
            </button>
            <button type="button" className="btn btn-tool lte-view-switch" onClick={downloadCsv} title="Download the numbers (CSV, opens in Excel)">
              <Icon name="download" size={13} /> CSV
            </button>
            {!table && (
              <button type="button" className="btn btn-tool lte-view-switch" onClick={() => savePng(box.current, widget.title)} title="Download the chart as a picture (PNG)">
                <Icon name="download" size={13} /> Image
              </button>
            )}
          </span>
        </div>
      )}
    </div>
  );
}
