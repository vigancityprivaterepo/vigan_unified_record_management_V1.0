import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { Modal } from '@/components/Modal';
import { HelpContent } from '@/components/shell/HelpContent';
import { NotificationBell } from '@/components/shell/NotificationBell';
import { TopbarSearch } from '@/components/shell/TopbarSearch';
import { AdminSidebar, ADMIN_TAB_LABELS, type AdminTab } from '@/components/shell/AdminSidebar';
import { OfficeSidebar, shortName, type OfficeTab } from '@/components/shell/OfficeSidebar';
import { api, type Office, type OfficeModule, type Session, type StaffRole } from '@/lib/api';
import { ADMIN_HUE, MONOCHROME, initials, officeAppearance, officeColor } from '@/lib/officeTheme';
import { AccessContext, accessFor } from '@/lib/viewOnly';
import { AdminOfficeWorkspacePage } from '@/pages/AdminOfficeWorkspacePage';
import { AdminOverviewPage } from '@/pages/AdminOverviewPage';
import { AllOfficesPage } from '@/pages/AllOfficesPage';
import { AllVisualizationsPage, VisualizationBoard } from '@/pages/AllVisualizationsPage';
import { CitizensPage } from '@/pages/CitizensPage';
import { CreateOfficePage } from '@/pages/CreateOfficePage';
import { CreateVisualizationPage } from '@/pages/CreateVisualizationPage';
import { DuplicateMatchingPage } from '@/pages/DuplicateMatchingPage';
import { DuplicateReviewQueuePage } from '@/pages/DuplicateReviewQueuePage';
import { DynamicOfficeIntakePage } from '@/pages/DynamicOfficeIntakePage';
import { DynamicOfficeRecordsPage } from '@/pages/DynamicOfficeRecordsPage';
import { HouseholdsPage } from '@/pages/HouseholdsPage';
import { ProgramGapsPage } from '@/pages/ProgramGapsPage';
import { DisasterListsPage } from '@/pages/DisasterListsPage';
import { AssistancePage } from '@/pages/AssistancePage';
import { MayorDashboardPage } from '@/pages/MayorDashboardPage';
import { BusinessRenewalsPage } from '@/pages/BusinessRenewalsPage';
import { HeritageZonePage } from '@/pages/HeritageZonePage';
import { PrivacyPage } from '@/pages/PrivacyPage';
import { DataSharingPage } from '@/pages/DataSharingPage';
import { OfficeDataSharingPage } from '@/pages/OfficeDataSharingPage';
import { ChangePasswordPage, LoginPage } from '@/pages/LoginPage';
import { OfficeHomePage } from '@/pages/OfficeHomePage';
import { OfficeWorkspacesPage } from '@/pages/OfficeWorkspacesPage';
import { StaffAccountsPage } from '@/pages/StaffAccountsPage';

type Tab = AdminTab | OfficeTab;

// initialQuery: the top-bar search text, or a filter another page opened
// this one with (Offices -> Staff passes the office id).
type AdminPageProps = { onNavigate: (tab: AdminTab, filter?: string) => void; initialQuery?: string };

const PAGE_BY_ADMIN_TAB: Partial<Record<AdminTab, (props: AdminPageProps) => JSX.Element>> = {
  dashboard: AdminOverviewPage,
  insights: (p: AdminPageProps) => <AdminOverviewPage {...p} initialTab="details" />,
  // The old Dashboard page is folded into Visualizations ("On dashboard" toggle).
  reports: AllVisualizationsPage,
  'visualizations:create': CreateVisualizationPage,
  'visualizations:list': AllVisualizationsPage,
  citizens: CitizensPage,
  households: HouseholdsPage,
  gaps: () => <ProgramGapsPage />,
  assistance: AssistancePage,
  mayor: MayorDashboardPage,
  disaster: () => <DisasterListsPage />,
  renewals: () => <BusinessRenewalsPage />,
  heritage: HeritageZonePage,
  privacy: PrivacyPage,
  sharing: DataSharingPage,
  queue: DuplicateReviewQueuePage,
  workspaces: OfficeWorkspacesPage,
  'offices:create': CreateOfficePage,
  'offices:list': AllOfficesPage,
  'settings:staff': StaffAccountsPage,
  'settings:duplicate-matching': DuplicateMatchingPage,
};

const ROLE_LABEL: Record<StaffRole, string> = {
  admin: 'Administrator', office_staff: 'Office staff', viewer: 'City official (view only)', dpo: 'Data Protection Officer', mayor: 'City Mayor',
};
const CONSOLE_NAME: Record<StaffRole, string> = {
  admin: 'Administration', office_staff: 'Office', viewer: 'City view', dpo: 'Data protection', mayor: 'City view',
};

// The pages each admin-console account may open (owner decision 2026-10-20,
// RA 10173). The backend enforces the same split (middleware/auth.ts).
const ALL_TABS: AdminTab[] = [
  'mayor', 'dashboard', 'visualizations:list', 'visualizations:create', 'reports', 'insights', 'citizens', 'households', 'gaps', 'assistance',
  'disaster', 'renewals', 'heritage', 'queue', 'workspaces', 'privacy', 'sharing', 'offices:list', 'offices:create', 'settings:staff',
  'settings:duplicate-matching',
];
// Viewer (councilors): counts and charts, no lists of people.
const VIEWER_TABS: AdminTab[] = ['dashboard', 'visualizations:list', 'reports', 'insights', 'gaps', 'assistance'];
// Administrator: the system, without personal information.
const ADMIN_TABS = ALL_TABS.filter((t) => !['mayor', 'citizens', 'households', 'privacy', 'sharing'].includes(t));
// DPO and mayor: everything people-related, none of the system setup.
const OVERSIGHT_TABS = ALL_TABS.filter((t) => !['visualizations:create', 'queue', 'offices:list', 'offices:create', 'settings:staff', 'settings:duplicate-matching'].includes(t));
const tabsFor = (role: StaffRole): AdminTab[] =>
  role === 'viewer' ? VIEWER_TABS : role === 'admin' ? ADMIN_TABS : role === 'dpo' || role === 'mayor' ? OVERSIGHT_TABS : [];

function useTheme(): [string, () => void] {
  const [theme, setTheme] = useState<string>(() => document.documentElement.getAttribute('data-theme') || 'light');
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('vigan-theme', theme); } catch { /* storage disabled */ }
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}

export default function App() {
  const [session, setSession] = useState<Session | null | 'loading'>('loading');
  const [tab, setTab] = useState<Tab | null>(null);
  const [theme, toggleTheme] = useTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [office, setOffice] = useState<Office | null>(null);
  const [modules, setModules] = useState<OfficeModule[] | null>(null);
  // Shared lists this office sees (Program gaps, Disaster lists), for the sidebar.
  const [officeLists, setOfficeLists] = useState<{ programGaps: number; disasterLists: boolean; businessRenewals: boolean } | null>(null);
  const [counts, setCounts] = useState<Record<string, number | undefined>>({});
  const [offices, setOffices] = useState<Office[]>([]);
  const [queueCount, setQueueCount] = useState(0);
  // Office staff: their office's programs failed to load (not "no programs").
  const [officeLoadError, setOfficeLoadError] = useState<unknown>(null);
  const [officeAttempt, setOfficeAttempt] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  // Small screens: the top-bar search collapses to a button that opens a
  // full-width search row under the top bar.
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  // Query carried from the top-bar search into the list page it opened.
  const [searchSeed, setSearchSeed] = useState<{ tab: Tab; q: string; n: number } | null>(null);

  useEffect(() => { api.me().then(setSession).catch(() => setSession(null)); }, []);

  const isOfficeStaff = session !== 'loading' && session !== null && session.role === 'office_staff';
  const isAdmin = session !== 'loading' && session !== null && session.role === 'admin';
  // Every admin-console account: administrator, viewer, DPO, mayor.
  const isConsole = session !== 'loading' && session !== null && session.role !== 'office_staff';

  useEffect(() => {
    if (!isOfficeStaff || !session.officeId) return;
    const officeId = session.officeId;
    setOfficeLoadError(null);
    api.getOffice(officeId).then(setOffice).catch(() => setOffice(null));
    api.officeLists(officeId).then(setOfficeLists).catch(() => setOfficeLists(null));
    api.getOfficeModules(officeId).then((ms) => {
      setModules(ms);
      // First page is enough -- we only need `total` for the sidebar counts.
      ms.forEach((m) => api.myOfficeModuleRecords(officeId, m.id).then((p) => setCounts((c) => ({ ...c, [m.id]: p.counts.all - p.counts.review }))).catch(() => undefined));
    }).catch((err) => { setModules(null); setOfficeLoadError(err); });
  }, [isOfficeStaff, session, officeAttempt]);

  useEffect(() => {
    if (!isConsole) return;
    api.listOffices().then(setOffices).catch(() => setOffices([]));
    if (isAdmin) api.reviewQueue().then((q) => setQueueCount(q.length)).catch(() => setQueueCount(0));
  }, [isAdmin, isConsole, tab]);

  useEffect(() => { document.body.classList.toggle('has-drawer-open', drawerOpen); }, [drawerOpen]);
  useEffect(() => {
    if (!profileOpen) return;
    const close = () => setProfileOpen(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [profileOpen]);

  if (session === 'loading') {
    return <div className="content" style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}><span className="spinner" /></div>;
  }
  if (!session) return <LoginPage onLogin={setSession} />;
  if (session.mustChangePassword) {
    return (
      <ChangePasswordPage
        session={session}
        onDone={() => setSession({ ...session, mustChangePassword: false })}
        onSignOut={() => { api.logout().finally(() => setSession(null)); }}
      />
    );
  }

  const access = accessFor(session.role);
  const allowed = tabsFor(session.role);
  const mayOpen = (key: Tab) => isOfficeStaff || (key.startsWith('office:') ? allowed.includes('workspaces') : allowed.includes(key as AdminTab));
  // The mayor lands on Who needs help (the mayor's dashboard).
  const wanted: Tab = tab ?? (isOfficeStaff ? 'home' : session.role === 'mayor' ? 'mayor' : 'dashboard');
  const activeTab: Tab = mayOpen(wanted) ? wanted : 'dashboard';
  const selectTab = (key: Tab) => {
    if (!mayOpen(key)) return;
    setTab(key); setSearchSeed(null); setDrawerOpen(false); window.scrollTo(0, 0);
  };
  const openSearch = (target: string, q: string) => {
    setMobileSearchOpen(false);
    selectTab(target as Tab);
    setSearchSeed((prev) => ({ tab: target as Tab, q, n: (prev?.n ?? 0) + 1 }));
  };
  const seedFor = (key: Tab) => (searchSeed?.tab === key ? searchSeed : null);
  const displayName = session.fullName || session.username;

  // The one variable that makes each workspace look like its own place.
  const viewedOffice = isConsole && activeTab.startsWith('office:') ? offices.find((o) => o.id === activeTab.slice(7)) ?? null : null;
  const hue = isOfficeStaff ? officeAppearance(office).hue : viewedOffice ? officeAppearance(viewedOffice).hue : ADMIN_HUE;

  let pageElement: JSX.Element = <div />;
  let crumbs: string[] = [];
  if (isOfficeStaff && session.officeId) {
    const officeId = session.officeId;
    const [kind, moduleId] = activeTab.split(':');
    const activeModule = modules?.find((m) => m.id === moduleId) ?? null;
    const officeName = office?.name ?? 'Office';
    crumbs = [office ? shortName(office.name) : 'Office', ...(activeModule ? [activeModule.name] : []), kind === 'home' ? 'Home' : kind === 'charts' ? 'Charts' : kind === 'gaps' ? 'Program gaps' : kind === 'disaster' ? 'Disaster lists' : kind === 'renewals' ? 'Business renewals' : kind === 'sharing' ? 'Data sharing' : kind === 'intake' ? 'New registration' : 'Records'];
    if (officeLoadError != null) pageElement = <LoadError what="your office's programs" error={officeLoadError} onRetry={() => setOfficeAttempt((n) => n + 1)} />;
    else if (!modules) pageElement = <div style={{ display: 'grid', placeItems: 'center', minHeight: 240 }}><span className="spinner" /></div>;
    else if (kind === 'gaps') pageElement = <ProgramGapsPage officeId={officeId} />;
    else if (kind === 'disaster') pageElement = <DisasterListsPage officeId={officeId} />;
    else if (kind === 'renewals') pageElement = <BusinessRenewalsPage officeId={officeId} />;
    else if (kind === 'sharing') pageElement = <OfficeDataSharingPage officeId={officeId} />;
    else if (kind === 'charts') {
      // Office staff's own charts: their office's programs only.
      pageElement = office ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <VisualizationBoard title="Charts" officeScope={{ office, modules }} />
        </div>
      ) : (
        <span className="spinner" />
      );
    } else if (kind === 'home' || !activeModule) pageElement = <OfficeHomePage officeId={officeId} office={office} modules={modules} userName={displayName} onGo={selectTab}
      searchBox={<TopbarSearch scope={{ kind: 'office', officeId, modules }} placeholder={`Search ${office ? shortName(office.name) : 'office'} records...`} onOpen={openSearch} />} />;
    else if (kind === 'records') {
      const seed = seedFor(activeTab);
      pageElement = <DynamicOfficeRecordsPage key={`${activeModule.id}:${seed?.n ?? 0}`} officeId={officeId} officeName={officeName} module={activeModule} initialQuery={seed?.q} onNew={() => selectTab(`intake:${activeModule.id}`)} onGo={(tab) => selectTab(tab as OfficeTab)} />;
    }
    else pageElement = <DynamicOfficeIntakePage key={activeModule.id} officeId={officeId} officeName={officeName} module={activeModule} onViewRecords={() => selectTab(`records:${activeModule.id}`)} />;
  } else if (viewedOffice) {
    crumbs = [CONSOLE_NAME[session.role], 'Office workspaces', shortName(viewedOffice.name)];
    pageElement = <AdminOfficeWorkspacePage key={viewedOffice.id} office={viewedOffice} />;
  } else {
    const Page = PAGE_BY_ADMIN_TAB[activeTab as AdminTab];
    crumbs = [CONSOLE_NAME[session.role], ADMIN_TAB_LABELS[activeTab] ?? ''];
    const seed = seedFor(activeTab);
    pageElement = Page ? <Page key={seed?.n ?? 0} onNavigate={(t, f) => (f ? openSearch(t, f) : selectTab(t))} initialQuery={seed?.q} /> : <div />;
  }

  const userCard = (
    <div className="ws-usercard">
      <button
        type="button"
        className="workspace"
        aria-haspopup="menu"
        aria-expanded={profileOpen}
        onClick={(e) => { e.stopPropagation(); setProfileOpen((v) => !v); }}
      >
        <div className="workspace-avatar" style={{ background: MONOCHROME ? 'var(--primary)' : officeColor(hue, 'acc'), color: '#fff' }}>{initials(displayName)}</div>
        <div className="workspace-text">
          <div className="workspace-name">{displayName}</div>
          <div className="workspace-role">{session.position || ROLE_LABEL[session.role]} · {session.username}</div>
        </div>
      </button>
      {profileOpen && (
        <div className="ws-usercard-menu" role="menu">
          <button className="dd-menu-item danger" role="menuitem" onClick={() => { setProfileOpen(false); api.logout().finally(() => setSession(null)); }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>
            Sign out
          </button>
        </div>
      )}
    </div>
  );

  const searchScope = isOfficeStaff && session.officeId
    ? { kind: 'office' as const, officeId: session.officeId, modules: modules ?? [] }
    : { kind: 'admin' as const };
  const searchPlaceholder = isOfficeStaff ? `Search ${office ? shortName(office.name) : 'office'} records...` : 'Search all citizens...';

  return (
    <div className={MONOCHROME ? 'shell ws-mono' : 'shell'} data-workspace={isOfficeStaff ? office?.slug ?? 'office' : viewedOffice ? viewedOffice.slug : 'admin'} style={{ '--hue': hue } as React.CSSProperties}>
      <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)} />
      {isOfficeStaff ? (
        <OfficeSidebar office={office} modules={modules ?? []} activeTab={activeTab as OfficeTab} onSelect={selectTab} counts={counts} lists={officeLists} footer={userCard} />
      ) : (
        <AdminSidebar activeTab={activeTab as AdminTab} onSelect={selectTab} offices={offices} queueCount={queueCount} footer={userCard} only={allowed}
          tag={session.role === 'admin' ? 'Administration console' : session.role === 'dpo' ? 'Data Protection Officer' : session.role === 'mayor' ? 'City Mayor (read only)' : 'City view (view only)'} />
      )}

      <div className="main">
        <header className="d-topbar">
          <div className="crumbs">
            <button className="hamburger" aria-label="Open navigation" onClick={() => setDrawerOpen(true)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /></svg>
            </button>
            {crumbs.map((c, i) => (
              <span key={i} style={{ display: 'contents' }}>
                {i > 0 && <svg className="sep" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m9 18 6-6-6-6" /></svg>}
                <span className={i === crumbs.length - 1 ? 'current' : undefined}>{c}</span>
              </span>
            ))}
          </div>
          <div className="topbar-actions">
            {/* The search finds people by name, which not every account may see. */}
            {access.names && (
              <>
                <TopbarSearch scope={searchScope} placeholder={searchPlaceholder} onOpen={openSearch} onRequestMobile={() => setMobileSearchOpen(true)} />
                <button
                  type="button"
                  className="btn btn--ghost ws-topbar-btn ws-search-toggle"
                  aria-label={mobileSearchOpen ? 'Close search' : 'Search'}
                  aria-expanded={mobileSearchOpen}
                  onClick={() => setMobileSearchOpen((v) => !v)}
                >
                  <Icon name={mobileSearchOpen ? 'x' : 'search'} size={18} />
                </button>
              </>
            )}
            {/* The DPO and the mayor are told who accessed personal data (exports, shared data, after hours...) and of password resets on their accounts. */}
            {(session.role === 'dpo' || session.role === 'mayor') && <NotificationBell onOpenPrivacy={() => selectTab('privacy')} />}
            <button className="btn btn--ghost ws-topbar-btn" aria-label="Help" onClick={() => setHelpOpen(true)}>
              <Icon name="help" size={16} />
              <span>Help</span>
            </button>
            <button className="btn btn--ghost ws-topbar-btn" onClick={toggleTheme} aria-label="Switch between light and dark mode">
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </header>
        {mobileSearchOpen && access.names && (
          <div className="ws-search-mobile" onKeyDown={(e) => e.key === 'Escape' && setMobileSearchOpen(false)}>
            <TopbarSearch scope={searchScope} placeholder={searchPlaceholder} onOpen={openSearch} autoFocus />
          </div>
        )}

        <main className="content"><AccessContext.Provider value={access}>{pageElement}</AccessContext.Provider></main>

        {helpOpen && (
          <Modal title="How this works" eyebrow={isOfficeStaff ? office?.name ?? 'Office' : CONSOLE_NAME[session.role]} onClose={() => setHelpOpen(false)}>
            <HelpContent role={session.role} lists={officeLists} modules={modules ?? []} />
          </Modal>
        )}

        <footer className="d-footer">
          <div>Vigan City &middot; Unified Central Record Management System</div>
          <div className="d-footer-meta"><span>{displayName}</span><span>{ROLE_LABEL[session.role]}</span></div>
        </footer>
      </div>
    </div>
  );
}
