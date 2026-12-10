import { useEffect, useState } from 'react';
import { LoadError } from '@/components/LoadError';
import { Modal } from '@/components/Modal';
import { RecordStatusPill, recordPersonName } from '@/components/RecordStatusPill';
import { useAccess } from '@/lib/viewOnly';
import { api, ApiError, type OfficeFormField, type OfficeModule, type OfficeRecordListItem, type RecordDetails } from '@/lib/api';

const longDate = (iso: string) => new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
const show = (v: unknown) => (v === null || v === undefined || v === '' ? 'Not filled in' : Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v));
const WHAT: Record<RecordDetails['history'][number]['what'], string> = {
  added: 'Added', corrected: 'Corrected', matched: 'Matched to a resident', archived: 'Archived', restored: 'Restored',
};

// One record on its own: who it is about, this record's answers, the
// person's other records in this office, what happened to it, and for a
// record not yet matched, the residents it may be. The record's actions
// live here too, so the list rows can stay short. readOnly: the DPO or the
// mayor looking at an office's records.
export function RecordDetailsDialog({ officeId, officeModule, fields, recordId, readOnly, onClose, onEdit, onPrint, onArchive, onChanged }: {
  officeId: string;
  officeModule: OfficeModule;
  fields: OfficeFormField[];
  recordId: string;
  readOnly?: boolean;
  onClose: () => void;
  onEdit: (r: OfficeRecordListItem) => void;
  onPrint: (r: OfficeRecordListItem) => void;
  onArchive: (r: OfficeRecordListItem) => void;
  // A match was saved: the list behind should reload.
  onChanged: () => void;
}) {
  const { prints: canPrint } = useAccess();
  const [d, setD] = useState<RecordDetails | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [matching, setMatching] = useState<string | null>(null);
  const [matchError, setMatchError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    api.recordDetails(officeId, officeModule.id, recordId).then(setD).catch((err) => { setD(null); setError(err); });
  }, [officeId, officeModule.id, recordId, attempt]);

  async function match(personKey: string) {
    setMatching(personKey);
    setMatchError(null);
    try {
      await api.linkRegistryRecord(officeId, officeModule.id, recordId, personKey);
      onChanged();
      setAttempt((n) => n + 1);
    } catch (err) {
      setMatchError(err instanceof ApiError ? err.message : 'Could not save the match');
    } finally {
      setMatching(null);
    }
  }

  const r = d?.record;
  const name = r ? recordPersonName(r) : '';
  const bdate = (r?.citizen?.personBdate ?? r?.unresolvedPerson?.bdate)?.slice(0, 10);
  const shownFields = fields.filter((f) => f.fieldType !== 'FILE');

  return (
    <Modal title={name || 'Record'} eyebrow={officeModule.name} onClose={onClose} wide>
      {error != null && <LoadError what="this record" error={error} onRetry={() => setAttempt((n) => n + 1)} />}
      {error == null && !d && <span className="spinner-border text-primary" />}
      {d && r && (
        <div className="rd">
          <div className="rd-head">
            <RecordStatusPill record={r} />
            <span>{bdate ? `Born ${bdate}` : 'No birthdate'}</span>
            {r.citizen?.barangay?.name && <span>{r.citizen.barangay.name}</span>}
            {d.person?.sex && <span>{d.person.sex === 'F' ? 'Female' : d.person.sex === 'M' ? 'Male' : d.person.sex}</span>}
            {r.isArchived && <span className="ws-pill ws-pill--muted">Archived</span>}
          </div>

          {!readOnly && !r.isArchived && (
            <div className="rd-actions">
              <button type="button" className="btn btn-primary" onClick={() => onEdit(r)}>Edit</button>
              {r.citizen && canPrint && <button type="button" className="btn btn-default" onClick={() => onPrint(r)}>Print certificate or ID</button>}
              <button type="button" className="btn btn-default rd-danger" onClick={() => onArchive(r)}>Archive</button>
            </div>
          )}

          {d.candidates && (
            <section className="rd-sec">
              <h3>Match to a resident</h3>
              <p className="rd-muted">This record is not tied to anyone in the city registry yet. If one of these is the same person, choose them.</p>
              {d.candidates.length === 0 && <p className="rd-muted">No resident with a similar name. Leave it for now, or register the person first.</p>}
              {matchError && <div className="alert alert-danger"><div className="body">{matchError}</div></div>}
              <ul className="rd-list">
                {d.candidates.map((c) => (
                  <li key={c.personKey}>
                    <span>
                      <strong>{c.name}</strong>
                      <span className="rd-muted">
                        {[c.bdate ? `Born ${c.bdate}` : 'No birthdate', c.barangay, c.programs.length ? `In your ${c.programs.join(', ')}` : null].filter(Boolean).join(' · ')}
                        {c.exactName && ' · Same name'}{c.sameBirthdate && ' · Same birthdate'}
                      </span>
                    </span>
                    {!readOnly && (
                      <button type="button" className="btn btn-default" disabled={matching !== null} onClick={() => match(c.personKey)}>
                        {matching === c.personKey ? 'Saving...' : 'This is the person'}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="rd-sec">
            <h3>This record</h3>
            <dl className="rd-fields">
              <div><dt>Date added</dt><dd>{longDate(r.createdAt)}</dd></div>
              {shownFields.map((f) => (
                <div key={f.id}><dt>{f.label}</dt><dd>{show(r.data[f.key])}</dd></div>
              ))}
            </dl>
          </section>

          {d.others.length > 0 && (
            <section className="rd-sec">
              <h3>Other records in this office</h3>
              <ul className="rd-list">
                {d.others.map((o) => <li key={o.id}><span>{o.moduleName}</span><span className="rd-muted">{longDate(o.createdAt)}</span></li>)}
              </ul>
            </section>
          )}

          <section className="rd-sec">
            <h3>History</h3>
            {d.history.length === 0 && <p className="rd-muted">No changes recorded.</p>}
            <ol className="rd-history">
              {d.history.map((h, i) => (
                <li key={i}>
                  <div><strong>{WHAT[h.what]}</strong> <span className="rd-muted">{longDate(h.at)} · {h.who}</span></div>
                  {h.reason && <div className="rd-muted">Reason: {h.reason}</div>}
                  {h.changes.map((c) => (
                    <div key={c.field} className="rd-muted">
                      {fields.find((f) => f.key === c.field)?.label ?? c.field.replace(/^person\./, '')}: {show(c.from)} to {show(c.to)}
                    </div>
                  ))}
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </Modal>
  );
}
