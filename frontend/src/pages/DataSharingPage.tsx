import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { Modal } from '@/components/Modal';
import { PageHead, Panel, StatTile } from '@/components/overview/Panel';
import { longDate, SharePill, shareScope, shareTerms } from '@/components/overview/ShareParts';
import { api, ApiError, type DataShare } from '@/lib/api';
import { useAccess } from '@/lib/viewOnly';
import '@/styles/overview.css';

// The DPO decides what one office may see of another office's records
// (RA 10173): approve (possibly narrower), refuse with a reason, end access
// early, and download the file for an approved export. The mayor reads the
// same page without the buttons.
export function DataSharingPage() {
  const { privacy: decides } = useAccess();
  const [shares, setShares] = useState<DataShare[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [barangays, setBarangays] = useState<Array<{ code: string; name: string }>>([]);
  const [approving, setApproving] = useState<DataShare | null>(null);
  const [noting, setNoting] = useState<{ share: DataShare; action: 'refuse' | 'revoke' } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => { api.barangays().then(setBarangays).catch(() => setBarangays([])); }, []);
  useEffect(() => {
    setError(null);
    api.dataShares().then(setShares).catch((err) => { setShares(null); setError(err); });
  }, [attempt]);

  const replace = (s: DataShare) => setShares((all) => all?.map((x) => (x.id === s.id ? s : x)) ?? null);
  async function download(s: DataShare) {
    setActionError(null);
    try { await api.exportDataShare(s.id); } catch (err) { setActionError(err instanceof ApiError ? err.message : 'Download failed'); }
  }

  const pending = shares?.filter((s) => s.state === 'pending') ?? [];
  const decided = shares?.filter((s) => s.state !== 'pending') ?? [];
  const openAccess = decided.filter((s) => s.state === 'approved' && s.mode === 'access').length;
  const exports = decided.filter((s) => s.state === 'approved' && s.mode === 'export').length;

  return (
    <div className="ov">
      <PageHead title="Data sharing" sub="Offices asking for another office's records. Every request, decision, download and view is logged." />
      {error != null && <LoadError what="the data sharing requests" error={error} onRetry={() => setAttempt((n) => n + 1)} />}
      {error == null && !shares && <span className="spinner-border text-primary" />}
      {actionError && <div className="alert alert-danger"><div className="body">{actionError}</div></div>}

      {shares && (
        <>
          <div className="ov-kpis">
            <StatTile label="Waiting for a decision" value={pending.length.toLocaleString()} action={pending.length > 0} foot={pending.length ? 'Oldest first below' : 'Nothing waiting'} />
            <StatTile label="Access open now" value={openAccess.toLocaleString()} foot="Offices reading shared records" />
            <StatTile label="Approved files" value={exports.toLocaleString()} foot="Exports handed over by the DPO" />
            <StatTile label="Refused or ended" value={decided.filter((s) => s.state !== 'approved').length.toLocaleString()} foot="Kept as the record" />
          </div>

          <Panel id="ds-pending" title="Waiting for a decision">
            {pending.length === 0 && <p className="ov-note">No requests are waiting.</p>}
            <ul className="ov-picks">
              {[...pending].reverse().map((s) => (
                <li key={s.id} className="ds-row">
                  <div className="ds-main">
                    <strong>{s.requestingOffice.name}</strong> asks for {shareScope(s)}
                    <span className="text-muted">{shareTerms(s)} · asked {longDate(s.requestedAt)}{s.requestedBy ? ` by ${s.requestedBy}` : ''}</span>
                    <q className="ds-purpose">{s.purpose}</q>
                  </div>
                  {decides && (
                    <div className="ds-actions">
                      <button type="button" className="btn btn-primary" onClick={() => setApproving(s)}>Approve</button>
                      <button type="button" className="btn btn-default" onClick={() => setNoting({ share: s, action: 'refuse' })}>Refuse</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Panel>

          <Panel id="ds-decided" title="Decided">
            {decided.length === 0 && <p className="ov-note">No decisions yet.</p>}
            {decided.length > 0 && (
              <div className="table-responsive">
                <table className="table table-hover">
                  <thead><tr><th>Office</th><th>Data</th><th>Terms</th><th>Status</th><th>Decision</th><th /></tr></thead>
                  <tbody>
                    {decided.map((s) => (
                      <tr key={s.id}>
                        <td style={{ fontWeight: 500 }}>{s.requestingOffice.name}</td>
                        <td>{shareScope(s)}</td>
                        <td>{shareTerms(s)}</td>
                        <td><SharePill share={s} /></td>
                        <td>
                          {s.decidedAt ? longDate(s.decidedAt) : ''}{s.decidedBy ? `, ${s.decidedBy}` : ''}
                          {s.decisionNote && <div className="text-muted">{s.decisionNote}</div>}
                        </td>
                        <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                          {decides && s.state === 'approved' && s.mode === 'export' && (
                            <button type="button" className="btn btn-default" onClick={() => download(s)}><Icon name="download" size={16} /> File</button>
                          )}
                          {decides && s.state === 'approved' && s.mode === 'access' && (
                            <button type="button" className="btn btn-default" onClick={() => setNoting({ share: s, action: 'revoke' })}>End access</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      )}

      {approving && (
        <Modal title="Approve request" eyebrow={approving.requestingOffice.name} onClose={() => setApproving(null)}>
          <ApproveForm share={approving} barangays={barangays} onDone={(s) => { replace(s); setApproving(null); }} onCancel={() => setApproving(null)} />
        </Modal>
      )}
      {noting && (
        <Modal title={noting.action === 'refuse' ? 'Refuse request' : 'End access now'} eyebrow={noting.share.requestingOffice.name} onClose={() => setNoting(null)}>
          <NoteForm share={noting.share} action={noting.action} onDone={(s) => { replace(s); setNoting(null); }} onCancel={() => setNoting(null)} />
        </Modal>
      )}
    </div>
  );
}

function ApproveForm({ share, barangays, onDone, onCancel }: {
  share: DataShare; barangays: Array<{ code: string; name: string }>; onDone: (s: DataShare) => void; onCancel: () => void;
}) {
  const [mode, setMode] = useState(share.mode);
  const [barangayCode, setBarangayCode] = useState(share.barangay?.code ?? '');
  const [days, setDays] = useState(share.days);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      onDone(await api.approveDataShare(share.id, { mode, barangayCode: barangayCode || null, days, note: note.trim() || undefined }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not approve');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <p className="ws-note">{share.purpose}</p>
      <p style={{ margin: 0, color: 'var(--t-muted)' }}>You can give less than was asked: one barangay instead of the whole city, or fewer days.</p>
      <div className="form-group">
        <label className="field-label" htmlFor="ds-mode">How</label>
        <select id="ds-mode" className="form-control" value={mode} onChange={(e) => setMode(e.target.value as DataShare['mode'])}>
          <option value="access">Access in the system, read only, for a set number of days</option>
          <option value="export">A file that you download and hand over</option>
        </select>
      </div>
      <div className="form-group">
        <label className="field-label" htmlFor="ds-brgy">Barangay</label>
        <select id="ds-brgy" className="form-control" value={barangayCode} onChange={(e) => setBarangayCode(e.target.value)}>
          <option value="">All barangays</option>
          {barangays.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
        </select>
      </div>
      {mode === 'access' && (
        <div className="form-group">
          <label className="field-label" htmlFor="ds-days">Days of access (asked: {share.days})</label>
          <input id="ds-days" className="form-control" type="number" min={1} max={365} value={days} onChange={(e) => setDays(Math.max(1, Math.min(365, parseInt(e.target.value, 10) || 1)))} />
        </div>
      )}
      <div className="form-group">
        <label className="field-label" htmlFor="ds-note">Note to the office (optional)</label>
        <textarea id="ds-note" className="form-control" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {error && <div className="invalid-feedback d-block">{error}</div>}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Approve'}</button>
        <button type="button" className="btn btn-default" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function NoteForm({ share, action, onDone, onCancel }: { share: DataShare; action: 'refuse' | 'revoke'; onDone: (s: DataShare) => void; onCancel: () => void }) {
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      onDone(await (action === 'refuse' ? api.refuseDataShare(share.id, note) : api.revokeDataShare(share.id, note)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <p style={{ margin: 0 }}>{shareScope(share)}</p>
      <div className="form-group">
        <label className="field-label" htmlFor="ds-reason">Reason, shown to {share.requestingOffice.name}</label>
        <textarea id="ds-reason" className="form-control" rows={3} minLength={3} maxLength={1000} required value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
      </div>
      {error && <div className="invalid-feedback d-block">{error}</div>}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={saving || note.trim().length < 3}>{saving ? 'Saving...' : action === 'refuse' ? 'Refuse' : 'End access'}</button>
        <button type="button" className="btn btn-default" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
