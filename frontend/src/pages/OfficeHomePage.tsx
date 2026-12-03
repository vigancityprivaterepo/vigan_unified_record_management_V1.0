import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { recordPersonName } from '@/components/RecordStatusPill';
import { WidgetCard } from '@/components/WidgetCard';
import { NewRegistration, type OfficeTab } from '@/components/shell/OfficeSidebar';
import { api, type DashboardWidget, type Office, type OfficeModule, type OfficeRecordListItem, type TodoItem } from '@/lib/api';

type Recent = OfficeRecordListItem & { moduleName: string };

// One Home for every office (CSWD, BPLO, Assessor, Treasurer, Civil Registry,
// Agriculture...), in this order:
//   1. greeting and date on one line;
//   2. the office's one main action, next to search. The administrator picks
//      the program it registers into (Offices, Manage, details); unset, one
//      program goes straight to its form and several ask which;
//   3. Follow up: one sentence per issue with its count and "View list";
//   4. Recently added: name, record type, barangay, date;
//   5. charts only when the office pinned some.
// The programs and their counts are in the sidebar (Programs), not repeated here.
// One accent color (the primary button); everything else is neutral.
export function OfficeHomePage({ officeId, office, modules, userName, onGo, searchBox }: {
  officeId: string;
  office: Office | null;
  modules: OfficeModule[];
  userName: string;
  onGo: (tab: OfficeTab) => void;
  // The office's record search (same as the top bar's).
  searchBox?: ReactNode;
}) {
  const [recent, setRecent] = useState<Recent[] | null>(null);
  const [pinned, setPinned] = useState<DashboardWidget[] | null>(null);
  const [pinnedError, setPinnedError] = useState<unknown>(null);
  const [pinnedAttempt, setPinnedAttempt] = useState(0);
  const [todo, setTodo] = useState<TodoItem[] | null>(null);
  const [todoError, setTodoError] = useState<unknown>(null);
  const [todoAttempt, setTodoAttempt] = useState(0);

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

  useEffect(() => {
    Promise.all(
      modules.map((m) => api.myOfficeModuleRecords(officeId, m.id).then((p) => p.items.slice(0, 5).map((r) => ({ ...r, moduleName: m.name }))).catch(() => [] as Recent[])),
    ).then((lists) => setRecent(lists.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8)));
  }, [officeId, modules]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const today = new Date().toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const main = modules.find((m) => m.id === office?.homeMainModuleId) ?? (modules.length === 1 ? modules[0] : undefined);
  const multi = modules.length > 1;

  return (
    <div className="oh">
      <header className="oh-head">
        <h1>{greeting}, {userName.split(/\s+/)[0]}</h1>
        <span className="oh-date">{today}</span>
      </header>

      <div className="oh-actions">
        {main ? (
          <button type="button" className="btn btn--primary oh-main" onClick={() => onGo(`intake:${main.id}`)}>
            <Icon name="plus" size={16} strokeWidth={2.4} />
            New {main.name} record
          </button>
        ) : modules.length > 0 ? (
          <div className="oh-main-pick"><NewRegistration modules={modules} active={false} onPick={(id) => onGo(`intake:${id}`)} /></div>
        ) : null}
        {searchBox && <div className="oh-search">{searchBox}</div>}
      </div>

      {todoError != null && <LoadError what="your office's follow-up list" error={todoError} onRetry={() => setTodoAttempt((n) => n + 1)} />}
      {todo && todo.length > 0 && (
        <section className="oh-sec" aria-labelledby="oh-follow">
          <h2 id="oh-follow">Follow up</h2>
          <ul className="oh-follow">
            {todo.map((t) => (
              <li key={t.key}>
                <p>
                  <strong>{t.count.toLocaleString()}</strong> {sentence(t.label)}
                  {t.detail && <span className="oh-detail"> {t.detail}.</span>}
                </p>
                <button type="button" className="btn btn--ghost oh-btn" onClick={() => onGo(t.go as OfficeTab)}>View list</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="oh-sec" aria-labelledby="oh-recent">
        <h2 id="oh-recent">Recently added</h2>
        {recent === null && <span className="spinner" />}
        {recent?.length === 0 && <p className="oh-empty">Nothing yet. Records your office adds will show here.</p>}
        {recent && recent.length > 0 && (
          <table className="oh-table">
            <thead><tr><th scope="col">Name</th>{multi && <th scope="col">Record type</th>}<th scope="col">Barangay</th><th scope="col">Date added</th></tr></thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r.id}>
                  <th scope="row">{recordPersonName(r)}</th>
                  {multi && <td>{r.moduleName}</td>}
                  <td>{r.citizen?.barangay?.name ?? ''}</td>
                  <td>{new Date(r.createdAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {pinnedError != null && <LoadError what="your office's charts" error={pinnedError} onRetry={() => setPinnedAttempt((n) => n + 1)} />}
      {pinned && pinned.length > 0 && (
        <section className="oh-sec" aria-labelledby="oh-charts">
          <div className="oh-sec-head">
            <h2 id="oh-charts">Charts</h2>
            <button type="button" className="btn btn--ghost oh-btn" onClick={() => onGo('charts')}>All charts</button>
          </div>
          <div className="ws-home-charts">
            {pinned.map((w) => (
              <div key={w.id} className="ws-card" style={{ padding: 6 }}>
                <WidgetCard widget={w} loadData={(id) => api.getOfficeWidgetData(officeId, id)} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// "Seniors not on the Senior Citizen list" reads after a count as "seniors
// not on ..."; an acronym ("PWD ...") or a name keeps its capital.
function sentence(label: string): string {
  return /^[A-Z][a-z]/.test(label) ? label[0]!.toLowerCase() + label.slice(1) : label;
}
