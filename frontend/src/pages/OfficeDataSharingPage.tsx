import { useEffect, useState } from 'react';
import { LoadError } from '@/components/LoadError';
import { Modal } from '@/components/Modal';
import { Pagination } from '@/components/Pagination';
import { PageHead, Panel } from '@/components/overview/Panel';
import { longDate, SharePill, shareScope, shareTerms } from '@/components/overview/ShareParts';
import { api, ApiError, type DataShare, type SharedRecords } from '@/lib/api';
import '@/styles/overview.css';

type Program = { id: string; name: string; office: { id: string; name: string } };

// An office asks the DPO for another office's records, follows its
// requests, and reads what was shared while the access lasts (read only).
export function OfficeDataSharingPage({ officeId }: { officeId: string }) {
  const [data, setData] = useState<{ shares: DataShare[]; programs: Program[] } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [barangays, setBarangays] = useState<Array<{ code: string; name: string }>>([]);
  const [asking, setAsking] = useState(false);
  const [opened, setOpened] = useState<DataShare | null>(null);

  useEffect(() => { api.barangays().then(setBarangays).catch(() => setBarangays([])); }, []);
  useEffect(() => {
    setError(null);
    api.officeDataShares(officeId).then(setData).catch((err) => { setData(null); setError(err); });
  }, [officeId, attempt]);

  return (
    <div className="ov">
      <PageHead title="Data sharing" sub="Ask the Data Protection Officer for another office's records. Each request needs a purpose.">
        <button type="button" className="ov-btn" onClick={() => setAsking(true)} disabled={!data?.programs.length}>Ask for data</button>
      </PageHead>
      {error != null && <LoadError what="your data sharing requests" error={error} onRetry={() => setAttempt((n) => n + 1)} />}
      {error == null && !data && <span className="spinner-border text-primary" />}

      {data && (
        <Panel id="ods-mine" title="Our requests">
          {data.shares.length === 0 && <p className="ov-note">No requests yet.</p>}
          <ul className="ov-picks">
            {data.shares.map((s) => {
              const open = s.mode === 'access' && s.state === 'approved';
              return (
                <li key={s.id} className="ds-row">
                  <div className="ds-main">
                    <strong>{shareScope(s)}</strong>
                    <span className="text-muted">{shareTerms(s)} · asked {longDate(s.requestedAt)}</span>
                    <q className="ds-purpose">{s.purpose}</q>
                    {s.decisionNote && <span>DPO: {s.decisionNote}</span>}
                    {s.mode === 'export' && s.state === 'approved' && <span>The DPO hands over the file.</span>}
                  </div>
                  <div className="ds-actions">
                    <SharePill share={s} />
                    {open && <button type="button" className="btn btn-primary" onClick={() => setOpened(s)}>Open</button>}
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      {asking && data && (
        <Modal title="Ask for data" eyebrow="Data sharing" onClose={() => setAsking(false)}>
          <AskForm officeId={officeId} programs={data.programs} barangays={barangays} onDone={() => { setAsking(false); setAttempt((n) => n + 1); }} onCancel={() => setAsking(false)} />
        </Modal>
      )}
      {opened && (
        <Modal title={opened.program.name} eyebrow={`Shared by the DPO · ${opened.program.office.name}`} onClose={() => setOpened(null)} wide>
          <SharedTable officeId={officeId} share={opened} />
        </Modal>
      )}
    </div>
  );
}

function AskForm({ officeId, programs, barangays, onDone, onCancel }: {
  officeId: string; programs: Program[]; barangays: Array<{ code: string; name: string }>; onDone: () => void; onCancel: () => void;
}) {
  const [moduleId, setModuleId] = useState('');
  const [barangayCode, setBarangayCode] = useState('');
  const [mode, setMode] = useState<'access' | 'export'>('access');
  const [days, setDays] = useState(30);
  const [purpose, setPurpose] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const byOffice = programs.reduce<Record<string, Program[]>>((acc, p) => ({ ...acc, [p.office.name]: [...(acc[p.office.name] ?? []), p] }), {});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.requestDataShare(officeId, { moduleId, barangayCode: barangayCode || null, purpose: purpose.trim(), mode, days });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the request');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="form-group">
        <label className="field-label" htmlFor="ask-program">Records of</label>
        <select id="ask-program" className="form-control" value={moduleId} onChange={(e) => setModuleId(e.target.value)} required>
          <option value="" disabled>Choose a program</option>
          {Object.entries(byOffice).map(([office, list]) => (
            <optgroup key={office} label={office}>
              {list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </optgroup>
          ))}
        </select>
      </div>
      <div className="form-group">
        <label className="field-label" htmlFor="ask-brgy">Barangay</label>
        <select id="ask-brgy" className="form-control" value={barangayCode} onChange={(e) => setBarangayCode(e.target.value)}>
          <option value="">All barangays</option>
          {barangays.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
        </select>
      </div>
      <div className="form-group">
        <label className="field-label" htmlFor="ask-mode">How</label>
        <select id="ask-mode" className="form-control" value={mode} onChange={(e) => setMode(e.target.value as 'access' | 'export')}>
          <option value="access">Read the records here, for a set number of days</option>
          <option value="export">A file from the DPO</option>
        </select>
      </div>
      {mode === 'access' && (
        <div className="form-group">
          <label className="field-label" htmlFor="ask-days">For how many days</label>
          <input id="ask-days" className="form-control" type="number" min={1} max={365} value={days} onChange={(e) => setDays(Math.max(1, Math.min(365, parseInt(e.target.value, 10) || 1)))} />
        </div>
      )}
      <div className="form-group">
        <label className="field-label" htmlFor="ask-purpose">What it is for</label>
        <textarea id="ask-purpose" className="form-control" rows={3} minLength={10} maxLength={1000} required value={purpose} onChange={(e) => setPurpose(e.target.value)}
          placeholder="For example: check which seniors are also farmers for the seed distribution" />
      </div>
      {error && <div className="invalid-feedback d-block">{error}</div>}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={saving || !moduleId || purpose.trim().length < 10}>{saving ? 'Sending...' : 'Send to the DPO'}</button>
        <button type="button" className="btn btn-default" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function SharedTable({ officeId, share }: { officeId: string; share: DataShare }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<SharedRecords | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setError(null);
    api.sharedRecords(officeId, share.id, page).then(setResult).catch((err) => { setResult(null); setError(err); });
  }, [officeId, share.id, page, attempt]);

  return (
    <div className="ov" style={{ gap: 14 }}>
      <p className="ov-note">{shareScope(share)}. {share.expiresAt ? `Open until ${longDate(share.expiresAt)}.` : ''} Read only; every page you open is logged.</p>
      {error != null && <LoadError what="the shared records" error={error} onRetry={() => setAttempt((n) => n + 1)} />}
      {error == null && !result && <span className="spinner-border text-primary" />}
      {result && result.total === 0 && <p className="ov-note">No records match.</p>}
      {result && result.total > 0 && (
        <div className="table-responsive">
          <table className="table table-hover">
            <thead><tr><th>Name</th><th>Birthdate</th><th>Barangay</th><th>Added</th>{result.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>
              {result.items.map((r) => (
                <tr key={r.id}>
                  <td style={{ fontWeight: 500 }}>{r.name}</td><td>{r.birthdate ?? ''}</td><td>{r.barangay ?? ''}</td><td>{r.added}</td>
                  {r.values.map((v, i) => <td key={i}>{v ?? ''}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {result && <Pagination page={result.page} pageSize={result.pageSize} total={result.total} onPageChange={setPage} />}
    </div>
  );
}
