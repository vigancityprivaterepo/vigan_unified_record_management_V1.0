import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { Card, CardFigure, Change, pctChange } from '@/components/lte/Card';
import { LteBarChart, LteLineChart } from '@/components/lte/LteCharts';
import { WidgetCard } from '@/components/WidgetCard';
import type { OfficeTab } from '@/components/shell/OfficeSidebar';
import { api, type DashboardWidget, type OfficeModule, type OfficeRecordList, type ProgramReport, type TodoItem } from '@/lib/api';
import { moduleIcon } from '@/lib/officeTheme';

// One dashboard for every office (CSWD, BPLO, Assessor, Treasurer, Civil
// Registry, Agriculture...), AdminLTE style:
//   1. a small box per program or module with its record count; the box
//      opens the program's list, where its New registration button lives;
//   2. Dashboard v3 charts: records added by month and by program, this
//      year against last year;
//   3. a Programs table and an Office overview list of rates;
//   4. Follow up: one row per issue with its count and "View list";
//   5. charts only when the office pinned some.
// Search is in the top navbar.
const BOX_COLORS = ['bg-info', 'bg-success', 'bg-warning', 'bg-danger', 'bg-primary', 'bg-secondary', 'bg-indigo', 'bg-teal'];

export function OfficeHomePage({ officeId, modules, counts, onGo }: {
  officeId: string;
  modules: OfficeModule[];
  // Records per program, the same numbers as the sidebar.
  counts: Record<string, number | undefined>;
  onGo: (tab: OfficeTab) => void;
}) {
  const [pinned, setPinned] = useState<DashboardWidget[] | null>(null);
  const [pinnedError, setPinnedError] = useState<unknown>(null);
  const [pinnedAttempt, setPinnedAttempt] = useState(0);
  const [todo, setTodo] = useState<TodoItem[] | null>(null);
  const [todoError, setTodoError] = useState<unknown>(null);
  const [todoAttempt, setTodoAttempt] = useState(0);
  // Per program: its report from 1 January last year to today, and the
  // counts of its record list (matched, waiting for review, added this month).
  const [stats, setStats] = useState<Record<string, { report: ProgramReport | null; list: OfficeRecordList | null }> | null>(null);

  const moduleKey = modules.map((m) => m.id).join(',');
  useEffect(() => {
    let live = true;
    const now = new Date();
    const from = `${now.getFullYear() - 1}-01-01`;
    const to = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    Promise.all(modules.map((m) => Promise.all([
      api.programReport(officeId, m.id, from, to).catch(() => null),
      api.myOfficeModuleRecords(officeId, m.id).catch(() => null),
    ]).then(([report, list]) => [m.id, { report, list }] as const)))
      .then((rows) => { if (live) setStats(Object.fromEntries(rows)); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch when the program list changes, not its object identity
  }, [officeId, moduleKey]);

  useEffect(() => {
    setPinnedError(null);
    api.listOfficeWidgets(officeId)
      .then((ws) => setPinned(ws.filter((w) => w.editable && w.showOnDashboard)))
      .catch((err) => { setPinned(null); setPinnedError(err); });
  }, [officeId, pinnedAttempt]);

  useEffect(() => {
    setTodoError(null);
    api.officeTodo(officeId).then(setTodo).catch((err) => { setTodo(null); setTodoError(err); });
  }, [officeId, todoAttempt]);

  return (
    <>
      {modules.length > 0 && (
        <div className="row">
          {modules.map((m, i) => {
            const n = counts[m.id];
            return (
              <div key={m.id} className="col-lg-3 col-6">
                <div className={`small-box ${BOX_COLORS[i % BOX_COLORS.length]}`}>
                  <div className="inner">
                    <h3>{n == null ? '\u2013' : n.toLocaleString()}</h3>
                    <p title={m.name}>{m.name}</p>
                  </div>
                  <div className="icon"><Icon name={moduleIcon(m)} /></div>
                  <button type="button" className="small-box-footer" onClick={() => onGo(`records:${m.id}`)} aria-label={`Open ${m.name} records`}>
                    Open records <Icon name="arrowR" size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {stats && modules.length > 0 && <OfficeCharts modules={modules} stats={stats} counts={counts} onGo={onGo} />}

      {todoError != null && <LoadError what="your office's follow-up list" error={todoError} onRetry={() => setTodoAttempt((n) => n + 1)} />}
      {todo && todo.length > 0 && (
        <div className="card">
          <div className="card-header"><h3 className="card-title">Follow up</h3></div>
          <div className="card-body p-0">
            <table className="table table-hover mb-0">
              <tbody>
                {todo.map((t) => (
                  <tr key={t.key}>
                    <td className="align-middle" style={{ width: 90 }}><span className="badge badge-warning" style={{ fontSize: '0.95rem' }}>{t.count.toLocaleString()}</span></td>
                    <td className="align-middle">
                      {sentence(t.label)}
                      {t.detail && <span className="text-muted"> {t.detail}.</span>}
                    </td>
                    <td className="align-middle text-right">
                      <button type="button" className="btn btn-sm btn-default" onClick={() => onGo(t.go as OfficeTab)}>View list</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {pinnedError != null && <LoadError what="your office's charts" error={pinnedError} onRetry={() => setPinnedAttempt((n) => n + 1)} />}
      {pinned && pinned.length > 0 && (
        <>
          <div className="d-flex align-items-center justify-content-between mb-2">
            <h5 className="m-0">Charts</h5>
            <button type="button" className="btn btn-sm btn-default" onClick={() => onGo('charts')}>All charts</button>
          </div>
          <div className="row">
            {pinned.map((w) => (
              <div key={w.id} className="col-lg-6">
                <div className="card"><div className="card-body p-2">
                  <WidgetCard widget={w} loadData={(id) => api.getOfficeWidgetData(officeId, id)} />
                </div></div>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

type Stats = Record<string, { report: ProgramReport | null; list: OfficeRecordList | null }>;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Dashboard v3 rows for an office: two chart cards, then the Programs table
// and the Office overview list.
function OfficeCharts({ modules, stats, counts, onGo }: {
  modules: OfficeModule[]; stats: Stats; counts: Record<string, number | undefined>; onGo: (tab: OfficeTab) => void;
}) {
  const now = new Date();
  const year = now.getFullYear();
  const upTo = now.getMonth(); // months of this year so far, 0-based
  // Records added per month, this year and last year, all programs together.
  const thisYear = new Array<number>(12).fill(0);
  const lastYear = new Array<number>(12).fill(0);
  const perModule = modules.map((m) => {
    let a = 0; let b = 0; let bSoFar = 0;
    for (const p of stats[m.id]?.report?.byMonth ?? []) {
      const y = Number(p.month.slice(0, 4)); const mi = Number(p.month.slice(5, 7)) - 1;
      if (y === year) { thisYear[mi]! += p.count; a += p.count; }
      if (y === year - 1) { lastYear[mi]! += p.count; b += p.count; if (mi <= upTo) bSoFar += p.count; }
    }
    return { m, thisYear: a, lastYear: b, lastYearSoFar: bSoFar };
  });
  const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
  const addedThis = sum(thisYear);
  const addedLastSoFar = sum(lastYear.slice(0, upTo + 1));

  const lists = modules.map((m) => stats[m.id]?.list).filter((l): l is OfficeRecordList => !!l);
  const all = sum(lists.map((l) => l.counts.all));
  const linked = sum(lists.map((l) => l.counts.linked));
  const review = sum(lists.map((l) => l.counts.review));
  const unlinked = sum(lists.map((l) => l.counts.unlinked));
  const thisMonth = sum(lists.map((l) => l.addedThisMonth));
  const pct = (n: number) => (all ? `${((n / all) * 100).toFixed(0)}%` : '0%');

  return (
    <>
      <div className="row">
        <div className="col-lg-6">
          <Card title="Records added" maximizable tools={<a href="#" className="lte-card-link" onClick={(e) => { e.preventDefault(); onGo('charts'); }}>View report</a>}>
            <CardFigure value={addedThis.toLocaleString()} caption={`Records added in ${year}`} change={pctChange(addedThis, addedLastSoFar)} since={`Same months of ${year - 1}`} />
            <LteLineChart label={`Records added by month, ${year} against ${year - 1}`} labels={MONTHS}
              series={[{ name: String(year), data: thisYear.map((n, i) => (i <= upTo ? n : null)) }, { name: String(year - 1), data: lastYear }]} />
          </Card>
        </div>
        <div className="col-lg-6">
          <Card title="Records by program" maximizable tools={<a href="#" className="lte-card-link" onClick={(e) => { e.preventDefault(); onGo('charts'); }}>View report</a>}>
            <CardFigure value={sum(perModule.map((p) => p.lastYear)).toLocaleString()} caption={`Records added in ${year - 1}`} />
            <LteBarChart label={`Records added per program, ${year} against ${year - 1}`} labels={perModule.map((p) => shortLabel(p.m.name))}
              series={[{ name: String(year), data: perModule.map((p) => p.thisYear) }, { name: String(year - 1), data: perModule.map((p) => p.lastYear) }]}
              onSelect={(i) => onGo(`records:${perModule[i]!.m.id}`)} selectHint="Click to open the records" />
          </Card>
        </div>
      </div>

      <div className="row">
        <div className="col-lg-6">
          <Card title="Programs" maximizable bodyClassName="table-responsive p-0">
            <table className="table table-striped table-valign-middle mb-0">
              <thead><tr><th>Program</th><th className="text-right">Records</th><th className="text-right">This year</th><th className="text-right">More</th></tr></thead>
              <tbody>
                {perModule.map((p) => {
                  const ch = pctChange(p.thisYear, p.lastYearSoFar);
                  return (
                    <tr key={p.m.id}>
                      <td><span className="lte-program"><span className="lte-avatar" aria-hidden="true"><Icon name={moduleIcon(p.m)} size={16} /></span>{p.m.name}</span></td>
                      <td className="text-right">{(counts[p.m.id] ?? stats[p.m.id]?.list?.counts.all ?? 0).toLocaleString()}</td>
                      <td className="text-right">
                        {ch != null && <span className="mr-1"><Change pct={ch} small /></span>}
                        {p.thisYear.toLocaleString()}
                      </td>
                      <td className="text-right">
                        <button type="button" className="btn btn-tool" onClick={() => onGo(`records:${p.m.id}`)} aria-label={`Open ${p.m.name} records`} title="Open records">
                          <Icon name="search" size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </div>
        <div className="col-lg-6">
          <Card title="Office overview">
            <div className="lte-overview">
              <OverviewRow icon="link" tone="text-success" value={pct(linked)} what="Matched to a resident" detail={`${linked.toLocaleString()} of ${all.toLocaleString()} records`} />
              <OverviewRow icon="plus" tone="text-warning" value={thisMonth.toLocaleString()} what="Added this month" detail={now.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })} />
              <OverviewRow icon="alert" tone="text-danger" value={review.toLocaleString()} what="Waiting for review" detail={review ? 'Possible match, a person must decide' : 'Nothing waiting'} />
              <OverviewRow icon="users" tone="text-info" value={pct(unlinked)} what="Not linked to the registry" detail={`${unlinked.toLocaleString()} records`} />
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function OverviewRow({ icon, tone, value, what, detail }: { icon: string; tone: string; value: string; what: string; detail: string }) {
  return (
    <div className="lte-overview-row">
      <span className={`lte-overview-icon ${tone}`} aria-hidden="true"><Icon name={icon} size={26} /></span>
      <span className="lte-overview-right">
        <span className="font-weight-bold">{value}</span>
        <span className="text-muted text-uppercase small">{what}</span>
        <span className="text-muted small">{detail}</span>
      </span>
    </div>
  );
}

// Bar labels: the first two words of a program name.
function shortLabel(name: string): string {
  const w = name.split(/\s+/);
  return w.length > 2 ? `${w.slice(0, 2).join(' ')}...` : name;
}

// "Seniors not on the Senior Citizen list" reads after a count as "seniors
// not on ..."; an acronym ("PWD ...") or a name keeps its capital.
function sentence(label: string): string {
  return /^[A-Z][a-z]/.test(label) ? label[0]!.toLowerCase() + label.slice(1) : label;
}
