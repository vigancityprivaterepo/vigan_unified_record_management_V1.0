import type { DashboardWidget } from '@/lib/api';

// One line or set of bars on a saved chart: one source program and one
// measure. The data endpoint's `counts` follow the same order, program by
// program and within each program measure by measure (backend
// services/dashboardWidgets.ts computeWidgetData).
export type WidgetSeries = {
  key: string;
  name: string;
  index: number;
  measureIndex: number;
  // Totals of a number field (pesos, kilos) read on their own axis so the
  // counts beside them aren't flattened against the baseline.
  axis: 'left' | 'right';
};

export const isTotalMeasure = (id: string) => id.startsWith('sum:');

export function widgetSeries(w: DashboardWidget): WidgetSeries[] {
  const measures = w.measures?.length ? w.measures : [{ id: w.measure || 'count', label: 'Records' }];
  const mixed = measures.some((m) => isTotalMeasure(m.id)) && measures.some((m) => !isTotalMeasure(m.id));
  return w.sourceModules.flatMap((mod, mi) =>
    measures.map((ms, si) => ({
      key: `${mod.id}:${ms.id}`,
      name: measures.length === 1 ? mod.name : w.sourceModules.length === 1 ? ms.label : `${mod.name} · ${ms.label}`,
      index: mi * measures.length + si,
      measureIndex: si,
      axis: mixed && isTotalMeasure(ms.id) ? 'right' as const : 'left' as const,
    })),
  );
}
