import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartTooltip, LTE_GRAY, axisProps, gridProps, ltePrimary } from '@/lib/chartTheme';
import { ChartLegend, useCardMaximized } from './Card';

// Dashboard v3's two charts: this period in AdminLTE blue against the earlier
// period in gray, bold axis labels, horizontal grid lines only, a square
// legend under the chart.
export type LteSeries = { name: string; data: Array<number | null>; color?: string };

// Read at draw time, so a dark mode switch recolours on the next render.
const defaultColor = (i: number) => (i % 2 === 0 ? ltePrimary() : LTE_GRAY);
const fmt = (n: number) => new Intl.NumberFormat('en-PH', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

function rows(labels: string[], series: LteSeries[]) {
  return labels.map((label, i) => Object.fromEntries([['label', label], ...series.map((s) => [s.name, s.data[i] === undefined ? 0 : s.data[i]])]));
}

export function LteLineChart({ labels, series, height = 200, label }: { labels: string[]; series: LteSeries[]; height?: number; label: string }) {
  const max = useCardMaximized();
  const color = (i: number) => series[i]!.color ?? defaultColor(i);
  return (
    <>
      <div className="position-relative mb-4" role="img" aria-label={label}>
        <ResponsiveContainer width="100%" height={max ? Math.max(height, window.innerHeight - 230) : height}>
          <LineChart data={rows(labels, series)} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" />
            <YAxis {...axisProps} allowDecimals={false} tickFormatter={fmt} width={44} />
            <Tooltip content={<ChartTooltip />} />
            {series.map((s, i) => (
              <Line key={s.name} type="monotone" dataKey={s.name} stroke={color(i)} strokeWidth={2}
                dot={{ r: 3, fill: color(i), stroke: color(i) }} activeDot={{ r: 5 }} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ChartLegend items={series.map((s, i) => ({ label: s.name, color: color(i) }))} />
    </>
  );
}

export function LteBarChart({ labels, series, height = 200, label }: { labels: string[]; series: LteSeries[]; height?: number; label: string }) {
  const max = useCardMaximized();
  const color = (i: number) => series[i]!.color ?? defaultColor(i);
  return (
    <>
      <div className="position-relative mb-4" role="img" aria-label={label}>
        <ResponsiveContainer width="100%" height={max ? Math.max(height, window.innerHeight - 230) : height}>
          <BarChart data={rows(labels, series)} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barCategoryGap="22%">
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="label" {...axisProps} interval={0} tickFormatter={(v: string) => (v.length > 12 ? `${v.slice(0, 11)}…` : v)} />
            <YAxis {...axisProps} allowDecimals={false} tickFormatter={fmt} width={44} />
            <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
            {series.map((s, i) => <Bar key={s.name} dataKey={s.name} fill={color(i)} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ChartLegend items={series.map((s, i) => ({ label: s.name, color: color(i) }))} />
    </>
  );
}
