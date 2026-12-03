import { useEffect, useRef, useState } from 'react';
import logoUrl from '@/logo.png';
import { Icon } from '@/components/Icon';
import type { Office, OfficeModule } from '@/lib/api';
import { moduleIcon, officeAppearance, officeColor } from '@/lib/officeTheme';
import { adminShortName } from '@/lib/shortNames';

export type OfficeTab = 'home' | 'charts' | 'gaps' | 'disaster' | 'renewals' | 'sharing' | `intake:${string}` | `records:${string}`;

// Scoped navigation for one office: its identity, the office's pages, then
// one line per program or module that opens its records. Registering is on
// Home (the main button) and on each Records page, not repeated here. It stays short
// however many programs an office runs; past FIND_AT programs a filter box
// appears. Nothing from other offices or admin ever appears here.
const FIND_AT = 8;

export function OfficeSidebar({
  office,
  modules,
  activeTab,
  onSelect,
  counts,
  lists,
  footer,
}: {
  office: Office | null;
  modules: OfficeModule[];
  activeTab: OfficeTab;
  onSelect: (tab: OfficeTab) => void;
  counts: Record<string, number | undefined>;
  // Which shared lists this office sees (GET /offices/:id/lists).
  lists?: { programGaps: number; disasterLists: boolean; businessRenewals?: boolean } | null;
  footer: React.ReactNode;
}) {
  const { icon } = officeAppearance(office);
  const short = office ? shortName(office.name) : 'Office';
  const [find, setFind] = useState('');
  const shown = find.trim() ? modules.filter((m) => m.name.toLowerCase().includes(find.trim().toLowerCase())) : modules;
  const openProgram = activeTab.startsWith('records:') || activeTab.startsWith('intake:') ? activeTab.split(':')[1] : null;

  return (
    <aside className="d-sidebar ws-rail--office">
      <div className="ws-identity">
        <div className="ws-identity-city">
          <img src={logoUrl} alt="" />
          City Government of Vigan
        </div>
        <div className="ws-identity-row">
          <div className="ws-tile"><Icon name={icon} size={26} strokeWidth={1.8} /></div>
          <div style={{ minWidth: 0 }}>
            <div className="ws-identity-short">{short}</div>
            <div className="ws-identity-full">{office?.name}</div>
          </div>
        </div>
      </div>

      <nav className="nav-section">
        <NavButton active={activeTab === 'home'} icon="home" label="Home" onClick={() => onSelect('home')} />
        <NavButton active={activeTab === 'charts'} icon="viz" label="Charts" onClick={() => onSelect('charts')} />
        {!!lists?.programGaps && <NavButton active={activeTab === 'gaps'} icon="target" label="Program gaps" onClick={() => onSelect('gaps')} />}
        {lists?.disasterLists && <NavButton active={activeTab === 'disaster'} icon="alert" label="Disaster lists" onClick={() => onSelect('disaster')} />}
        {lists?.businessRenewals && <NavButton active={activeTab === 'renewals'} icon="store" label="Business renewals" onClick={() => onSelect('renewals')} />}
        {/* Other offices' data, through the DPO (RA 10173). */}
        <NavButton active={activeTab === 'sharing'} icon="link" label="Data sharing" onClick={() => onSelect('sharing')} />
        {modules.length > 0 && <div className="nav-label">Programs / Modules</div>}
        {modules.length > FIND_AT && (
          <label className="ws-nav-find">
            <Icon name="search" size={16} />
            <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a program or module" aria-label="Find a program or module" />
          </label>
        )}
        {shown.map((m) => (
          <NavButton
            key={m.id}
            active={openProgram === m.id}
            icon={moduleIcon(m)}
            label={m.name}
            count={counts[m.id]}
            onClick={() => onSelect(`records:${m.id}`)}
          />
        ))}
        {modules.length > FIND_AT && shown.length === 0 && <p className="ws-nav-none">Nothing matches.</p>}
      </nav>

      <div className="sidebar-footer">
        {footer}
      </div>
    </aside>
  );
}

// Home's main button when no main action is set: straight to the form when
// the office runs one program, otherwise a chooser (with a filter once the
// list is long).
export function NewRegistration({ modules, active, onPick }: { modules: OfficeModule[]; active: boolean; onPick: (moduleId: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  const only = modules.length === 1 ? modules[0]! : null;
  const list = q.trim() ? modules.filter((m) => m.name.toLowerCase().includes(q.trim().toLowerCase())) : modules;
  const pick = (id: string) => { setOpen(false); setQ(''); onPick(id); };

  return (
    <div className="ws-picker ws-newreg" ref={box}>
      <button
        type="button"
        className={`btn btn--primary ws-newreg-btn${active ? ' is-on' : ''}`}
        aria-haspopup={only ? undefined : 'menu'}
        aria-expanded={only ? undefined : open}
        onClick={() => (only ? pick(only.id) : setOpen((v) => !v))}
      >
        <Icon name="plus" size={16} strokeWidth={2.4} />
        New registration
      </button>
      {open && !only && (
        <div className="ws-picker-menu" role="menu" aria-label="Register in which program or module">
          {modules.length > 6 && (
            <label className="ws-picker-search">
              <Icon name="search" size={15} />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a program or module" aria-label="Find a program or module" />
            </label>
          )}
          <div className="ws-picker-list">
            {list.map((m) => (
              <button key={m.id} type="button" role="menuitem" className="ws-picker-item" onClick={() => pick(m.id)}>
                <Icon name={moduleIcon(m)} size={16} />
                {m.name}
              </button>
            ))}
            {list.length === 0 && <p className="ws-nav-none">Nothing matches.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

export function NavButton({ active, icon, label, count, badge, tileHue, onClick }: {
  active: boolean; icon: string; label: string; count?: number; badge?: number; tileHue?: number; onClick: () => void;
}) {
  return (
    <button type="button" className={`nav-link${active ? ' is-active' : ''}`} onClick={onClick}>
      {tileHue !== undefined ? (
        <span className="ws-tile ws-tile--sm" style={{ background: officeColor(tileHue, 'acc') }}><Icon name={icon} size={15} /></span>
      ) : (
        <Icon name={icon} />
      )}
      <span title={label}>{label}</span>
      {badge ? <span className="ws-badge">{badge}</span> : count !== undefined ? <span className="ws-count">{compact(count)}</span> : null}
    </button>
  );
}

// 12.4K / 1.2M style (charts guide: round big numbers; exact value in a title).
export function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace('.0', '')}M`;
  return n >= 1000 ? `${(n / 1000).toFixed(1).replace('.0', '')}K` : String(n);
}

// "City Social Welfare and Development Office" -> "Social Welfare and Development"
// is still long, so offices with a well-known acronym-style slug use it.
export function shortName(name: string): string {
  const set = adminShortName(name);
  if (set) return set;
  const s = name.replace(/^City\s+/i, '').replace(/\s+Office$/i, '');
  if (/social welfare/i.test(s)) return 'CSWD';
  if (/business permits/i.test(s)) return 'BPLO';
  if (/disaster risk/i.test(s)) return 'CDRRMO';
  if (/public employment/i.test(s)) return 'PESO';
  if (/environment and natural/i.test(s)) return 'CENRO';
  if (/livelihood/i.test(s)) return 'Livelihood';
  return s;
}
