import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import type { AdminTab } from '@/components/shell/AdminSidebar';
import { CoverageMatrix } from '@/components/overview/CoverageMatrix';
import { GroupBars } from '@/components/overview/GroupBars';
import { KeyNumbers } from '@/components/overview/KeyNumbers';
import { ProgramFunnel } from '@/components/overview/ProgramFunnel';
import { TodoList, todoItems } from '@/components/overview/TodoList';
import { TrendChart } from '@/components/overview/TrendChart';
import { api, ApiError, type CityAttention, type CityOverview } from '@/lib/api';
import { useAccess } from '@/lib/viewOnly';
import { AdminInsightsPage } from '@/pages/AdminInsightsPage';
import '@/styles/overview.css';

// Overview has two tabs: Summary (this page's key numbers, to-dos, trend
// and coverage) and Details (the charts that used to be the separate
// Insights page). Opening the old Insights link lands on Details.
export function AdminOverviewPage({ onNavigate, initialTab = 'summary' }: { onNavigate?: (tab: AdminTab) => void; initialTab?: 'summary' | 'details' } = {}) {
  const [tab, setTab] = useState(initialTab);
  return (
    <div className="ov" style={{ gap: 16 }}>
      <div className="ov-seg ov-tabs" role="tablist" aria-label="Overview">
        <button type="button" role="tab" aria-selected={tab === 'summary'} aria-pressed={tab === 'summary'} onClick={() => setTab('summary')}>Summary</button>
        <button type="button" role="tab" aria-selected={tab === 'details'} aria-pressed={tab === 'details'} onClick={() => setTab('details')}>Details</button>
      </div>
      {tab === 'summary' ? <CitySummary onNavigate={onNavigate} /> : <AdminInsightsPage embedded />}
    </div>
  );
}

function CitySummary({ onNavigate }: { onNavigate?: (tab: AdminTab) => void }) {
  const access = useAccess();
  // null = the last 12 months; a year = that calendar year.
  const [year, setYear] = useState<number | null>(null);
  const [barangay, setBarangay] = useState<{ code: string; name: string } | null>(null);
  const [data, setData] = useState<CityOverview | null>(null);
  const [attention, setAttention] = useState<CityAttention | null>(null);
  const [duplicates, setDuplicates] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [todoError, setTodoError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    setLoadError(null);
    api.cityOverview({ barangayCode: barangay?.code, months: 12, year: year ?? undefined }).then(setData).catch((err) => { setData(null); setLoadError(err); });
  }, [barangay, year, attempt]);
  useEffect(() => {
    setTodoError(null);
    api.cityAttention().then(setAttention).catch((err) => { setAttention(null); setTodoError(err); });
    if (!access.edit) return; // duplicate review is the administrator's
    api.reviewQueue().then((q) => setDuplicates(q.length)).catch(() => setDuplicates(null));
  }, [attempt, access.edit]);

  async function handleExport() {
    setExportError(null);
    setExporting(true);
    try {
      await api.exportMasterlist();
    } catch (err) {
      setExportError(err instanceof ApiError ? err.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  }

  if (loadError) return <LoadError what="the city overview" error={loadError} onRetry={() => setAttempt((n) => n + 1)} />;
  if (!data) return <span className="spinner" />;

  const asOf = new Date(data.asOf);
  const lastMonth = new Date(asOf.getFullYear(), asOf.getMonth() - 1, 1).toLocaleDateString('en-PH', { month: 'long' });
  const shown = data.year;
  const thisYear = asOf.getFullYear();
  const yearDone = shown !== null && shown < thisYear;
  const compare = shown === null ? lastMonth : String(shown - 1);
  const longDay = (d: Date) => d.toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const asOfLine = shown === null ? `As of ${longDay(asOf)}` : yearDone ? `The year ${shown}, as of December 31` : `${shown} so far, as of ${longDay(asOf)}`;
  const trendLine = shown === null ? 'Last 12 months, all offices' : yearDone ? `January to December ${shown}, all offices` : `January to ${asOf.toLocaleDateString('en-PH', { month: 'long' })} ${shown}, all offices`;
  const todos = attention ? todoItems(attention, duplicates) : [];
  const waiting = todos.filter((t) => t.count > 0).length;

  return (
    <div className="ov">
      <header className="ov-panel ov-head">
        <div className="grow">
          <h1>City overview{barangay ? `: ${barangay.name}` : ''}</h1>
          <p className="asof">{asOfLine}</p>
        </div>
        {barangay && (
          <button type="button" className="ov-filter" onClick={() => setBarangay(null)} aria-label={`Show the whole city, not only ${barangay.name}`}>
            Barangay: {barangay.name} <Icon name="x" size={16} />
          </button>
        )}
        <label className="ov-year">
          <span>Year</span>
          <select className="select" value={year ?? ''} onChange={(e) => setYear(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Last 12 months</option>
            {data.years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        {access.exports && (
          <button type="button" className="ov-btn" onClick={handleExport} disabled={exporting}>
            <Icon name="download" size={18} />
            {exporting ? 'Exporting...' : 'Export masterlist'}
          </button>
        )}
      </header>
      {exportError && <div className="alert danger"><div className="body">{exportError}</div></div>}

      <KeyNumbers kpis={data.kpis} trend={data.trend} compare={compare} year={shown} yearDone={yearDone} />

      <div className="ov-grid ov-grid--todo">
        <section className="ov-panel ov-sec" aria-labelledby="ov-todo">
          <div className="ov-sec-head">
            <h2 id="ov-todo" className="grow">To do</h2>
            {waiting > 0 && <span className="ov-count">{waiting} {waiting === 1 ? 'list needs' : 'lists need'} action</span>}
          </div>
          {todoError != null
            ? <LoadError what="the to do list" error={todoError} onRetry={() => setAttempt((n) => n + 1)} />
            : attention
              ? <TodoList items={todos} access={access} onNavigate={onNavigate} />
              : <span className="spinner" />}
        </section>
        <section className="ov-panel ov-sec" aria-labelledby="ov-trend">
          <div className="ov-sec-head">
            <h2 id="ov-trend" className="grow">Monthly trend</h2>
            <span className="muted">{trendLine}</span>
          </div>
          <TrendChart trend={data.trend} asOf={data.asOf} forecast={!yearDone} />
        </section>
      </div>

      <div className="ov-grid ov-grid--two">
        <section className="ov-panel ov-sec" aria-labelledby="ov-funnel">
          <div className="ov-sec-head"><h2 id="ov-funnel">From registry to programs</h2></div>
          <ProgramFunnel funnel={data.funnel} />
        </section>
        <section className="ov-panel ov-sec" aria-labelledby="ov-groups">
          <div className="ov-sec-head"><h2 id="ov-groups" className="grow">Citizens by group</h2><span className="muted">People per program</span></div>
          <GroupBars groups={data.groups} registered={data.funnel.registered} />
        </section>
      </div>

      <section className="ov-panel ov-sec" aria-labelledby="ov-coverage">
        <div className="ov-sec-head">
          <h2 id="ov-coverage" className="grow">Barangay coverage by office</h2>
          <span className="muted">Lowest coverage first. Choose a barangay to filter the page.</span>
        </div>
        <CoverageMatrix coverage={data.coverage} selected={barangay?.code ?? null} onSelect={setBarangay} />
      </section>
    </div>
  );
}
