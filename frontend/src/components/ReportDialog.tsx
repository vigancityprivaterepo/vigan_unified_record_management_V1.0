import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Checkbox } from '@/components/Checkbox';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { Modal } from '@/components/Modal';
import { api, ApiError, type OfficeModule, type ProgramReport, type ReportCount } from '@/lib/api';

// Summary report for one program and date range (backend
// services/programReport.ts). A program about people counts by sex, age
// group, registry barangay and month; every program also counts its own
// choice and yes/no fields (Category, Type, Barangay...) and totals its
// number fields, and that is all a list of businesses or lots shows. The
// office ticks which counts go in, and may add one two-way table (Category
// by Barangay). Counts only. Printable, and downloadable as CSV with the
// same choices.
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const nice = (day: string) => new Date(`${day}T00:00`).toLocaleDateString('en-PH', { day: 'numeric', month: 'long', year: 'numeric' });
const monthName = (ym: string) => new Date(`${ym}-01T00:00`).toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });
const ALL_TIME_FROM = '1900-01-01';

type Section = { id: string; title: string; rows: ReportCount[] };

// The count tables this report can show, in order.
function sectionsOf(r: ProgramReport): Section[] {
  return [
    ...(r.aboutPeople ? [
      { id: 'sex', title: 'By sex', rows: r.bySex },
      { id: 'age', title: 'By age group', rows: r.byAge },
      { id: 'barangay', title: 'By barangay (registry)', rows: r.byBarangay },
    ] : []),
    ...r.byField.map((f) => ({ id: `field:${f.key}`, title: `By ${f.label.charAt(0).toLowerCase()}${f.label.slice(1)}`, rows: f.rows })),
    { id: 'month', title: 'By month registered', rows: r.byMonth.map((m) => ({ name: monthName(m.month), count: m.count })) },
  ];
}

// What the office last chose for this program, kept in this browser only.
function remembered(moduleId: string): { hidden: string[]; cross: string } {
  try {
    const v = JSON.parse(localStorage.getItem(`report-choice:${moduleId}`) ?? '{}') as { hidden?: unknown; cross?: unknown };
    return {
      hidden: Array.isArray(v.hidden) ? v.hidden.filter((x): x is string => typeof x === 'string') : [],
      cross: typeof v.cross === 'string' ? v.cross : '',
    };
  } catch {
    return { hidden: [], cross: '' };
  }
}

export function ReportDialog({ officeId, officeName, module, onClose }: {
  officeId: string; officeName: string; module: OfficeModule; onClose: () => void;
}) {
  const today = new Date();
  // A list loaded in one go (businesses, lots) is read as a whole; a program
  // registering people month by month starts at this month.
  const [from, setFrom] = useState(module.collectPersonInfo ? iso(new Date(today.getFullYear(), today.getMonth(), 1)) : ALL_TIME_FROM);
  const [to, setTo] = useState(iso(today));
  const [report, setReport] = useState<ProgramReport | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [printing, setPrinting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>(() => remembered(module.id).hidden);
  // "rowKey,colKey" of the two-way table; either part may be empty while choosing.
  const [cross, setCross] = useState(() => remembered(module.id).cross);

  useEffect(() => {
    try { localStorage.setItem(`report-choice:${module.id}`, JSON.stringify({ hidden, cross })); } catch { /* storage disabled */ }
  }, [module.id, hidden, cross]);

  const [rowKey = '', colKey = ''] = cross.split(',');
  const crossParam = rowKey && colKey && rowKey !== colKey ? `${rowKey},${colKey}` : undefined;

  useEffect(() => {
    if (!from || !to || from > to) return;
    setError(null);
    setReport(null);
    api.programReport(officeId, module.id, from, to, crossParam).then(setReport).catch(setError);
  }, [officeId, module.id, from, to, crossParam, attempt]);

  function preset(kind: 'month' | 'last' | 'quarter' | 'year' | 'all') {
    const y = today.getFullYear(), m = today.getMonth();
    if (kind === 'month') { setFrom(iso(new Date(y, m, 1))); setTo(iso(today)); }
    if (kind === 'last') { setFrom(iso(new Date(y, m - 1, 1))); setTo(iso(new Date(y, m, 0))); }
    if (kind === 'quarter') { const q = Math.floor(m / 3) * 3; setFrom(iso(new Date(y, q, 1))); setTo(iso(today)); }
    if (kind === 'year') { setFrom(iso(new Date(y, 0, 1))); setTo(iso(today)); }
    if (kind === 'all') { setFrom(ALL_TIME_FROM); setTo(iso(today)); }
  }

  const sections = report ? sectionsOf(report) : [];
  const shown = sections.filter((x) => !hidden.includes(x.id));
  const showNumbers = !!report?.numbers.length && !hidden.includes('numbers');
  const toggle = (id: string, on: boolean) => setHidden((h) => (on ? h.filter((x) => x !== id) : [...h, id]));

  async function exportCsv() {
    setExportError(null);
    try {
      const ids = [...shown.map((x) => x.id), ...(showNumbers ? ['numbers'] : []), ...(report?.cross ? ['cross'] : [])];
      await api.exportProgramReport(officeId, module.id, from, to, { cross: report?.cross ? crossParam : undefined, sections: ids.join(',') });
    } catch (err) {
      setExportError(err instanceof ApiError ? err.message : 'Export failed');
    }
  }

  return (
    <Modal title={`${module.name} report`} eyebrow={officeName} wide onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="rp-range">
          <label className="field-label" htmlFor="rp-from" style={{ margin: 0 }}>From</label>
          <input id="rp-from" className="form-control" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          <label className="field-label" htmlFor="rp-to" style={{ margin: 0 }}>To</label>
          <input id="rp-to" className="form-control" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          <span className="rp-presets">
            <button type="button" className="ws-chip" onClick={() => preset('month')}>This month</button>
            <button type="button" className="ws-chip" onClick={() => preset('last')}>Last month</button>
            <button type="button" className="ws-chip" onClick={() => preset('quarter')}>This quarter</button>
            <button type="button" className="ws-chip" onClick={() => preset('year')}>This year</button>
            <button type="button" className="ws-chip" onClick={() => preset('all')}>All time</button>
          </span>
        </div>
        {from > to && <p className="invalid-feedback d-block" style={{ margin: 0 }}>The start date must come before the end date.</p>}
        {error != null && <LoadError what="the report" error={error} onRetry={() => setAttempt((n) => n + 1)} />}
        {error == null && !report && from <= to && <span className="spinner-border text-primary" />}
        {report && (
          <>
            {report.sample > 0 && <p className="ws-note">{report.sample} of these records are sample data, so this report is not real yet.</p>}
            <fieldset className="rp-pick">
              <legend className="field-label">Include</legend>
              {sections.map((x) => (
                <Checkbox key={x.id} label={x.title.replace(/^By /, '')} checked={!hidden.includes(x.id)} onChange={(on) => toggle(x.id, on)} />
              ))}
              {report.numbers.length > 0 && <Checkbox label="totals of number fields" checked={!hidden.includes('numbers')} onChange={(on) => toggle('numbers', on)} />}
            </fieldset>
            {report.byField.length >= 2 && (
              <div className="rp-cross-pick">
                <span className="field-label" style={{ margin: 0 }}>Two-way table</span>
                <select className="form-control" aria-label="Rows" value={rowKey} onChange={(e) => setCross(`${e.target.value},${colKey === e.target.value ? '' : colKey}`)}>
                  <option value="">Rows: none</option>
                  {report.byField.map((f) => <option key={f.key} value={f.key}>Rows: {f.label}</option>)}
                </select>
                <span aria-hidden="true">by</span>
                <select className="form-control" aria-label="Columns" value={colKey} onChange={(e) => setCross(`${rowKey},${e.target.value}`)}>
                  <option value="">Columns: none</option>
                  {report.byField.filter((f) => f.key !== rowKey).map((f) => <option key={f.key} value={f.key}>Columns: {f.label}</option>)}
                </select>
                {cross.replace(',', '') && <button type="button" className="btn btn-default btn-sm" onClick={() => setCross('')}>Clear</button>}
              </div>
            )}
            <ReportBody report={report} sections={shown} showNumbers={showNumbers} />
            {exportError && <div className="alert alert-danger"><div className="body">{exportError}</div></div>}
            <div className="form-actions">
              <button type="button" className="btn btn-primary" disabled={!report.total} onClick={() => setPrinting(true)}>Print report</button>
              <button type="button" className="btn btn-default" disabled={!report.total} onClick={exportCsv}><Icon name="download" size={16} /> Export CSV</button>
            </div>
            <p className="ws-kpi-sub" style={{ margin: 0 }}>
              Counts records registered in this program between the two dates{report.aboutPeople ? '. Age group is the age at the end of the period' : ''}.
              Print and CSV include what is ticked above. A summary, not an official agency form.
            </p>
          </>
        )}
      </div>
      {printing && report && (
        <PrintReport officeName={officeName} module={module} report={report} sections={shown} showNumbers={showNumbers} onDone={() => setPrinting(false)} />
      )}
    </Modal>
  );
}

function Table({ title, rows, total }: { title: string; rows: ReportCount[]; total: number }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div>
      <h3 className="in-sub" style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 600 }}>{title}</h3>
      {rows.length === 0 && <p style={{ margin: 0, color: 'var(--t-muted)' }}>None.</p>}
      {rows.map((r) => (
        <div key={r.name} className="rp-row">
          <span title={r.name}>{r.name}</span>
          <span className="ws-cov-bar" aria-hidden="true"><span style={{ width: `${(r.count / max) * 100}%` }} /></span>
          <strong>{r.count.toLocaleString()}</strong>
          <span className="rp-pct">{total ? Math.round((r.count / total) * 100) : 0}%</span>
        </div>
      ))}
    </div>
  );
}

function CrossTable({ cross }: { cross: NonNullable<ProgramReport['cross']> }) {
  return (
    <div>
      <h3 className="in-sub" style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 600 }}>{cross.rowLabel} by {cross.colLabel}</h3>
      <div className="table-responsive">
        <table className="table table-hover rp-cross">
          <thead><tr><th>{cross.rowLabel}</th>{cross.cols.map((c) => <th key={c}>{c}</th>)}<th>Total</th></tr></thead>
          <tbody>
            {cross.rows.map((r) => (
              <tr key={r.name}>
                <td>{r.name}</td>
                {r.counts.map((n, i) => <td key={cross.cols[i]}>{n ? n.toLocaleString() : ''}</td>)}
                <td><strong>{r.total.toLocaleString()}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ReportBody({ report: r, sections, showNumbers }: { report: ProgramReport; sections: Section[]; showNumbers: boolean }) {
  return (
    <>
      <div className="rp-totals">
        <div><strong>{r.total.toLocaleString()}</strong><span>records</span></div>
        {r.aboutPeople && <div><strong>{r.people.toLocaleString()}</strong><span>registry citizens</span></div>}
        {r.aboutPeople && <div><strong>{r.notLinked.toLocaleString()}</strong><span>not linked to the registry</span></div>}
        {showNumbers && r.numbers.map((n) => <div key={n.key}><strong>{n.total.toLocaleString()}</strong><span>total {n.label.toLowerCase()}</span></div>)}
      </div>
      {r.total === 0 ? (
        <p style={{ margin: 0, color: 'var(--t-muted)' }}>No records were registered in this period.</p>
      ) : (
        <>
          {sections.length > 0 && <div className="rp-grid">{sections.map((x) => <Table key={x.id} title={x.title} rows={x.rows} total={r.total} />)}</div>}
          {r.cross && <CrossTable cross={r.cross} />}
        </>
      )}
    </>
  );
}

// Printed report: the same numbers as plain tables, with the office,
// program and period. Shown only by @media print (see .dl-print).
function PrintReport({ officeName, module, report: r, sections, showNumbers, onDone }: {
  officeName: string; module: OfficeModule; report: ProgramReport; sections: Section[]; showNumbers: boolean; onDone: () => void;
}) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const after = () => done.current();
    window.addEventListener('afterprint', after);
    const t = window.setTimeout(() => window.print(), 50);
    return () => { window.clearTimeout(t); window.removeEventListener('afterprint', after); };
  }, []);
  const section = (title: string, rows: ReportCount[]) => (
    <tbody key={title}>
      <tr className="dl-print-hh"><td colSpan={3}>{title}</td></tr>
      {rows.map((x) => <tr key={x.name}><td>{x.name}</td><td>{x.count}</td><td>{r.total ? Math.round((x.count / r.total) * 100) : 0}%</td></tr>)}
    </tbody>
  );
  const cross = r.cross;
  return createPortal(
    <div className="dl-print">
      <div className="dl-print-head">
        <div>City Government of Vigan · {officeName}</div>
        <h1>{module.name}: summary report</h1>
        <div>
          {r.from === ALL_TIME_FROM ? `All records to ${nice(r.to)}` : `${nice(r.from)} to ${nice(r.to)}`}
          {' '}· printed {new Date().toLocaleString('en-PH', { dateStyle: 'long', timeStyle: 'short' })}
        </div>
        <div>
          {r.total} records{r.aboutPeople ? ` · ${r.people} registry citizens · ${r.notLinked} not linked to the registry` : ''}
          {showNumbers ? r.numbers.map((n) => ` · total ${n.label.toLowerCase()}: ${n.total.toLocaleString()}`).join('') : ''}
        </div>
        {r.sample > 0 && <div className="dl-print-warn">{r.sample} of these records are sample data.</div>}
      </div>
      {sections.length > 0 && (
        <table>
          <thead><tr><th>Item</th><th>Count</th><th>Share</th></tr></thead>
          {sections.map((x) => section(x.id === 'age' ? 'By age group (age at the end of the period)' : x.title, x.rows))}
        </table>
      )}
      {cross && (
        <table>
          <thead>
            <tr className="dl-print-hh"><td colSpan={cross.cols.length + 2}>{cross.rowLabel} by {cross.colLabel}</td></tr>
            <tr><th>{cross.rowLabel}</th>{cross.cols.map((c) => <th key={c}>{c}</th>)}<th>Total</th></tr>
          </thead>
          <tbody>
            {cross.rows.map((x) => <tr key={x.name}><td>{x.name}</td>{x.counts.map((n, i) => <td key={cross.cols[i]}>{n}</td>)}<td>{x.total}</td></tr>)}
          </tbody>
        </table>
      )}
    </div>,
    document.body,
  );
}
