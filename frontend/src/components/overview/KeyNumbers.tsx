import type { CityOverview } from '@/lib/api';
import { TrendBadge } from './TrendBadge';

const pct = (n: number, of: number) => (of ? (n / of) * 100 : 0);

// Small area chart for the right side of a key number tile.
function Sparkline({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return null;
  const W = 120, H = 48;
  const max = Math.max(1, ...values), min = Math.min(...values);
  const span = Math.max(1, max - min);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * W, H - 4 - ((v - min) / span) * (H - 10)] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const [lx, ly] = pts[pts.length - 1]!;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} style={{ overflow: 'visible' }}>
      <path d={`${line} L${W} ${H} L0 ${H} Z`} fill="var(--ov-area)" />
      <path d={line} fill="none" stroke="var(--ov-data)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r={4} fill="var(--ov-data)" stroke="var(--bg-card)" strokeWidth={2} />
    </svg>
  );
}

// compare: what the numbers are set against, "September" (last month) or
// "2025" (the year before). year: the year shown, null = the last 12 months.
export function KeyNumbers({ kpis, trend, compare, year, yearDone }: { kpis: CityOverview['kpis']; trend: CityOverview['trend']; compare: string; year: number | null; yearDone: boolean }) {
  const lastMonth = compare;
  const entriesLabel = year === null ? 'Entries this month' : `Entries in ${year}`;
  const entriesFoot = yearDone ? `vs ${compare}` : `So far vs ${compare}`;
  const { citizens, entries, multiProgram: m, barangays: b } = kpis;
  const share = pct(m.now, m.nowOf);
  const fullMonths = trend.slice(0, -1);
  return (
    <div className="ov-kpis">
      <div className="ov-panel ov-kpi">
        <span className="ov-kpi-label">Citizens in the registry</span>
        <span className="ov-kpi-value">{citizens.now.toLocaleString()}</span>
        <span className="ov-kpi-viz"><Sparkline values={trend.map((t) => t.citizens)} label="Registry size by month, rising" /></span>
        <div className="ov-kpi-foot">
          <span>vs {lastMonth}</span>
          <TrendBadge now={citizens.now} prev={citizens.prev} kind="percent" against={`the end of ${lastMonth}`} />
        </div>
      </div>
      <div className="ov-panel ov-kpi">
        <span className="ov-kpi-label">{entriesLabel}</span>
        <span className="ov-kpi-value">{entries.now.toLocaleString()}</span>
        <span className="ov-kpi-viz"><Sparkline values={fullMonths.map((t) => t.entries)} label="Entries in each full month" /></span>
        <div className="ov-kpi-foot">
          <span>{entriesFoot}</span>
          <TrendBadge now={entries.now} prev={entries.prev} kind="percent" against={`all of ${lastMonth}`} />
        </div>
      </div>
      <div className="ov-panel ov-kpi">
        <span className="ov-kpi-label">In 2 or more programs</span>
        <span className="ov-kpi-value" title={`${m.now.toLocaleString()} of ${m.nowOf.toLocaleString()} citizens`}>{share.toFixed(1)}%</span>
        <span className="ov-kpi-viz ov-meter" aria-hidden="true">
          <span className="ov-meter-track" style={{ display: 'block' }}><span style={{ width: `${share}%` }} /></span>
          <span className="ov-meter-scale"><span>0</span><span>100%</span></span>
        </span>
        <div className="ov-kpi-foot">
          <span>{m.now.toLocaleString()} citizens</span>
          <TrendBadge now={share} prev={pct(m.prev, m.prevOf)} kind="points" against={`the end of ${lastMonth}`} />
        </div>
      </div>
      <div className="ov-panel ov-kpi">
        <span className="ov-kpi-label">Barangays covered</span>
        <span className="ov-kpi-value">{b.now} <small>of {b.total}</small></span>
        <span className="ov-kpi-viz ov-dots" role="img" aria-label={`${b.now} filled squares for covered barangays, ${b.total - b.now} outlined for not covered`}>
          {Array.from({ length: b.total }, (_, i) => <i key={i} className={i < b.now ? undefined : 'off'} />)}
        </span>
        <div className="ov-kpi-foot">
          <span>{b.total - b.now === 0 ? 'All reached' : `${b.total - b.now} not reached`}</span>
          <TrendBadge now={b.now} prev={b.prev} kind="count" against={`the end of ${lastMonth}`} />
        </div>
      </div>
    </div>
  );
}
