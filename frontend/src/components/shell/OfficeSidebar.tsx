import { useState } from 'react';
import type { Office, OfficeModule } from '@/lib/api';
import { moduleIcon } from '@/lib/officeTheme';
import { adminShortName } from '@/lib/shortNames';
import { NavButton, NavFind, NavHeader, SidebarFrame, compact } from './SidebarFrame';

export { compact };

export type OfficeTab = 'home' | 'charts' | 'files' | 'gaps' | 'disaster' | 'renewals' | 'sharing' | `intake:${string}` | `records:${string}`;

// Scoped navigation for one office (AdminLTE main sidebar): the office's
// pages, then one line per program or module that opens its records.
// Registering is on each program's records page. Past FIND_AT programs a
// filter box appears. Nothing from other offices or admin ever appears here.
const FIND_AT = 8;

export function OfficeSidebar({ office, modules, activeTab, onSelect, counts, lists, user }: {
  office: Office | null;
  modules: OfficeModule[];
  activeTab: OfficeTab;
  onSelect: (tab: OfficeTab) => void;
  counts: Record<string, number | undefined>;
  // Which shared lists this office sees (GET /offices/:id/lists).
  lists?: { programGaps: number; disasterLists: boolean; businessRenewals?: boolean } | null;
  user: { name: string; detail: string; initials: string };
}) {
  const short = office ? shortName(office.name) : 'Office';
  const [find, setFind] = useState('');
  const shown = find.trim() ? modules.filter((m) => m.name.toLowerCase().includes(find.trim().toLowerCase())) : modules;
  const openProgram = activeTab.startsWith('records:') || activeTab.startsWith('intake:') ? activeTab.split(':')[1] : null;

  return (
    <SidebarFrame brand={short} brandSub="City Government of Vigan" user={user}>
      <NavButton active={activeTab === 'home'} icon="home" label="Dashboard" onClick={() => onSelect('home')} />
      <NavButton active={activeTab === 'charts'} icon="viz" label="Charts" onClick={() => onSelect('charts')} />
      <NavButton active={activeTab === 'files'} icon="folder" label="Files" onClick={() => onSelect('files')} />
      {!!lists?.programGaps && <NavButton active={activeTab === 'gaps'} icon="target" label="Program gaps" onClick={() => onSelect('gaps')} />}
      {lists?.disasterLists && <NavButton active={activeTab === 'disaster'} icon="alert" label="Disaster lists" onClick={() => onSelect('disaster')} />}
      {lists?.businessRenewals && <NavButton active={activeTab === 'renewals'} icon="store" label="Business renewals" onClick={() => onSelect('renewals')} />}
      {/* Other offices' data, through the DPO (RA 10173). */}
      <NavButton active={activeTab === 'sharing'} icon="link" label="Data sharing" onClick={() => onSelect('sharing')} />
      {modules.length > 0 && <NavHeader>PROGRAMS / MODULES</NavHeader>}
      {modules.length > FIND_AT && <NavFind value={find} onChange={setFind} placeholder="Find a program" />}
      {shown.map((m) => (
        <NavButton key={m.id} active={openProgram === m.id} icon={moduleIcon(m)} label={m.name} count={counts[m.id]} onClick={() => onSelect(`records:${m.id}`)} />
      ))}
      {modules.length > FIND_AT && shown.length === 0 && <li className="nav-item px-3 text-muted small">Nothing matches.</li>}
    </SidebarFrame>
  );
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
