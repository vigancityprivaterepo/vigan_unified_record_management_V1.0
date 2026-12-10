import type { Office } from '@/lib/api';
import { NavButton, NavHeader, SidebarFrame } from './SidebarFrame';

export type AdminTab =
  | 'mayor'
  | 'dashboard'
  | 'insights'
  | 'reports'
  | 'visualizations:list'
  | 'visualizations:create'
  | 'citizens'
  | 'households'
  | 'gaps'
  | 'assistance'
  | 'disaster'
  | 'renewals'
  | 'heritage'
  | 'privacy'
  | 'sharing'
  | 'queue'
  | 'workspaces'
  | 'offices:list'
  | 'offices:create'
  | 'settings:staff'
  | 'settings:duplicate-matching'
  | `office:${string}`;

// Grouped by what the work is (owner, 2026-10-21). Insights is the Details
// tab of Overview and Matching settings sits inside Duplicate review, so
// neither is its own item; both tabs still exist for old links. The old
// Dashboard ('reports') is the Visualizations page's "On dashboard" view.
const MAIN: Array<{ key: AdminTab; label: string; icon: string }> = [
  { key: 'mayor', label: 'Who needs help', icon: 'heart' },
  { key: 'dashboard', label: 'Overview', icon: 'chart' },
  { key: 'visualizations:list', label: 'Visualizations', icon: 'viz' },
];
const PEOPLE: Array<{ key: AdminTab; label: string; icon: string }> = [
  { key: 'citizens', label: 'Citizens', icon: 'users' },
  { key: 'households', label: 'Households', icon: 'home' },
];
const LISTS: Array<{ key: AdminTab; label: string; icon: string }> = [
  { key: 'gaps', label: 'Program gaps', icon: 'target' },
  { key: 'assistance', label: 'Assistance', icon: 'heart' },
  { key: 'disaster', label: 'Disaster lists', icon: 'alert' },
  { key: 'renewals', label: 'Business renewals', icon: 'store' },
  { key: 'heritage', label: 'Heritage zone', icon: 'map' },
];
const QUALITY: Array<{ key: AdminTab; label: string; icon: string }> = [
  { key: 'queue', label: 'Duplicate review', icon: 'queue' },
];
// RA 10173 work: the DPO acts here, the mayor reads, the administrator has
// no access (personal information).
const PROTECT: Array<{ key: AdminTab; label: string; icon: string }> = [
  { key: 'privacy', label: 'Privacy', icon: 'shield' },
  { key: 'sharing', label: 'Data sharing', icon: 'link' },
];
const MANAGE: Array<{ key: AdminTab; label: string; icon: string }> = [
  { key: 'offices:list', label: 'Offices', icon: 'building' },
  { key: 'settings:staff', label: 'Staff accounts', icon: 'staff' },
];

export const ADMIN_TAB_LABELS: Record<string, string> = {
  ...Object.fromEntries([...MAIN, ...PEOPLE, ...LISTS, ...QUALITY, ...PROTECT, ...MANAGE].map((i) => [i.key, i.label])),
  insights: 'Overview',
  'settings:duplicate-matching': 'Matching settings',
  reports: 'Visualizations',
  workspaces: 'Office workspaces',
  'visualizations:create': 'New visualization',
  'offices:create': 'Create office',
};

// The one place every office comes together (AdminLTE main sidebar).
export function AdminSidebar({ activeTab, onSelect, offices, queueCount, user, only, tag }: {
  activeTab: AdminTab;
  onSelect: (tab: AdminTab) => void;
  offices: Office[];
  queueCount: number;
  user: { name: string; detail: string; initials: string };
  // Under the product name: which console this is.
  tag: string;
  // The pages this account may open (see App.tsx TABS_FOR); every section
  // shows only those.
  only: AdminTab[];
}) {
  const isActive = (key: AdminTab) =>
    activeTab === key ||
    (key === 'visualizations:list' && (activeTab === 'visualizations:create' || activeTab === 'reports')) ||
    (key === 'offices:list' && activeTab === 'offices:create') ||
    (key === 'dashboard' && activeTab === 'insights') ||
    (key === 'queue' && activeTab === 'settings:duplicate-matching');

  const section = (label: string, items: typeof MANAGE) => {
    const shown = items.filter((i) => only.includes(i.key));
    if (!shown.length) return null;
    return (
      <>
        <NavHeader>{label.toUpperCase()}</NavHeader>
        {shown.map((i) => <NavButton key={i.key} active={isActive(i.key)} icon={i.icon} label={i.label} badge={i.key === 'queue' ? queueCount : undefined} onClick={() => onSelect(i.key)} />)}
      </>
    );
  };

  return (
    <SidebarFrame brand="Vigan City Records" brandSub={tag} user={user}>
      {MAIN.filter((i) => only.includes(i.key)).map((i) => (
        <NavButton key={i.key} active={isActive(i.key)} icon={i.icon} label={i.label} onClick={() => onSelect(i.key)} />
      ))}

      {section('People', PEOPLE)}
      {section('Lists to act on', LISTS)}
      {section('Data quality', QUALITY)}

      {only.includes('workspaces') && <NavHeader>OFFICES</NavHeader>}
      {only.includes('workspaces') && <NavButton
        active={activeTab === 'workspaces' || activeTab.startsWith('office:')}
        icon="grid"
        label="Office workspaces"
        count={offices.filter((o) => o.isActive).length}
        onClick={() => onSelect('workspaces')}
      />}

      {section('Data protection', PROTECT)}
      {section('Setup', MANAGE)}
    </SidebarFrame>
  );
}
