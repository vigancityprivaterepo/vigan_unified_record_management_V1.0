import logoUrl from '@/logo.png';
import { Icon } from '@/components/Icon';
import { sidebarClasses, useLayout } from '@/components/shell/ControlSidebar';

// AdminLTE 3 main sidebar: brand link, user panel, then the menu
// (nav nav-pills nav-sidebar). Its open and collapsed states are body
// classes that App.tsx sets; no AdminLTE JavaScript is used.
export function SidebarFrame({ brand, brandSub, user, children }: {
  brand: string;
  brandSub?: string;
  user: { name: string; detail: string; initials: string };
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
        <div className="user-panel mt-3 pb-3 mb-3 d-flex">
          <div className="image"><span className="avatar elevation-2" aria-hidden="true">{user.initials}</span></div>
          <div className="info">
            <a href="#" className="d-block" onClick={(e) => e.preventDefault()}>{user.name}</a>
            <small>{user.detail}</small>
          </div>
        </div>

        <nav className="mt-2" aria-label="Main">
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
        <Icon name={icon} className="nav-icon" />
        <p>
          {label}
          {badge ? <span className="right badge badge-danger">{badge}</span>
            : count !== undefined ? <span className="right badge badge-info" title={count.toLocaleString()}>{compact(count)}</span> : null}
        </p>
      </a>
    </li>
  );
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
