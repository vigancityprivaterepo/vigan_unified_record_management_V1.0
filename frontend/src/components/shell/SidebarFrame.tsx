import logoUrl from '@/logo.png';
import { Icon } from '@/components/Icon';
import { sidebarClasses, useLayout } from '@/components/shell/ControlSidebar';

// AdminLTE 3 main sidebar: brand link, then the menu. The signed-in user
// shows only in the top bar, not here as well.
// (nav nav-pills nav-sidebar). Its open and collapsed states are body
// classes that App.tsx sets; no AdminLTE JavaScript is used.
export function SidebarFrame({ brand, brandSub, children }: {
  brand: string;
  brandSub?: string;
  children: React.ReactNode;
}) {
  const cls = sidebarClasses(useLayout());
  return (
    <aside className={cls.aside}>
      <a href="#" className={cls.brand} onClick={(e) => e.preventDefault()} title={brandSub ? `${brand}, ${brandSub}` : brand}>
        <img src={logoUrl} alt="City of Vigan seal" className="brand-image img-circle elevation-3" />
        <span className="brand-text font-weight-light">
          {brand}
          {brandSub && <span className="brand-sub">{brandSub}</span>}
        </span>
      </a>

      <div className="sidebar">
        <nav className="mt-3 pt-1" aria-label="Main">
          <ul className={cls.nav} role="menu">
            {children}
          </ul>
        </nav>
      </div>
    </aside>
  );
}

export function NavHeader({ children }: { children: React.ReactNode }) {
  return <li className="nav-header">{children}</li>;
}

export function NavButton({ active, icon, label, count, badge, onClick }: {
  active: boolean; icon: string; label: string; count?: number; badge?: number; onClick: () => void;
}) {
  return (
    <li className="nav-item">
      <a
        href="#"
        role="menuitem"
        className={`nav-link${active ? ' active' : ''}`}
        aria-current={active ? 'page' : undefined}
        title={label}
        onClick={(e) => { e.preventDefault(); onClick(); }}
      >
        <span className="nav-icon nav-tile" aria-hidden="true" style={{ '--tile': tileColor(icon) } as React.CSSProperties}><Icon name={icon} size={17} /></span>
        <p>
          {label}
          {badge ? <span className="right badge badge-danger">{badge}</span>
            : count !== undefined ? <span className="right badge badge-info" title={count.toLocaleString()}>{compact(count)}</span> : null}
        </p>
      </a>
    </li>
  );
}

// Each icon keeps its own colour (picked from its name, so it never changes
// with the menu's order). None is green: green is the theme and the active item.
const TILE_COLORS = ['#7dd3fc', '#c4b5fd', '#fcd34d', '#fda4af', '#fdba74', '#67e8f9', '#a5b4fc', '#f9a8d4'];
function tileColor(icon: string): string {
  let h = 0;
  for (const c of icon) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TILE_COLORS[h % TILE_COLORS.length]!;
}

// Sidebar filter, AdminLTE's sidebar search look.
export function NavFind({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <li className="nav-item px-2 pb-2">
      <div className="input-group input-group-sm">
        <input className="form-control form-control-sidebar" type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
        <div className="input-group-append">
          <span className="btn btn-sidebar" aria-hidden="true"><Icon name="search" size={14} /></span>
        </div>
      </div>
    </li>
  );
}

// 12.4K / 1.2M style (charts guide: round big numbers; exact value in a title).
export function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace('.0', '')}M`;
  return n >= 1000 ? `${(n / 1000).toFixed(1).replace('.0', '')}K` : String(n);
}
