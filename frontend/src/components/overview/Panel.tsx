import type { ReactNode } from 'react';
import { Icon } from '@/components/Icon';

// The overview's building blocks, shared with the list pages that the
// overview's To do rows open (Program gaps, Disaster lists, Business renewals).

export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="ov-panel ov-head">
      <div className="grow">
        <h1>{title}</h1>
        {sub && <p className="asof">{sub}</p>}
      </div>
      {children}
    </header>
  );
}

export function Panel({ title, aside, children, id }: { title: string; aside?: ReactNode; children: ReactNode; id: string }) {
  return (
    <section className="ov-panel ov-sec" aria-labelledby={id}>
      <div className="ov-sec-head">
        <h2 id={id} className="grow">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

// A key number tile. `action` paints the number warm red (it needs
// someone to act); `onClick` makes the whole tile open the matching list.
export function StatTile({ label, value, foot, viz, action, onClick, go }: {
  label: string;
  value: ReactNode;
  foot?: ReactNode;
  viz?: ReactNode;
  action?: boolean;
  onClick?: () => void;
  go?: string;
}) {
  const body = (
    <>
      <span className="ov-kpi-label">{label}</span>
      <span className={`ov-kpi-value${action ? ' is-action' : ''}`}>{value}</span>
      {viz && <span className="ov-kpi-viz">{viz}</span>}
      {(foot || (onClick && go)) && (
        <span className="ov-kpi-foot">
          <span>{foot}</span>
          {onClick && go && <span className="ov-kpi-go">{go} <Icon name="chevR" size={16} /></span>}
        </span>
      )}
    </>
  );
  return onClick
    ? <button type="button" className="ov-panel ov-kpi ov-kpi--btn" onClick={onClick}>{body}</button>
    : <div className="ov-panel ov-kpi">{body}</div>;
}

// Share of a whole, as a short bar with 0 and 100% under it.
export function Meter({ value, of, label, caption }: { value: number; of: number; label: string; caption?: string }) {
  const pct = of ? Math.min(100, (value / of) * 100) : 0;
  return (
    <span className="ov-meter" role="img" aria-label={`${label}: ${pct.toFixed(0)}%`} style={{ display: 'block' }}>
      <span className="ov-meter-track" style={{ display: 'block' }}><span style={{ width: `${pct}%` }} /></span>
      {caption
        ? <span className="ov-meter-scale"><span>{caption}</span></span>
        : <span className="ov-meter-scale"><span>0</span><span>100%</span></span>}
    </span>
  );
}
