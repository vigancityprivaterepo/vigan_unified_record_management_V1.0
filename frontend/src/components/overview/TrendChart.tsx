import { useState } from 'react';
import type { CityOverview } from '@/lib/api';

const monthName = (ym: string, style: 'short' | 'long' = 'short') =>
  new Date(`${ym}-01T00:00`).toLocaleDateString('en-PH', style === 'long' ? { month: 'long', year: 'numeric' } : { month: 'short' });

function niceMax(v: number): number {
  const m = Math.pow(10, Math.floor(Math.log10(Math.max(1, v))));
  const f = v / m;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * m;
}

function nextMonth(ym: string): string {
  const d = new Date(`${ym}-01T00:00`);
  d.setMonth(d.getMonth() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

type Point = { month: string; entries: number; added: number; forecast: boolean; note: string };

// Two series: records entered, and new citizens added to the registry.
// forecast: dotted current-month projection and next-month estimate; off for
// a past year, which is complete.
export function TrendChart({ trend, asOf, forecast = true }: { trend: CityOverview['trend']; asOf: string; forecast?: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  if (trend.length < 2) return null;

  const today = new Date(asOf);
  const daysIn = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const pace = daysIn / Math.max(1, today.getDate());
  const full = trend.slice(0, -1);
  const current = trend[trend.length - 1]!;
  const lastThree = full.slice(-3);
  const avg = (k: 'entries' | 'newCitizens') => Math.round(lastThree.reduce((a, t) => a + t[k], 0) / Math.max(1, lastThree.length));

  const points: Point[] = forecast ? [
    ...full.map((t) => ({ month: t.month, entries: t.entries, added: t.newCitizens, forecast: false, note: '' })),
    { month: current.month, entries: Math.round(current.entries * pace), added: Math.round(current.newCitizens * pace), forecast: true, note: `${current.entries.toLocaleString()} entries so far` },
    { month: nextMonth(current.month), entries: avg('entries'), added: avg('newCitizens'), forecast: true, note: 'Average of the last 3 months' },
  ] : trend.map((t) => ({ month: t.month, entries: t.entries, added: t.newCitizens, forecast: false, note: '' }));
  const maxV = niceMax(Math.max(10, ...points.map((p) => Math.max(p.entries, p.added))));
  const x = (i: number) => (i / (points.length - 1)) * 100;
  const y = (v: number) => 100 - (v / maxV) * 100;
  const lastFull = forecast ? full.length - 1 : points.length - 1;
  const path = (k: 'entries' | 'added', from: number, to: number) =>
    points.slice(from, to + 1).map((p, i) => `${i ? 'L' : 'M'}${x(from + i)} ${y(p[k])}`).join(' ');
  const step = points.length > 14 ? 3 : points.length > 8 ? 2 : 1;
  const h = hover != null ? points[hover] : null;

  return (
    <div>
      <div className="ov-legend">
        <span><i aria-hidden="true" />Entries</span>
        <span><i className="two" aria-hidden="true" />New citizens</span>
        {forecast && <span><i className="dot" aria-hidden="true" />Forecast</span>}
      </div>
      <div className="ov-chart" onMouseLeave={() => setHover(null)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
            <line key={t} x1={0} x2={100} y1={y(maxV * t)} y2={y(maxV * t)} stroke="var(--border)" strokeDasharray={t ? '4 4' : undefined} vectorEffect="non-scaling-stroke" />
          ))}
          <path d={`${path('entries', 0, lastFull)} L${x(lastFull)} 100 L0 100 Z`} fill="var(--ov-area)" />
          <path d={path('entries', 0, lastFull)} fill="none" stroke="var(--ov-data)" strokeWidth={3} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          <path d={path('added', 0, lastFull)} fill="none" stroke="var(--ov-data-2)" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          <path d={path('entries', lastFull, points.length - 1)} fill="none" stroke="var(--ov-data)" strokeWidth={3} strokeDasharray="2 6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          <path d={path('added', lastFull, points.length - 1)} fill="none" stroke="var(--ov-data-2)" strokeWidth={2} strokeDasharray="2 6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {[0, 0.5, 1].map((t) => (
          <span key={t} className="ov-y" style={{ top: `${y(maxV * t)}%` }}>{Math.round(maxV * t).toLocaleString()}</span>
        ))}
        {hover != null && <span className="ov-guide" style={{ left: `${x(hover)}%` }} aria-hidden="true" />}
        {points.map((p, i) => (
          <span key={p.month}>
            <span className={`ov-pt ov-pt--two${p.forecast ? ' ov-pt--fc' : ''}`} style={{ left: `${x(i)}%`, top: `${y(p.added)}%` }} />
            <span className={`ov-pt${p.forecast ? ' ov-pt--fc' : ''}`} style={{ left: `${x(i)}%`, top: `${y(p.entries)}%` }} />
            {(i % step === 0 || i === points.length - 1) && (
              <span className="ov-x" style={{ left: `${x(i)}%`, fontWeight: hover === i ? 600 : undefined, color: hover === i ? 'var(--t-base)' : undefined }}>{monthName(p.month)}</span>
            )}
            <button type="button" className="ov-hit"
              aria-label={`${monthName(p.month, 'long')}${p.forecast ? ', forecast' : ''}: ${p.entries.toLocaleString()} entries, ${p.added.toLocaleString()} new citizens`}
              style={{ left: `${x(i) - 50 / (points.length - 1)}%`, width: `${100 / (points.length - 1)}%` }}
              onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} />
          </span>
        ))}
        {h && (
          <div className="ov-tip" style={hover! > points.length / 2 ? { right: `${100 - x(hover!) + 2}%` } : { left: `${x(hover!) + 2}%` }}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>{monthName(h.month, 'long')}{h.forecast ? ' (forecast)' : ''}</div>
            <div className="ov-tip-row"><i />Entries<strong>{h.entries.toLocaleString()}</strong></div>
            <div className="ov-tip-row"><i className="two" />New citizens<strong>{h.added.toLocaleString()}</strong></div>
            {h.note && <div className="muted" style={{ marginTop: 6 }}>{h.note}</div>}
          </div>
        )}
      </div>
      <table className="ov-sr">
        <caption>Entries and new citizens per month</caption>
        <tbody>{points.map((p) => <tr key={p.month}><th scope="row">{monthName(p.month, 'long')}{p.forecast ? ' (forecast)' : ''}</th><td>{p.entries}</td><td>{p.added}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
