import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { ControlSidebar, LayoutContext, useLayoutOptions } from '@/components/shell/ControlSidebar';
import { Modal } from '@/components/Modal';
import { HelpContent } from '@/components/shell/HelpContent';
import { NotificationBell } from '@/components/shell/NotificationBell';
import { TopbarSearch } from '@/components/shell/TopbarSearch';
import { AdminSidebar, ADMIN_TAB_LABELS, type AdminTab } from '@/components/shell/AdminSidebar';
import { OfficeSidebar, shortName, type OfficeTab } from '@/components/shell/OfficeSidebar';
import { api, type Office, type OfficeModule, type Session, type StaffRole } from '@/lib/api';
import { initials } from '@/lib/officeTheme';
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
import { OfficeFilesPage } from '@/pages/OfficeFilesPage';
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

// AdminLTE's breakpoint: below 992px the sidebar slides over the page.
function useIsMobile(): boolean {
  const query = '(max-width: 991.98px)';
  const [m, setM] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return m;
}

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
  // Desktop: the sidebar shrinks to icons (AdminLTE sidebar-mini), remembered.
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('vigan-sidebar') === 'mini'; } catch { return false; } });
  const isMobile = useIsMobile();
  const [layout, setLayout, resetLayout] = useLayoutOptions();
  const [customizeOpen, setCustomizeOpen] = useState(false);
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

  // AdminLTE layout state lives on <body>, as AdminLTE's own script would set it.
  const inShell = session !== 'loading' && session !== null && !session.mustChangePassword;
  useEffect(() => {
    const b = document.body.classList;
    const on = (c: string, v: boolean) => b.toggle(c, v);
    on('sidebar-mini', inShell); on('layout-fixed', inShell && layout.sidebarFixed); on('layout-navbar-fixed', inShell && layout.navbarFixed);
    on('layout-footer-fixed', inShell && layout.footerFixed); on('text-sm', inShell && layout.bodySmall);
    on('control-sidebar-slide-open', inShell && customizeOpen);
    for (const c of [...b]) if (c.startsWith('accent-')) b.remove(c);
    if (inShell && layout.accent) b.add(layout.accent);
    on('sidebar-collapse', inShell && (isMobile ? !drawerOpen : collapsed));
    on('sidebar-open', inShell && isMobile && drawerOpen);
    on('dark-mode', theme === 'dark');
  }, [inShell, isMobile, drawerOpen, collapsed, theme, layout, customizeOpen]);
  const toggleSidebar = () => {
    if (isMobile) { setDrawerOpen((v) => !v); return; }
    setCollapsed((c) => { try { localStorage.setItem('vigan-sidebar', c ? 'full' : 'mini'); } catch { /* storage disabled */ } return !c; });
  };
  useEffect(() => {
    if (!profileOpen) return;
    const close = () => setProfileOpen(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [profileOpen]);

  if (session === 'loading') {
    return <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}><span className="spinner-border text-primary" /></div>;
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

  const viewedOffice = isConsole && activeTab.startsWith('office:') ? offices.find((o) => o.id === activeTab.slice(7)) ?? null : null;

  let pageElement: JSX.Element = <div />;
  let crumbs: string[] = [];
  if (isOfficeStaff && session.officeId) {
    const officeId = session.officeId;
    const [kind, moduleId] = activeTab.split(':');
    const activeModule = modules?.find((m) => m.id === moduleId) ?? null;
    const officeName = office?.name ?? 'Office';
    crumbs = [office ? shortName(office.name) : 'Office', ...(activeModule ? [activeModule.name] : []), kind === 'home' ? 'Dashboard' : kind === 'charts' ? 'Charts' : kind === 'files' ? 'Files' : kind === 'gaps' ? 'Program gaps' : kind === 'disaster' ? 'Disaster lists' : kind === 'renewals' ? 'Business renewals' : kind === 'sharing' ? 'Data sharing' : kind === 'intake' ? 'New registration' : 'Records'];
    if (officeLoadError != null) pageElement = <LoadError what="your office's programs" error={officeLoadError} onRetry={() => setOfficeAttempt((n) => n + 1)} />;
    else if (!modules) pageElement = <div style={{ display: 'grid', placeItems: 'center', minHeight: 240 }}><span className="spinner-border text-primary" /></div>;
    else if (kind === 'files') pageElement = <OfficeFilesPage officeId={officeId} />;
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
        <span className="spinner-border text-primary" />
      );
    } else if (kind === 'home' || !activeModule) pageElement = <OfficeHomePage officeId={officeId} modules={modules} counts={counts} onGo={selectTab} />;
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

  const user = {
    name: displayName,
    detail: isOfficeStaff ? session.position || ROLE_LABEL[session.role] : ROLE_LABEL[session.role],
    initials: initials(displayName),
  };
  // The content header title: the page the crumbs end on; a program's
  // records page is titled with the program.
  const pageTitle = isOfficeStaff && crumbs.length === 3 && activeTab.startsWith('records:') ? crumbs[1]! : crumbs[crumbs.length - 1] ?? '';

  const searchScope = isOfficeStaff && session.officeId
    ? { kind: 'office' as const, officeId: session.officeId, modules: modules ?? [] }
    : { kind: 'admin' as const };
  const searchPlaceholder = isOfficeStaff ? `Search ${office ? shortName(office.name) : 'office'} records...` : 'Search all citizens...';
  const signOut = () => { setProfileOpen(false); api.logout().finally(() => setSession(null)); };

  return (
    <LayoutContext.Provider value={layout}>
    <div className="wrapper" data-workspace={isOfficeStaff ? office?.slug ?? 'office' : viewedOffice ? viewedOffice.slug : 'admin'}>
      <nav className={`main-header navbar navbar-expand ${theme === 'dark' && layout.navbar === 'navbar-white navbar-light' ? 'navbar-dark' : layout.navbar}${layout.navbarSmall ? ' text-sm' : ''}${layout.navbarNoBorder ? ' border-bottom-0' : ''}`}>
        <ul className="navbar-nav">
          <li className="nav-item">
            <a className="nav-link" href="#" role="button" aria-label={isMobile ? 'Open navigation' : collapsed ? 'Expand the sidebar' : 'Collapse the sidebar'}
              onClick={(e) => { e.preventDefault(); toggleSidebar(); }}>
              <Icon name="menu" size={18} />
            </a>
          </li>
          <li className="nav-item d-none d-sm-inline-block">
            <a href="#" className="nav-link" onClick={(e) => { e.preventDefault(); selectTab(isOfficeStaff ? 'home' : session.role === 'mayor' ? 'mayor' : 'dashboard'); }}>Home</a>
          </li>
        </ul>

        <ul className="navbar-nav ml-auto">
          {/* The search finds people by name, which not every account may see. */}
          {access.names && (
            <>
              <li className="nav-item navbar-search">
                <TopbarSearch scope={searchScope} placeholder={searchPlaceholder} onOpen={openSearch} onRequestMobile={() => setMobileSearchOpen(true)} />
              </li>
              <li className="nav-item d-md-none">
                <a href="#" className="nav-link" role="button" aria-label={mobileSearchOpen ? 'Close search' : 'Search'} aria-expanded={mobileSearchOpen}
                  onClick={(e) => { e.preventDefault(); setMobileSearchOpen((v) => !v); }}>
                  <Icon name={mobileSearchOpen ? 'x' : 'search'} size={18} />
                </a>
              </li>
            </>
          )}
          {/* The DPO and the mayor are told who accessed personal data (exports, shared data, after hours...) and of password resets on their accounts. */}
          {(session.role === 'dpo' || session.role === 'mayor') && <li className="nav-item"><NotificationBell onOpenPrivacy={() => selectTab('privacy')} /></li>}
          <li className="nav-item">
            <a href="#" className="nav-link" role="button" aria-label="Help" onClick={(e) => { e.preventDefault(); setHelpOpen(true); }}>
              <Icon name="help" size={18} /><span className="nav-text">Help</span>
            </a>
          </li>
          <li className="nav-item">
            <a href="#" className="nav-link" role="button" aria-label="Switch between light and dark mode" onClick={(e) => { e.preventDefault(); toggleTheme(); }}>
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
            </a>
          </li>
          <li className="nav-item">
            <a href="#" className="nav-link" role="button" aria-label="Customize layout" aria-expanded={customizeOpen} title="Customize layout" onClick={(e) => { e.preventDefault(); setCustomizeOpen((v) => !v); }}>
              <Icon name="grid" size={18} />
            </a>
          </li>
          <li className={`nav-item dropdown${profileOpen ? ' show' : ''}`}>
            <a href="#" className="nav-link" role="button" aria-haspopup="menu" aria-expanded={profileOpen}
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); setProfileOpen((v) => !v); }}>
              <span className="nav-avatar" aria-hidden="true">{user.initials}</span>
              <span className="nav-text">{displayName}</span>
            </a>
            {profileOpen && (
              <div className="dropdown-menu dropdown-menu-right show" role="menu">
                <span className="dropdown-item-text">
                  <strong className="d-block">{displayName}</strong>
                  <small className="text-muted">{session.position || ROLE_LABEL[session.role]} · {session.username}</small>
                </span>
                <div className="dropdown-divider" />
                <button type="button" className="dropdown-item text-danger" role="menuitem" onClick={signOut}>
                  <Icon name="logout" size={16} /> Sign out
                </button>
              </div>
            )}
          </li>
        </ul>
      </nav>

      {isOfficeStaff ? (
        <OfficeSidebar office={office} modules={modules ?? []} activeTab={activeTab as OfficeTab} onSelect={selectTab} counts={counts} lists={officeLists} user={user} />
      ) : (
        <AdminSidebar activeTab={activeTab as AdminTab} onSelect={selectTab} offices={offices} queueCount={queueCount} user={user} only={allowed}
          tag={session.role === 'admin' ? 'Administration console' : session.role === 'dpo' ? 'Data Protection Officer' : session.role === 'mayor' ? 'City Mayor (read only)' : 'City view (view only)'} />
      )}

      <div className="content-wrapper">
        {mobileSearchOpen && access.names && (
          <div className="ws-search-mobile px-3 pt-3" onKeyDown={(e) => e.key === 'Escape' && setMobileSearchOpen(false)}>
            <TopbarSearch scope={searchScope} placeholder={searchPlaceholder} onOpen={openSearch} autoFocus />
          </div>
        )}
        <div className="content-header">
          <div className="container-fluid">
            <div className="row mb-2">
              <div className="col-sm-6"><h1 className="m-0">{pageTitle}</h1></div>
              <div className="col-sm-6">
                <ol className="breadcrumb float-sm-right">
                  {crumbs.map((c, i) => (
                    <li key={i} className={`breadcrumb-item${i === crumbs.length - 1 ? ' active' : ''}`} aria-current={i === crumbs.length - 1 ? 'page' : undefined}>{c}</li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </div>
        <section className="content">
          <div className="container-fluid">
            <AccessContext.Provider value={access}>{pageElement}</AccessContext.Provider>
          </div>
        </section>
      </div>

      {helpOpen && (
        <Modal title="How this works" eyebrow={isOfficeStaff ? office?.name ?? 'Office' : CONSOLE_NAME[session.role]} onClose={() => setHelpOpen(false)}>
          <HelpContent role={session.role} lists={officeLists} modules={modules ?? []} />
        </Modal>
      )}

      <ControlSidebar opts={layout} set={setLayout} reset={resetLayout} theme={theme} onTheme={toggleTheme} collapsed={collapsed} onCollapse={toggleSidebar} />

      <footer className={`main-footer${layout.footerSmall ? ' text-sm' : ''}`}>
        <strong>Vigan City</strong> · Unified Central Record Management System
        <div className="float-right d-none d-sm-inline-block">{displayName} · {ROLE_LABEL[session.role]}</div>
      </footer>

      {/* AdminLTE's overlay: tapping outside the open sidebar on a phone closes it. */}
      <div id="sidebar-overlay" onClick={() => setDrawerOpen(false)} />
    </div>
    </LayoutContext.Provider>
  );
}
