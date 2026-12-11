import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { Modal } from '@/components/Modal';
import { Pagination } from '@/components/Pagination';
import { Meter, PageHead, Panel, StatTile } from '@/components/overview/Panel';
import { api, type BarangayProfile, type BarangayRow, type FairHousehold, type FairnessKind, type Paginated } from '@/lib/api';
import { useAccess } from '@/lib/viewOnly';
import '@/styles/overview.css';
import '@/styles/barangays.css';

// Barangay profiles (backend services/barangayProfile.ts): one page per
// barangay for barangay visits and budget hearings. Counts only; the mayor
// and the DPO can also open the households behind a fair-share count (that
// list is logged, backend routes/mayorDashboard.ts).
const n = (v: number) => v.toLocaleString();
const peso = (v: number) => `₱${v.toLocaleString('en-PH', { maximumFractionDigits: 0 })}`;
const longDate = (iso: string) => new Date(`${iso}T00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
const shortName = (name: string) => name.replace(/\s*\(Poblacion\)$/, '');
const KIND_TITLE: Record<FairnessKind, string> = {
  needy_no_help: 'Needy households with no help in 12 months',
  helped_not_needy: 'Helped often, not flagged as needy',
};

type Sort = 'name' | 'residents' | 'needyNoHelp' | 'helpedManyNotNeedy';

export function BarangaysPage() {
  const [open, setOpen] = useState<string | null>(null);
  return open ? <Profile code={open} onBack={() => setOpen(null)} /> : <List onOpen={setOpen} />;
}

function List({ onOpen }: { onOpen: (code: string) => void }) {
  const access = useAccess();
  const [rows, setRows] = useState<BarangayRow[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('name');
  const [fair, setFair] = useState<{ kind: FairnessKind; code?: string; name: string } | null>(null);

  useEffect(() => {
    setError(null);
    api.barangayProfiles().then(setRows).catch((err) => { setRows(null); setError(err); });
  }, [attempt]);

  const shown = useMemo(() => {
    const words = q.trim().toLowerCase();
    const list = (rows ?? []).filter((r) => !words || r.name.toLowerCase().includes(words));
    return sort === 'name' ? list : [...list].sort((a, b) => b[sort] - a[sort] || a.name.localeCompare(b.name));
  }, [rows, q, sort]);
  const total = (k: keyof Omit<BarangayRow, 'code' | 'name'>) => (rows ?? []).reduce((s, r) => s + r[k], 0);

  // A fair-share count: a button to its households for the mayor and the DPO, plain text for everyone else.
  const count = (value: number, kind: FairnessKind, row?: BarangayRow) => (value > 0 && access.names
    ? <button type="button" className="bp-count" onClick={() => setFair({ kind, code: row?.code, name: row ? row.name : 'All barangays' })}
        aria-label={`${KIND_TITLE[kind]}${row ? ` in ${row.name}` : ''}: ${value}. Show the households`}>{n(value)}</button>
    : <span>{value ? n(value) : ''}</span>);

  return (
    <div className="ov">
      <PageHead title="Barangays" sub="People, help received and fair share for each barangay. Open one for its full profile." />
      {error != null && <LoadError what="the barangays" error={error} onRetry={() => setAttempt((x) => x + 1)} />}
      {error == null && !rows && <span className="spinner-border text-primary" />}

      {rows && (
        <>
          <div className="ov-kpis">
            <StatTile label="Residents" value={n(total('residents'))} foot={`In ${n(total('households'))} households`} />
            <StatTile label="Households helped" value={n(total('householdsAssisted'))} foot="At least once in the last 12 months" />
            <StatTile label="Needy, no help" value={n(total('needyNoHelp'))} action={total('needyNoHelp') > 0} foot="Needy households with no help in 12 months"
              onClick={access.names && total('needyNoHelp') > 0 ? () => setFair({ kind: 'needy_no_help', name: 'All barangays' }) : undefined} go="Show" />
            <StatTile label="Helped often, not flagged" value={n(total('helpedManyNotNeedy'))} foot="Helped 4+ times in 12 months, no need on record"
              onClick={access.names && total('helpedManyNotNeedy') > 0 ? () => setFair({ kind: 'helped_not_needy', name: 'All barangays' }) : undefined} go="Show" />
          </div>

          <Panel id="bp-list" title="Every barangay" aside={
            <div className="bp-tools">
              <label className="bp-search">
                <Icon name="search" size={15} />
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a barangay" aria-label="Find a barangay" />
              </label>
              <select className="form-control" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by">
                <option value="name">Sort by name</option>
                <option value="residents">Most residents</option>
                <option value="needyNoHelp">Most needy with no help</option>
                <option value="helpedManyNotNeedy">Most helped often, not flagged</option>
              </select>
            </div>
          }>
            <p className="ov-note" style={{ marginTop: -8 }}>
              Fair share puts two counts side by side. <b>Needy, no help</b>: a household with someone flagged as needy (Who needs help) that got no help in the last 12 months.
              <b> Helped often, not flagged</b>: helped 4 or more times in that time with no need on record. That is not proof of anything wrong; the need may just not be recorded yet.
            </p>
            {shown.length === 0 && <p className="ov-note">No barangay matches.</p>}
            {shown.length > 0 && (
              <div className="table-responsive">
                <table className="table table-hover bp-table">
                  <thead>
                    <tr>
                      <th>Barangay</th><th className="bp-num">Residents</th><th className="bp-num">Households</th><th className="bp-num">Seniors</th>
                      <th className="bp-num">Helped, 12 months</th>
                      <th className="bp-num bp-fair">Needy, no help</th><th className="bp-num bp-fair">Helped often, not flagged</th><th aria-label="Open" />
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.code}>
                        <td><button type="button" className="bp-name" onClick={() => onOpen(r.code)}>{shortName(r.name)}</button></td>
                        <td className="bp-num"><strong>{n(r.residents)}</strong></td>
                        <td className="bp-num">{n(r.households)}</td>
                        <td className="bp-num">{n(r.seniors)}</td>
                        <td className="bp-num">{r.households ? `${n(r.householdsAssisted)}` : ''}</td>
                        <td className="bp-num bp-fair is-act">{count(r.needyNoHelp, 'needy_no_help', r)}</td>
                        <td className="bp-num bp-fair">{count(r.helpedManyNotNeedy, 'helped_not_needy', r)}</td>
                        <td className="bp-open"><button type="button" className="btn btn-default btn-sm" onClick={() => onOpen(r.code)}>Profile <Icon name="chevR" size={12} /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      )}
      {fair && <FairList {...fair} onClose={() => setFair(null)} />}
    </div>
  );
}

function Profile({ code, onBack }: { code: string; onBack: () => void }) {
  const access = useAccess();
  const [p, setP] = useState<BarangayProfile | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [fair, setFair] = useState<FairnessKind | null>(null);

  useEffect(() => {
    setError(null);
    api.barangayProfile(code).then(setP).catch((err) => { setP(null); setError(err); });
  }, [code, attempt]);
  useEffect(() => { window.scrollTo(0, 0); }, [code]);

  return (
    <div className="ov">
      <div><button type="button" className="ov-btn" onClick={onBack}><Icon name="arrowL" size={16} /> All barangays</button></div>
      {error != null && <LoadError what="this barangay" error={error} onRetry={() => setAttempt((x) => x + 1)} />}
      {error == null && !p && <span className="spinner-border text-primary" />}
      {p && <ProfileBody p={p} canName={access.names} onFair={setFair} />}
      {p && fair && <FairList kind={fair} code={p.code} name={p.name} onClose={() => setFair(null)} />}
    </div>
  );
}

function Bars({ items }: { items: Array<{ label: string; value: number; title?: string }> }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="ov-mini bp-mini">
      {items.map((i) => (
        <li key={i.label} title={i.title}>
          <span>{i.label}</span>
          <span className="ov-track" aria-hidden="true"><span style={{ width: `${(i.value / max) * 100}%` }} /></span>
          <strong>{n(i.value)}</strong>
        </li>
      ))}
    </ul>
  );
}

function ProfileBody({ p, canName, onFair }: { p: BarangayProfile; canName: boolean; onFair: (kind: FairnessKind) => void }) {
  const a = p.assistance;
  const f = p.fairShare;
  const helped = a.households.total - a.households.never;
  return (
    <>
      <PageHead title={shortName(p.name)} sub={<>Barangay profile{p.heritageZone && <> · <span className="bp-tag">Heritage zone</span></>} · help counted {longDate(a.from)} to {longDate(a.to)}</>} />

      <div className="ov-kpis">
        <StatTile label="Residents" value={n(p.people.residents)} foot={`In ${n(p.people.households)} households`} />
        <StatTile label="May need help in a disaster" value={n(p.vulnerable.people)} foot={p.vulnerable.evacuatedNow ? `${n(p.vulnerable.evacuatedNow)} in an evacuation center now` : `In ${n(p.vulnerable.households)} households`} />
        <StatTile label="Households helped" value={n(helped)} viz={a.households.total > 0 ? <Meter value={helped} of={a.households.total} label="Households helped" /> : undefined}
          foot={`Of ${n(a.households.total)} households, last 12 months`} />
        <StatTile label="Businesses renewed" value={n(p.businesses.renewed)} viz={p.businesses.total > 0 ? <Meter value={p.businesses.renewed} of={p.businesses.total} label="Businesses renewed" /> : undefined}
          foot={p.businesses.total > 0 ? `Of ${n(p.businesses.total)} with a permit on record, ${p.businesses.year}` : 'No business permits on record'} />
      </div>

      <Panel id="bp-fair" title="Fair share, last 12 months">
        <div className="bp-fair-pair">
          <FairCard tone="act" value={f.needyNoHelp} title="Needy households with no help"
            text={`Of ${n(f.needy)} needy ${f.needy === 1 ? 'household' : 'households'} here (someone flagged under Who needs help).`}
            onShow={canName && f.needyNoHelp > 0 ? () => onFair('needy_no_help') : undefined} />
          <FairCard tone="plain" value={f.helpedManyNotNeedy} title="Helped often, not flagged as needy"
            text={`Of ${n(f.helpedMany)} ${f.helpedMany === 1 ? 'household' : 'households'} helped ${f.helpedManyAt} or more times. Not proof of anything wrong: the need may not be recorded yet.`}
            onShow={canName && f.helpedManyNotNeedy > 0 ? () => onFair('helped_not_needy') : undefined} />
        </div>
      </Panel>

      <div className="ov-grid ov-grid--two">
        <Panel id="bp-people" title="People">
          <Bars items={[
            { label: 'Under 5', value: p.people.ages.under5 },
            { label: '5 to 17', value: p.people.ages.from5to17 },
            { label: '18 to 59', value: p.people.ages.from18to59 },
            { label: '60 and over', value: p.people.ages.over60 },
            ...(p.people.ages.unknown ? [{ label: 'Age not known', value: p.people.ages.unknown }] : []),
          ]} />
          <p className="ov-note bp-after">{n(p.people.female)} female · {n(p.people.male)} male{p.people.residents - p.people.female - p.people.male > 0 ? ` · ${n(p.people.residents - p.people.female - p.people.male)} not recorded` : ''}</p>
        </Panel>

        <Panel id="bp-vulnerable" title="May need help in a disaster">
          <Bars items={[
            { label: 'Seniors (60+)', value: p.vulnerable.senior },
            { label: 'Under 5', value: p.vulnerable.young_child },
            { label: 'PWD', value: p.vulnerable.pwd },
            { label: 'Pregnant', value: p.vulnerable.pregnant },
            { label: 'Solo parents', value: p.vulnerable.solo_parent },
          ]} />
          <p className="ov-note bp-after">Same counts as Disaster lists. A person can be in more than one group.</p>
        </Panel>

        <Panel id="bp-help" title="Help received, last 12 months">
          <div className="bp-sum">
            <span><b>{n(a.releases)}</b> {a.releases === 1 ? 'release' : 'releases'}</span>
            {a.value > 0 && <span><b>{peso(a.value)}</b> in total</span>}
          </div>
          {a.programs.length === 0 ? <p className="ov-note">No assistance recorded for this barangay in the last 12 months.</p> : (
            <table className="table bp-small">
              <thead><tr><th>Program</th><th className="bp-num">Releases</th><th className="bp-num">Value</th></tr></thead>
              <tbody>
                {a.programs.map((x) => (
                  <tr key={`${x.office}-${x.name}`}>
                    <td>{x.name}<span className="bp-sub">{x.office}</span></td>
                    <td className="bp-num">{n(x.releases)}</td>
                    <td className="bp-num">{x.hasAmount ? peso(x.value) : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <h3 className="bp-h3">Households, by times helped</h3>
          <Bars items={[
            { label: 'Never', value: a.households.never },
            { label: 'Once', value: a.households.once },
            { label: '2 to 3 times', value: a.households.few },
            { label: '4 or more', value: a.households.many },
          ]} />
        </Panel>

        <Panel id="bp-programs" title="On program lists">
          {p.programs.length === 0 ? <p className="ov-note">No residents on a program list yet.</p> : (
            <Bars items={p.programs.map((x) => ({ label: x.name, value: x.residents, title: `${x.name} (${x.office})` }))} />
          )}
          <h3 className="bp-h3">Businesses ({p.businesses.year})</h3>
          {p.businesses.total === 0 ? <p className="ov-note">No business permits on record for this barangay.</p> : (
            <Bars items={[
              { label: 'Renewed', value: p.businesses.renewed },
              { label: 'Not renewed yet', value: p.businesses.notRenewed, title: `Last permit ${p.businesses.year - 1}` },
              { label: 'Lapsed longer', value: p.businesses.lapsedLonger, title: `Last permit before ${p.businesses.year - 1}` },
            ]} />
          )}
        </Panel>
      </div>
    </>
  );
}

function FairCard({ tone, value, title, text, onShow }: { tone: 'act' | 'plain'; value: number; title: string; text: string; onShow?: () => void }) {
  return (
    <div className={`bp-fair-card is-${tone}`}>
      <span className="bp-fair-n">{n(value)}</span>
      <span className="bp-fair-title">{title}</span>
      <span className="bp-fair-text">{text}</span>
      {onShow && <button type="button" className="btn btn-default btn-sm" onClick={onShow}>Show households <Icon name="chevR" size={12} /></button>}
    </div>
  );
}

// The households behind a fair-share count (mayor and DPO; logged).
function FairList({ kind, code, name, onClose }: { kind: FairnessKind; code?: string; name: string; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paginated<FairHousehold> | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setError(null);
    api.fairHouseholds(kind, code, page).then(setData).catch((err) => { setData(null); setError(err); });
  }, [kind, code, page, attempt]);

  return (
    <Modal title={KIND_TITLE[kind]} eyebrow={shortName(name)} onClose={onClose} wide>
      {error != null && <LoadError what="the households" error={error} onRetry={() => setAttempt((x) => x + 1)} />}
      {error == null && !data && <span className="spinner-border text-primary" />}
      {data && data.items.length === 0 && <p className="ov-note">None.</p>}
      {data && data.items.length > 0 && (
        <>
          <div className="table-responsive">
            <table className="table table-hover">
              <thead>
                <tr><th>Household head</th>{!code && <th>Barangay</th>}<th className="bp-num">Members</th><th className="bp-num">Times helped, 12 months</th><th>Last helped</th></tr>
              </thead>
              <tbody>
                {data.items.map((h) => (
                  <tr key={h.headKey}>
                    <td className="cell-name">{h.head}</td>
                    {!code && <td>{h.barangay ? shortName(h.barangay) : '-'}</td>}
                    <td className="bp-num">{h.members}</td>
                    <td className="bp-num">{h.releases12m}</td>
                    <td>{h.lastAssisted ? longDate(h.lastAssisted) : 'Never'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPageChange={setPage} />
          <p className="ov-note">This list is recorded in the audit log.</p>
        </>
      )}
    </Modal>
  );
}
