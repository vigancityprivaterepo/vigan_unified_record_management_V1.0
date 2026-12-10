import { useEffect, useState } from 'react';
import { LoadError } from '@/components/LoadError';
import { Modal } from '@/components/Modal';
import { api, type FlaggedResident, type MayorDashboard, type MayorNeed, type MayorResident, type MayorSector } from '@/lib/api';
import '@/styles/mayor.css';

// The mayor's dashboard: who most needs help and is not getting it
// (backend services/mayorDashboard.ts). Built for a phone first: large
// text, one column, cards instead of a table. Read only. Birthdate and
// street stay masked until "Show", and every list, profile and Show is
// logged. Landing page -> tap a resident -> profile: two clicks.
// Kept simple for the mayor (owner, 2026-10-21): the overlooked list only,
// a headline, a heat grid of barangays (tap to filter), a name search and a
// barangay, then the residents with a plain-word urgency level.
const SECTOR: Record<MayorSector, string> = { senior: 'Senior citizen', pwd: 'PWD', solo_parent: 'Solo parent', fourps: '4Ps' };
const NEED: Record<MayorNeed, string> = { sector: 'Vulnerable group', living: 'Poor living conditions', income: 'Low income', requests: 'Open requests' };
const longDate = (iso: string) => new Date(`${iso}T00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
const peso = (n: number) => `₱${n.toLocaleString('en-PH', { maximumFractionDigits: 0 })}`;
const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join('');
// Urgency in words instead of a score (owner, 2026-10-21).
function level(urgency: number): { key: 'high' | 'mid' | 'low'; label: string } {
  return urgency >= 8 ? { key: 'high', label: 'Very urgent' } : urgency >= 6 ? { key: 'mid', label: 'Urgent' } : { key: 'low', label: 'Needs help' };
}
// Heat grid shade 0..4 by share of the busiest barangay.
const shade = (n: number, max: number) => (n === 0 ? 0 : Math.min(4, Math.ceil((n / Math.max(1, max)) * 4)));

export function MayorDashboardPage() {
  const [f, setF] = useState<{ q?: string; barangayCode?: string }>({});
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<MayorDashboard | null>(null);
  const [items, setItems] = useState<FlaggedResident[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [barangays, setBarangays] = useState<Array<{ code: string; name: string }>>([]);
  const [open, setOpen] = useState<FlaggedResident | null>(null);
  // Phones show the six busiest barangays until "Show all".
  const [allBarangays, setAllBarangays] = useState(false);

  useEffect(() => { api.barangays().then(setBarangays).catch(() => setBarangays([])); }, []);
  useEffect(() => {
    setError(null);
    setLoading(true);
    api.mayorDashboard({ view: 'overlooked', ...f, page })
      .then((d) => { setData(d); setItems((prev) => (page === 1 ? d.items : [...prev, ...d.items])); })
      .catch((err) => { if (page === 1) setData(null); setError(err); })
      .finally(() => setLoading(false));
  }, [f, page, attempt]);

  const filter = (patch: Partial<typeof f>) => { setPage(1); setF((prev) => ({ ...prev, ...patch })); };
  const s = data?.summary;
  const more = data ? data.total - items.length : 0;
  const counts = new Map((s?.byBarangay ?? []).map((b) => [b.code, b.overlooked]));
  const maxCount = Math.max(1, ...(s?.byBarangay ?? []).map((b) => b.overlooked));
  const affected = (s?.byBarangay ?? []).filter((b) => b.overlooked > 0).length;
  const plain = !f.q && !f.barangayCode;

  return (
    <div className="md">
      <h1 className="md-title">Who needs help</h1>

      {error != null && <LoadError what="the list" error={error} onRetry={() => setAttempt((n) => n + 1)} />}
      {!data && error == null && <span className="spinner-border text-primary" />}

      {s && (
        <section className="md-hero" aria-label="Summary">
          <div className="md-hero-main">
            <span className="md-hero-n">{s.overlooked.toLocaleString()}</span>
            <span className="md-hero-l">{s.overlooked === 1 ? 'resident has' : 'residents have'} had no help for a year</span>
          </div>
          <div className="md-hero-facts">
            <span><b>{affected}</b> of {barangays.length || affected} barangays</span>
            <span><b>{s.neverAssisted.toLocaleString()}</b> never helped at all</span>
          </div>
        </section>
      )}

      {s && barangays.length > 0 && (
        <section className="md-heat-sec" aria-labelledby="md-heat">
          <h2 id="md-heat">Where they are</h2>
          <div className={`md-heat${allBarangays ? ' is-all' : ''}`}>
            {[...barangays].sort((a, b) => (counts.get(b.code) ?? 0) - (counts.get(a.code) ?? 0) || a.name.localeCompare(b.name)).map((b) => {
              const n = counts.get(b.code) ?? 0;
              const on = f.barangayCode === b.code;
              return (
                <button key={b.code} type="button" className={`md-heat-cell s${shade(n, maxCount)}${on ? ' is-on' : ''}`} aria-pressed={on}
                  aria-label={`${b.name}: ${n} overlooked`} onClick={() => filter({ barangayCode: on ? undefined : b.code })}>
                  <span className="md-heat-n">{n}</span>
                  <span className="md-heat-name">{b.name.replace(/\s*\(Poblacion\)$/, '')}</span>
                </button>
              );
            })}
          </div>
          {!allBarangays && <button type="button" className="btn btn-default md-heat-all" onClick={() => setAllBarangays(true)}>Show all {barangays.length} barangays</button>}
        </section>
      )}

      <form className="md-find" onSubmit={(e) => { e.preventDefault(); filter({ q: search.trim() || undefined }); }}>
        <input className="form-control" type="search" placeholder="Search a name" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search a name" />
        <select className="form-control" value={f.barangayCode ?? ''} onChange={(e) => filter({ barangayCode: e.target.value || undefined })} aria-label="Barangay">
          <option value="">All barangays</option>
          {barangays.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
        </select>
        <button type="submit" className="btn btn-primary">Search</button>
      </form>

      {data && items.length === 0 && <p className="oh-empty">{f.q || f.barangayCode ? 'Nobody found.' : 'Nobody is overlooked right now.'}</p>}
      <ul className="md-list">
        {items.map((r, i) => {
          const lv = level(r.urgency);
          return (
          <li key={r.personKey} style={{ animationDelay: `${Math.min(i % 25, 12) * 30}ms` }}>
            <button type="button" className={`md-person is-${lv.key}`} onClick={() => setOpen(r)}>
              <span className="md-person-top">
                <span className="md-avatar" aria-hidden="true">{initialsOf(r.name)}</span>
                <span className="md-person-id">
                  <span className="md-person-name">{r.name}</span>
                  <span className="md-person-meta">{[r.barangay, r.age != null ? `${r.age} yrs` : null].filter(Boolean).join(' · ')}</span>
                </span>
              </span>
              <span className="md-level-row">
                <span className={`md-level is-${lv.key}`}>{lv.label}</span>
                {plain && i < 3 && <span className="md-top">Most urgent</span>}
              </span>
              <span className="md-tags">
                {r.sectors.map((x) => <span key={x} className="md-tag">{SECTOR[x]}</span>)}
                {r.needs.filter((n) => n !== 'sector').map((n) => <span key={n} className="md-tag is-need">{NEED[n]}</span>)}
              </span>
              <span className={`md-person-last${r.lastAssisted ? '' : ' is-never'}`}>{r.lastAssisted ? `Last helped ${longDate(r.lastAssisted)}` : 'Never helped'}</span>
            </button>
          </li>
          );
        })}
      </ul>
      {more > 0 && (
        <button type="button" className="btn btn-default md-more-btn" disabled={loading} onClick={() => setPage((n) => n + 1)}>
          {loading ? 'Loading...' : `Show more (${more.toLocaleString()} left)`}
        </button>
      )}

      {open && <ResidentDialog resident={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ResidentDialog({ resident, onClose }: { resident: FlaggedResident; onClose: () => void }) {
  const [p, setP] = useState<MayorResident | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [details, setDetails] = useState<{ birthdate: string | null; street: string | null } | null>(null);
  const [showing, setShowing] = useState(false);

  useEffect(() => {
    setError(null);
    api.mayorResident(resident.personKey).then(setP).catch((err) => { setP(null); setError(err); });
  }, [resident.personKey, attempt]);

  async function show() {
    setShowing(true);
    try { setDetails(await api.mayorResidentDetails(resident.personKey)); } catch (err) { setError(err); } finally { setShowing(false); }
  }
  const masked = (has: boolean, value: string | null | undefined) => (details ? value || 'Not on record' : has ? '••••••' : 'Not on record');

  return (
    <Modal title={resident.name} eyebrow={[resident.barangay, resident.age != null ? `${resident.age} years old` : null].filter(Boolean).join(' · ')} onClose={onClose} wide>
      {error != null && <LoadError what="this resident" error={error} onRetry={() => setAttempt((n) => n + 1)} />}
      {!p && error == null && <span className="spinner-border text-primary" />}
      {p && (
        <div className="md-profile">
          <section className="md-why">
            <h3>Why flagged</h3>
            <ul>{p.why.map((w) => <li key={w}>{w}</li>)}</ul>
          </section>

          <section>
            <h3>Details</h3>
            <dl className="md-dl">
              <div><dt>Sex</dt><dd>{p.sex ?? 'Not on record'}</dd></div>
              <div><dt>Birthdate</dt><dd>{masked(p.has.birthdate, details?.birthdate)}</dd></div>
              <div><dt>Street</dt><dd>{masked(p.has.street, details?.street)}</dd></div>
            </dl>
            {!details && (p.has.birthdate || p.has.street) && (
              <button type="button" className="btn btn-default" onClick={show} disabled={showing}>{showing ? 'Opening...' : 'Show birthdate and street'}</button>
            )}
            {details && <p className="md-note">Shown to you; this look is recorded.</p>}
          </section>

          <section>
            <h3>Household</h3>
            <dl className="md-dl">
              <div><dt>Head</dt><dd>{p.household.head || 'Not on record'}</dd></div>
              <div><dt>Members</dt><dd>{p.household.members}</dd></div>
              {p.household.living.map((l) => <div key={l.label}><dt>{l.label}</dt><dd className="md-cap">{l.value}</dd></div>)}
            </dl>
          </section>

          <section>
            <h3>Assistance to the household</h3>
            {p.assistance.length === 0 ? <p className="oh-empty">None on record.</p> : (
              <ul className="md-history">
                {p.assistance.map((a) => (
                  <li key={a.recordId}>
                    <span><strong>{a.program}</strong><span className="md-muted">{a.office} · to {a.recipient}</span></span>
                    <span className="md-history-r">{a.amount != null && <b>{peso(a.amount)}</b>}<span className="md-muted">{longDate(a.on)}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {p.openRequests.length > 0 && (
            <section>
              <h3>Open requests at PACC</h3>
              <ul className="md-history">
                {p.openRequests.map((r, i) => (
                  <li key={i}><span><strong>{r.concern ?? 'Request'}</strong><span className="md-muted">{r.status}</span></span><span className="md-muted">{longDate(r.on)}</span></li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}
