import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import type { AdminTab } from '@/components/shell/AdminSidebar';
import { CoverageMatrix } from '@/components/overview/CoverageMatrix';
import { GroupBars } from '@/components/overview/GroupBars';
import { Panel } from '@/components/overview/Panel';
import { ProgramFunnel } from '@/components/overview/ProgramFunnel';
import { TodoList, todoItems } from '@/components/overview/TodoList';
import { Card, CardFigure, Change, pctChange } from '@/components/lte/Card';
import { LteBarChart, LteLineChart } from '@/components/lte/LteCharts';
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
      <ul className="nav nav-pills" role="tablist" aria-label="Overview">
        <li className="nav-item"><button type="button" role="tab" className={`nav-link${tab === 'summary' ? ' active' : ''}`} aria-selected={tab === 'summary'} onClick={() => setTab('summary')}>Summary</button></li>
        <li className="nav-item"><button type="button" role="tab" className={`nav-link${tab === 'details' ? ' active' : ''}`} aria-selected={tab === 'details'} onClick={() => setTab('details')}>Details</button></li>
      </ul>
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
  // Bar chart: the year shown (or this year) month by month against the year before.
  const [years, setYears] = useState<{ now: CityOverview; before: CityOverview } | null>(null);

  useEffect(() => {
    setLoadError(null);
    api.cityOverview({ barangayCode: barangay?.code, months: 12, year: year ?? undefined }).then(setData).catch((err) => { setData(null); setLoadError(err); });
  }, [barangay, year, attempt]);
  useEffect(() => {
    const y = year ?? new Date().getFullYear();
    Promise.all([
      api.cityOverview({ barangayCode: barangay?.code, year: y }),
      api.cityOverview({ barangayCode: barangay?.code, year: y - 1 }),
    ]).then(([now, before]) => setYears({ now, before })).catch(() => setYears(null));
  }, [barangay, year]);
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
  if (!data) return <span className="spinner-border text-primary" />;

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

  const { citizens, entries, multiProgram: m, barangays: b } = data.kpis;
  const share = m.nowOf ? (m.now / m.nowOf) * 100 : 0;
  const months = data.trend.map((p) => monthName(p.month));
  const periodEntries = data.trend.reduce((s, p) => s + p.entries, 0);
  const barYear = years ? years.now.year ?? thisYear : null;
  const groups = [...data.groups].sort((x, y) => y.citizens - x.citizens).slice(0, 6);

  return (
    <div className="ov">
      <div className="d-flex align-items-center flex-wrap mb-1" style={{ gap: 10 }}>
        <div className="mr-auto">
          <strong>City overview{barangay ? `: ${barangay.name}` : ''}</strong>
          <div className="text-muted small">{asOfLine}</div>
        </div>
        {barangay && (
          <button type="button" className="btn btn-sm btn-default" onClick={() => setBarangay(null)} aria-label={`Show the whole city, not only ${barangay.name}`}>
            Barangay: {barangay.name} <Icon name="x" size={14} />
          </button>
        )}
        <label className="d-flex align-items-center mb-0" style={{ gap: 8 }}>
          <span className="text-muted small">Year</span>
          <select className="form-control form-control-sm" value={year ?? ''} onChange={(e) => setYear(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Last 12 months</option>
            {data.years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        {access.exports && (
          <button type="button" className="btn btn-sm btn-primary" onClick={handleExport} disabled={exporting}>
            <Icon name="download" size={14} /> {exporting ? 'Exporting...' : 'Export masterlist'}
          </button>
        )}
      </div>
      {exportError && <div className="alert alert-danger"><div className="body">{exportError}</div></div>}

      {/* Dashboard v1 info boxes */}
      <div className="row">
        <InfoBox color="bg-info" icon="users" text="Citizens in the registry" value={citizens.now.toLocaleString()} change={pctChange(citizens.now, citizens.prev)} since={`vs ${compare}`} />
        <InfoBox color="bg-danger" icon="records" text={shown === null ? 'Entries this month' : `Entries in ${shown}`} value={entries.now.toLocaleString()} change={pctChange(entries.now, entries.prev)} since={yearDone ? `vs ${compare}` : `so far vs ${compare}`} />
        <InfoBox color="bg-success" icon="link" text="In 2 or more programs" value={`${share.toFixed(1)}%`} sub={`${m.now.toLocaleString()} citizens`} progress={share} />
        <InfoBox color="bg-warning" icon="map" text="Barangays covered" value={`${b.now} of ${b.total}`} sub={b.total - b.now === 0 ? 'All reached' : `${b.total - b.now} not reached`} progress={b.total ? (b.now / b.total) * 100 : 0} />
      </div>

      {/* Dashboard v3 chart cards */}
      <div className="row">
        <div className="col-lg-6">
          <Card title="Entries" maximizable tools={onNavigate && <a href="#" className="lte-card-link" onClick={(e) => { e.preventDefault(); onNavigate('visualizations:list'); }}>View report</a>}>
            <CardFigure value={periodEntries.toLocaleString()} caption="Entries over time" change={pctChange(entries.now, entries.prev)} since={`Since ${compare}`} />
            <LteLineChart label={`Entries and new citizens by month, ${trendLine}`} labels={months}
              series={[{ name: 'Entries', data: data.trend.map((p) => p.entries) }, { name: 'New citizens', data: data.trend.map((p) => p.newCitizens) }]} />
          </Card>
        </div>
        <div className="col-lg-6">
          <Card title="Entries by month" maximizable tools={onNavigate && <a href="#" className="lte-card-link" onClick={(e) => { e.preventDefault(); onNavigate('visualizations:list'); }}>View report</a>}>
            {years && barYear ? (() => {
              const nowTotal = years.now.trend.reduce((s, p) => s + p.entries, 0);
              const beforeTotal = years.before.trend.reduce((s, p) => s + p.entries, 0);
              return (
                <>
                  <CardFigure value={nowTotal.toLocaleString()} caption={`Entries in ${barYear}`} change={pctChange(nowTotal, beforeTotal)} since={`Since ${barYear - 1}`} />
                  <LteBarChart label={`Entries by month, ${barYear} against ${barYear - 1}`} labels={years.before.trend.map((p) => monthName(p.month).toUpperCase())}
                    series={[
                      { name: String(barYear), data: years.before.trend.map((p) => years.now.trend.find((q) => q.month.slice(5) === p.month.slice(5))?.entries ?? 0) },
                      { name: String(barYear - 1), data: years.before.trend.map((p) => p.entries) },
                    ]} />
                </>
              );
            })() : <span className="spinner-border text-primary" />}
          </Card>
        </div>
      </div>

      <div className="row">
        <div className="col-lg-6">
          <Card title="Programs" maximizable bodyClassName="table-responsive p-0"
            tools={onNavigate && access.names && <a href="#" className="lte-card-link" onClick={(e) => { e.preventDefault(); onNavigate('workspaces'); }}>All offices</a>}>
            <table className="table table-striped table-valign-middle mb-0">
              <thead><tr><th>Program</th><th>Office</th><th className="text-right">Citizens</th><th className="text-right">Share</th></tr></thead>
              <tbody>
                {groups.map((g) => (
                  <tr key={g.moduleId}>
                    <td><span className="lte-program"><span className="lte-avatar" aria-hidden="true"><Icon name={g.officeIcon} size={16} /></span>{g.name}</span></td>
                    <td className="text-muted">{g.office}</td>
                    <td className="text-right">{g.citizens.toLocaleString()}</td>
                    <td className="text-right"><small className="text-success mr-1">{data.funnel.registered ? ((g.citizens / data.funnel.registered) * 100).toFixed(1) : '0'}%</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
        <div className="col-lg-6">
          <Card title="To do" maximizable tools={waiting > 0 && <span className="badge badge-danger">{waiting} {waiting === 1 ? 'list needs' : 'lists need'} action</span>}>
            {todoError != null
              ? <LoadError what="the to do list" error={todoError} onRetry={() => setAttempt((n) => n + 1)} />
              : attention
                ? <TodoList items={todos} access={access} onNavigate={onNavigate} />
                : <span className="spinner-border text-primary" />}
          </Card>
        </div>
      </div>

      <div className="row">
        <div className="col-lg-6">
          <Panel id="ov-funnel" title="From registry to programs"><ProgramFunnel funnel={data.funnel} /></Panel>
        </div>
        <div className="col-lg-6">
          <Panel id="ov-groups" title="Citizens by group" aside={<span className="text-muted small mr-2">People per program</span>}>
            <GroupBars groups={data.groups} registered={data.funnel.registered} />
          </Panel>
        </div>
      </div>

      <Panel id="ov-coverage" title="Barangay coverage by office" aside={<span className="text-muted small mr-2">Lowest coverage first. Choose a barangay to filter the page.</span>}>
        <CoverageMatrix coverage={data.coverage} selected={barangay?.code ?? null} onSelect={setBarangay} />
      </Panel>
    </div>
  );
}

const monthName = (ym: string) => new Date(`${ym}-01T00:00`).toLocaleDateString('en-PH', { month: 'short' });

// AdminLTE info box: colored icon square, caption, figure, and either the
// change against the earlier period or a progress bar.
function InfoBox({ color, icon, text, value, change, since, sub, progress }: {
  color: string; icon: string; text: string; value: string; change?: number | null; since?: string; sub?: string; progress?: number;
}) {
  return (
    <div className="col-12 col-sm-6 col-md-3">
      <div className="info-box">
        <span className={`info-box-icon ${color} elevation-1`}><Icon name={icon} size={30} /></span>
        <div className="info-box-content">
          <span className="info-box-text">{text}</span>
          <span className="info-box-number">{value}</span>
          {/* Every box keeps the bar's row so the lines line up across the four. */}
          <div className="progress" style={progress == null ? { visibility: 'hidden' } : undefined}>
            <div className={`progress-bar ${color}`} style={{ width: `${Math.min(100, progress ?? 0)}%` }} />
          </div>
          <span className="progress-description small text-muted">
            {change != null ? <><Change pct={change} small /> {since}</> : sub ?? since}
          </span>
        </div>
      </div>
    </div>
  );
}
