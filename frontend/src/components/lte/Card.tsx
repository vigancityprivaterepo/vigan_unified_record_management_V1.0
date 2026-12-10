import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Icon } from '@/components/Icon';

// True inside a maximized card: charts grow to fill the screen.
const MaximizedContext = createContext(false);
export const useCardMaximized = () => useContext(MaximizedContext);

// AdminLTE 3 card widget. The collapse and maximize tools work as
// AdminLTE's CardWidget plugin does (classes collapsed-card and
// maximized-card), driven by React instead of jQuery.
export function Card({ title, tools, footer, children, className = '', bodyClassName = '', collapsible = true, maximizable = false, id }: {
  title?: ReactNode;
  // Extra controls on the right of the header (links, selects, buttons).
  tools?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  // Variants: 'card-primary card-outline', 'card-success'...
  className?: string;
  bodyClassName?: string;
  collapsible?: boolean;
  maximizable?: boolean;
  id?: string;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    document.body.classList.toggle('maximized-card', maximized);
    if (!maximized) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMaximized(false); };
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('keydown', esc); document.body.classList.remove('maximized-card'); };
  }, [maximized]);

  const cls = ['card', className, collapsed ? 'collapsed-card' : '', maximized ? 'maximized-card' : ''].filter(Boolean).join(' ');
  return (
    <section className={cls} aria-labelledby={id}>
      {(title || tools || collapsible || maximizable) && (
        <div className="card-header border-0">
          {title && <h3 className="card-title" id={id}>{title}</h3>}
          <div className="card-tools">
            {tools}
            {maximizable && (
              <button type="button" className="btn btn-tool" onClick={() => setMaximized((v) => !v)} aria-label={maximized ? 'Restore size' : 'Maximize'} title={maximized ? 'Restore size' : 'Maximize'}>
                <Icon name={maximized ? 'minimize' : 'maximize'} size={14} />
              </button>
            )}
            {collapsible && (
              <button type="button" className="btn btn-tool" onClick={() => setCollapsed((v) => !v)} aria-expanded={!collapsed} aria-label={collapsed ? 'Expand' : 'Collapse'} title={collapsed ? 'Expand' : 'Collapse'}>
                <Icon name={collapsed ? 'plus' : 'minus'} size={14} />
              </button>
            )}
          </div>
        </div>
      )}
      {!collapsed && <div className={`card-body ${bodyClassName}`.trim()}><MaximizedContext.Provider value={maximized}>{children}</MaximizedContext.Provider></div>}
      {!collapsed && footer && <div className="card-footer">{footer}</div>}
    </section>
  );
}

// Dashboard v3 header line: the big figure and its caption on the left, the
// change against the earlier period on the right.
export function CardFigure({ value, caption, change, since }: { value: ReactNode; caption: ReactNode; change?: number | null; since?: string }) {
  return (
    <div className="d-flex">
      <p className="d-flex flex-column mb-0">
        <span className="text-bold text-lg">{value}</span>
        <span>{caption}</span>
      </p>
      {change != null && (
        <p className="ml-auto d-flex flex-column text-right mb-0">
          <Change pct={change} />
          {since && <span className="text-muted">{since}</span>}
        </p>
      )}
    </div>
  );
}

// ↑ 12.5% in green, ↓ 3% in red, as Dashboard v3 shows change.
export function Change({ pct, small = false }: { pct: number; small?: boolean }) {
  const up = pct >= 0;
  const text = `${Math.abs(pct) >= 10 ? Math.abs(pct).toFixed(0) : Math.abs(pct).toFixed(1)}%`;
  return (
    <span className={`${up ? 'text-success' : 'text-danger'} lte-change${small ? ' small' : ''}`}>
      <Icon name={up ? 'arrowUp' : 'arrowDown'} size={small ? 12 : 14} strokeWidth={2.4} />
      <span className="sr-only">{up ? 'up' : 'down'} </span>{text}
    </span>
  );
}

// Percent change, or null when there is no earlier figure to compare with.
export function pctChange(now: number, before: number): number | null {
  if (!before) return null;
  return ((now - before) / before) * 100;
}

// Legend as Dashboard v3 draws it: colored squares at the bottom right.
export function ChartLegend({ items }: { items: Array<{ label: string; color: string }> }) {
  return (
    <div className="d-flex flex-row justify-content-end lte-legend">
      {items.map((i) => (
        <span key={i.label} className="mr-2"><i className="lte-square" style={{ background: i.color }} aria-hidden="true" /> {i.label}</span>
      ))}
    </div>
  );
}
