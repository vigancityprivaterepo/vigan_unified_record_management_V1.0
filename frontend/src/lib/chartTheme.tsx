// Shared chart look: AdminLTE 3's charts (Dashboard v3). AdminLTE's colors
// in its order (primary blue first, then gray for the earlier period),
// horizontal grid lines only, bold dark axis labels, a dark tooltip, square
// legend, donuts capped at 5 slices.

const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';

// AdminLTE / Bootstrap 4 colors: primary, success, warning, danger, info,
// indigo; dark mode uses AdminLTE's dark-mode steps of the same hues.
export const LTE_PRIMARY = '#047857'; // emerald theme
// The lighter emerald reads better on dark mode's grey cards.
export const ltePrimary = () => (isDark() ? '#10b981' : LTE_PRIMARY);
export const LTE_GRAY = '#ced4da';
const CATEGORICAL = {
  light: ['#047857', '#007bff', '#ffc107', '#dc3545', '#6610f2', '#17a2b8'],
  dark: ['#10b981', '#3f8ef7', '#f39c12', '#e74c3c', '#7f5af0', '#3498db'],
};
const MUTED = { light: '#ced4da', dark: '#6c757d' };
export const MAX_COLORED_SERIES = 4;
export const MAX_DONUT_SLICES = 5;

// Series i gets a palette color while i < 4; any further series is muted
// grey, so a chart never turns into a rainbow.
export function seriesColor(i: number, limit = MAX_COLORED_SERIES): string {
  const dark = isDark();
  return i < limit ? (dark ? CATEGORICAL.dark : CATEGORICAL.light)[i]! : dark ? MUTED.dark : MUTED.light;
}

export function mutedColor(): string {
  return isDark() ? MUTED.dark : MUTED.light;
}

export const axisProps = {
  tick: { fill: 'var(--chart-tick)', fontSize: 12, fontWeight: 700 },
  axisLine: false as const,
  tickLine: false as const,
};
export const gridProps = { stroke: 'var(--chart-grid)', vertical: false as const };

// Donuts: largest 4 groups + "Other" once there are more than 5.
export function capSlices<T extends { label: string; value: number }>(points: T[]): Array<{ label: string; value: number }> {
  const sorted = [...points].sort((a, b) => b.value - a.value);
  if (sorted.length <= MAX_DONUT_SLICES) return sorted;
  const top = sorted.slice(0, MAX_DONUT_SLICES - 1);
  const rest = sorted.slice(MAX_DONUT_SLICES - 1).reduce((a, p) => a + p.value, 0);
  return [...top, { label: 'Other', value: rest }];
}

type TipItem = { name?: string | number; value?: number | string; color?: string; payload?: { fill?: string } };

// Custom tooltip card: label, then dot + name + right-aligned tabular value.
export function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: TipItem[]; label?: string | number }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="ws-chart-tip">
      {label != null && label !== '' && <div className="ws-chart-tip-label">{label}</div>}
      {payload.map((p, i) => (
        <div key={i} className="ws-chart-tip-row">
          <span className="ws-chart-tip-dot" style={{ background: p.color ?? p.payload?.fill }} aria-hidden="true" />
          <span className="ws-chart-tip-name">{p.name}</span>
          <span className="ws-chart-tip-value">{typeof p.value === 'number' ? p.value.toLocaleString() : p.value}</span>
        </div>
      ))}
    </div>
  );
}

export const legendProps = { iconType: 'square' as const, iconSize: 10, align: 'right' as const, wrapperStyle: { fontSize: 13, paddingTop: 8 } };
