import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { Pagination } from '@/components/Pagination';
import { Meter, PageHead, Panel, StatTile } from '@/components/overview/Panel';
import { api, ApiError, type Paginated, type RenewalBusiness, type RenewalFilters, type RenewalSummary } from '@/lib/api';
import { useAccess } from '@/lib/viewOnly';
import '@/styles/overview.css';

export function BusinessRenewalsPage({ officeId }: { officeId?: string } = {}) {
  const access = useAccess();
  const [summary, setSummary] = useState<RenewalSummary | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [filters, setFilters] = useState<RenewalFilters>({});
  const [search, setSearch] = useState('');

  useEffect(() => {
    setError(null);
    api.renewalSummary(officeId).then((s) => {
      setSummary(s);
      // Start on the main follow-up list: last permit was last year.
      setFilters((f) => (Object.keys(f).length ? f : { lastYear: s.year - 1 }));
    }).catch((err) => { setSummary(null); setError(err); });
  }, [officeId, attempt]);

  const s = summary;
  const set = (patch: RenewalFilters) => setFilters((f) => ({ ...f, ...patch }));
  const yearLabel = (y: number | 'none' | undefined) => (y === 'none' ? 'No permit year' : y === undefined ? 'Any year' : String(y));

  return (
    <div className="ov">
      <PageHead title="Business renewals" sub={s ? `Permit year ${s.year} · ${s.total.toLocaleString()} businesses on record` : undefined} />
      {error != null && <LoadError what="business renewals" error={error} onRetry={() => setAttempt((n) => n + 1)} />}
      {error == null && !s && <span className="spinner-border text-primary" />}

      {s && (
        <>
          <div className="ov-kpis">
            <StatTile label={`Renewed for ${s.year}`} value={s.renewed.toLocaleString()} viz={<Meter value={s.renewed} of={s.total} label="Share renewed" />}
              foot={`of ${s.total.toLocaleString()} on record`} />
            <StatTile label={`Not renewed for ${s.year}`} value={s.notRenewed.toLocaleString()} action={s.notRenewed > 0}
              foot={`Last permit ${s.year - 1}`} onClick={() => setFilters({ lastYear: s.year - 1 })} go="Show" />
            <StatTile label="Lapsed longer" value={s.lapsedLonger.toLocaleString()} foot={`Last permit ${s.year - 2} or earlier`} />
            <StatTile label="No permit year" value={s.noYear.toLocaleString()} action={s.noYear > 0} foot="Check these records"
              onClick={() => setFilters({ lastYear: 'none' })} go="Show" />
          </div>

          <div className="ov-grid ov-grid--two">
            <TopList id="br-brgy" title="Not renewed, by barangay" rows={s.notRenewedByBarangay} onPick={(name) => setFilters({ lastYear: s.year - 1, barangay: name })} />
            <TopList id="br-line" title="Not renewed, by line of business" rows={s.notRenewedByLine} onPick={(name) => setFilters({ lastYear: s.year - 1, line: name })} />
          </div>

          {access.names && <Panel id="br-list" title="Businesses" aside={
            <span className="text-muted">
              {[yearLabel(filters.lastYear) === 'Any year' ? null : `Last permit: ${yearLabel(filters.lastYear)}`, filters.barangay, filters.line, filters.statusCode ? `BPLS status code ${filters.statusCode}` : null, filters.q ? `"${filters.q}"` : null].filter(Boolean).join(' · ') || 'All businesses'}
            </span>
          }>
            <div className="ov-sec-head">
              <select className="form-control" style={{ width: 'auto' }} aria-label="Last permit year" value={filters.lastYear === undefined ? '' : String(filters.lastYear)}
                onChange={(e) => set({ lastYear: e.target.value === '' ? undefined : e.target.value === 'none' ? 'none' : Number(e.target.value) })}>
                <option value="">Any last permit year</option>
                {s.byYear.map((y) => (
                  <option key={y.year ?? 'none'} value={y.year ?? 'none'}>{y.year ?? 'No permit year'} ({y.count.toLocaleString()})</option>
                ))}
              </select>
              <select className="form-control" style={{ width: 'auto' }} aria-label="BPLS status code" value={filters.statusCode ?? ''} onChange={(e) => set({ statusCode: e.target.value || undefined })}>
                <option value="">Any status code</option>
                {s.byStatusCode.filter((c) => c.code).map((c) => <option key={c.code} value={c.code!}>Code {c.code} ({c.count.toLocaleString()})</option>)}
              </select>
              <form onSubmit={(e) => { e.preventDefault(); set({ q: search.trim() || undefined }); }} className="ws-list-search" style={{ height: 42, minWidth: 320 }}>
                <Icon name="search" size={16} />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Business, trade name or TAN" aria-label="Search businesses" />
              </form>
              {(filters.barangay || filters.line || filters.statusCode || filters.q) && (
                <button type="button" className="btn btn-default" onClick={() => { setSearch(''); set({ barangay: undefined, line: undefined, statusCode: undefined, q: undefined }); }}>Clear filters</button>
              )}
            </div>
            <BusinessTable officeId={officeId} filters={filters} canExport={access.exports} />
            <p className="ov-note">
              BPLS status codes are shown as recorded; their meanings have not been confirmed with BPLO yet, so no business is left out because of its code.
            </p>
          </Panel>}
        </>
      )}
    </div>
  );
}

function TopList({ id, title, rows, onPick }: { id: string; title: string; rows: Array<{ name: string | null; count: number }>; onPick: (name: string) => void }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <Panel id={id} title={title} aside={<span className="text-muted">Choose one to list them</span>}>
      {rows.length === 0 && <p className="ov-note">None.</p>}
      <ul className="ov-picks">
        {rows.map((r) => (
          <li key={r.name ?? 'none'}>
            <button type="button" className="ov-pick" disabled={!r.name} onClick={() => r.name && onPick(r.name)}>
              <span title={r.name ?? undefined}>{r.name ?? 'Not recorded'}</span>
              <span className="ov-track" aria-hidden="true"><span style={{ width: `${(r.count / max) * 100}%` }} /></span>
              <strong>{r.count.toLocaleString()}</strong>
              {r.name ? <Icon name="chevR" size={16} /> : <span />}
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function BusinessTable({ officeId, filters, canExport }: { officeId?: string; filters: RenewalFilters; canExport: boolean }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Paginated<RenewalBusiness> | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const key = JSON.stringify(filters);

  useEffect(() => { setPage(1); }, [key]);
  useEffect(() => {
    setError(null);
    setResult(null);
    api.renewalList(officeId, page, filters).then(setResult).catch((err) => setError(err));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `filters`
  }, [officeId, page, key, attempt]);

  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    try {
      await api.exportRenewals(officeId, filters);
    } catch (err) {
      setExportError(err instanceof ApiError ? err.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <strong>{result ? `${result.total.toLocaleString()} ${result.total === 1 ? 'business' : 'businesses'}` : ''}</strong>
        <span style={{ flex: 1 }} />
        {canExport && (
          <button type="button" className="btn btn-default" onClick={exportCsv} disabled={exporting || !result?.total}>
            <Icon name="download" size={16} /> {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
        )}
      </div>
      {exportError && <div className="alert alert-danger"><div className="body">{exportError}</div></div>}
      {error != null && <LoadError what="the business list" error={error} onRetry={() => setAttempt((n) => n + 1)} />}
      {error == null && !result && <span className="spinner-border text-primary" />}
      {result && result.total === 0 && <p className="ov-note">No businesses match these filters.</p>}
      {result && result.total > 0 && (
        <div className="table-responsive">
          <table className="table table-hover">
            <thead>
              <tr><th>Business</th><th>Line of business</th><th>Barangay</th><th>Last permit</th><th>Valid until</th><th>TAN</th><th>Code</th></tr>
            </thead>
            <tbody>
              {result.items.map((b) => (
                <tr key={b.recordId}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{b.businessName ?? 'No name on record'}</div>
                    {b.tradeName && b.tradeName !== b.businessName && <div className="text-muted">{b.tradeName}</div>}
                  </td>
                  <td>{b.line ?? ''}</td>
                  <td>{b.barangay ?? 'Not recorded'}</td>
                  <td>{b.lastYear ?? 'None'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{b.validUntil ?? ''}</td>
                  <td className="mono">{b.tan ?? ''}</td>
                  <td>{b.statusCode ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {result && <Pagination page={result.page} pageSize={result.pageSize} total={result.total} onPageChange={setPage} />}
    </>
  );
}
