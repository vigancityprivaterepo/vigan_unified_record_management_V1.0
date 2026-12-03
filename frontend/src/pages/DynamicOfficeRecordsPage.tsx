import { useCallback, useEffect, useState } from 'react';
import { ReportDialog } from '@/components/ReportDialog';
import { LinkRegistryDialog } from '@/components/LinkRegistryDialog';
import { ImportRecordsDialog } from '@/components/ImportRecordsDialog';
import { Icon } from '@/components/Icon';
import { OfficeModuleRecordsPanel } from '@/components/OfficeModuleRecordsPanel';
import { api, ApiError, type OfficeModule, type OfficeRecordList, type TodoItem } from '@/lib/api';
import { moduleIcon } from '@/lib/officeTheme';
import { useAccess } from '@/lib/viewOnly';

// Same records panel as before -- this level adds the workspace header, a
// Follow up strip above the table (what needs doing for this program, same
// look as Home's; the table keeps the full width), and a
// read-only banner + no "New registration" button when admin is viewing.
export function DynamicOfficeRecordsPage({ officeId, officeName, module: officeModule, readOnly = false, canExport: canExportProp, onNew, initialQuery, onGo }: {
  officeId: string;
  officeName: string;
  module: OfficeModule;
  readOnly?: boolean;
  // Defaults to the account's access (only the DPO exports files of people).
  canExport?: boolean;
  onNew?: () => void;
  initialQuery?: string;
  // Opens another office page (a Program gaps list) from Follow up.
  onGo?: (tab: string) => void;
}) {
  const access = useAccess();
  const canExport = canExportProp ?? access.exports;
  // unlinked: only for a program about people; a list of businesses or lots
  // has no resident to tie a record to.
  const [stats, setStats] = useState<{ total: number; month: number; unlinked: number; review: number } | null>(null);
  const [todo, setTodo] = useState<TodoItem[] | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  // Header counts are the unfiltered record totals, not the current chip's.
  const handleLoaded = useCallback((r: OfficeRecordList) => {
    setStats({ total: r.counts.all - r.counts.review, month: r.addedThisMonth, unlinked: officeModule.collectPersonInfo ? r.counts.unlinked : 0, review: r.counts.review });
  }, [officeModule.collectPersonInfo]);

  // The office's follow-up list, narrowed to this program. A viewer without
  // access to it (oversight accounts) just gets no panel items.
  useEffect(() => {
    if (readOnly) return;
    api.officeTodo(officeId).then((items) => setTodo(items.filter((t) => t.moduleId === officeModule.id && !t.key.startsWith('review:')))).catch(() => setTodo([]));
  }, [officeId, officeModule.id, readOnly]);

  async function handleExport() {
    setExportError(null);
    setExporting(true);
    try {
      await api.exportModuleRecords(officeId, officeModule.id);
    } catch (err) {
      setExportError(err instanceof ApiError ? err.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  }

  // Bulk import from a spreadsheet; the records list reloads after it.
  const [importing, setImporting] = useState(false);
  // Programs where the registry link is optional can link saved records later.
  const [linking, setLinking] = useState(false);
  const [reporting, setReporting] = useState(false);
  const canLink = !readOnly && officeModule.collectPersonInfo && !officeModule.requiresCitizenLink;
  const [reloadKey, setReloadKey] = useState(0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {readOnly && (
        <div className="ws-readonly"><Icon name="lock" size={16} />You’re viewing {officeName} records. Read only, and every look is logged.</div>
      )}
      <div className="ws-page-head">
        <div className="ws-tile ws-tile--lg"><Icon name={moduleIcon(officeModule)} size={26} strokeWidth={1.8} /></div>
        <div className="grow">
          <h1>{officeModule.name}</h1>
          <p>{stats ? `${stats.total.toLocaleString()} on record · ${stats.month.toLocaleString()} added this month` : officeName}</p>
        </div>
        {canExport && (
          <button className="btn btn--ghost btn--lg" onClick={handleExport} disabled={exporting}>
            <Icon name="download" size={16} />
            {exporting ? 'Exporting...' : `Export ${officeModule.name} list`}
          </button>
        )}
        <button className="btn btn--ghost btn--lg" onClick={() => setReporting(true)}>
          <Icon name="chart" size={16} />
          Report
        </button>
        {canLink && (
          <button className="btn btn--ghost btn--lg" onClick={() => setLinking(true)}>
            <Icon name="link" size={16} />
            Link to registry
          </button>
        )}
        {!readOnly && (
          <button className="btn btn--ghost btn--lg" onClick={() => setImporting(true)}>
            <Icon name="list" size={16} />
            Import
          </button>
        )}
        {!readOnly && onNew && (
          <button className="btn btn--primary btn--lg" onClick={onNew}><Icon name="plus" size={16} strokeWidth={2.4} />New registration</button>
        )}
      </div>
      {exportError && (
        <div className="alert danger">
          <div className="body">{exportError}</div>
        </div>
      )}
      {!readOnly && stats !== null && todo !== null && (stats.unlinked > 0 || todo.length > 0 || stats.review > 0) && (
        <section className="oh-sec" aria-labelledby="rp-follow">
          <h2 id="rp-follow">Follow up</h2>
          <ul className="oh-follow">
            {stats.unlinked > 0 && (
              <li>
                <p><strong>{stats.unlinked.toLocaleString()}</strong> {stats.unlinked === 1 ? 'record is' : 'records are'} not tied to a resident yet <span className="oh-detail">Shown as Needs matching; open one to match it.</span></p>
                {canLink && <button type="button" className="btn btn--ghost oh-btn" onClick={() => setLinking(true)}>Link to registry</button>}
              </li>
            )}
            {todo.map((t) => (
              <li key={t.key}>
                <p><strong>{t.count.toLocaleString()}</strong> {t.label.charAt(0).toLowerCase() + t.label.slice(1)}{t.detail && <span className="oh-detail"> {t.detail}.</span>}</p>
                {onGo && <button type="button" className="btn btn--ghost oh-btn" onClick={() => onGo(t.go)}>View list</button>}
              </li>
            ))}
            {stats.review > 0 && (
              <li><p><strong>{stats.review.toLocaleString()}</strong> waiting for the administrator’s duplicate check <span className="oh-detail">Nothing to do here.</span></p></li>
            )}
          </ul>
        </section>
      )}
      <div className="ws-card rp-records" style={{ padding: 4 }}>
        <OfficeModuleRecordsPanel
          key={reloadKey}
          officeId={officeId}
          officeModule={officeModule}
          readOnly={readOnly}
          initialQuery={initialQuery}
          onLoaded={handleLoaded}
        />
      </div>
      {reporting && <ReportDialog officeId={officeId} officeName={officeName} module={officeModule} onClose={() => setReporting(false)} />}
      {linking && (
        <LinkRegistryDialog officeId={officeId} module={officeModule} onClose={() => setLinking(false)} onLinked={() => setReloadKey((n) => n + 1)} />
      )}
      {importing && (
        <ImportRecordsDialog officeId={officeId} module={officeModule} onClose={() => setImporting(false)} onImported={() => setReloadKey((n) => n + 1)} />
      )}
    </div>
  );
}
