import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { ImportRecordsDialog } from '@/components/ImportRecordsDialog';
import { LoadError } from '@/components/LoadError';
import { api, type Office, type OfficeModule } from '@/lib/api';
import { useAccess } from '@/lib/viewOnly';
import { VisualizationBoard } from '@/pages/AllVisualizationsPage';
import { DynamicOfficeRecordsPage } from '@/pages/DynamicOfficeRecordsPage';
import { OfficeFilesPage } from '@/pages/OfficeFilesPage';


export function AdminOfficeWorkspacePage({ office }: { office: Office }) {
  // The administrator sees an office's charts and may bulk import a file the
  // office hands over; its saved records (names) are for the DPO and the
  // mayor, read only.
  const access = useAccess();
  const [modules, setModules] = useState<OfficeModule[] | null>(null);
  const [active, setActive] = useState(0);
  const [view, setView] = useState<'records' | 'charts' | 'files'>(access.names ? 'records' : 'charts');
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState(0);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setLoadError(null);
    api.listOfficeModules(office.id).then(setModules).catch((err) => { setModules(null); setLoadError(err); });
  }, [office.id, attempt]);

  if (loadError != null) return <LoadError what={`${office.name}'s programs`} error={loadError} onRetry={() => setAttempt((n) => n + 1)} />;
  if (!modules) return <span className="spinner-border text-primary" />;
  const current = modules[Math.min(active, modules.length - 1)];
  const picksProgram = modules.length > 1 && (view === 'records' || access.edit);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="ws-seg" role="tablist" aria-label="Workspace view">
          {access.names && <button type="button" role="tab" aria-selected={view === 'records'} className={view === 'records' ? 'is-on' : ''} onClick={() => setView('records')}>Records</button>}
          <button type="button" role="tab" aria-selected={view === 'charts'} className={view === 'charts' ? 'is-on' : ''} onClick={() => setView('charts')}>Charts</button>
          {/* The office's own documents: read only, downloads for the DPO. */}
          {access.names && <button type="button" role="tab" aria-selected={view === 'files'} className={view === 'files' ? 'is-on' : ''} onClick={() => setView('files')}>Files</button>}
        </div>
        {picksProgram && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {modules.map((m, i) => (
              <button key={m.id} className={`ws-chip${i === active ? ' is-on' : ''}`} onClick={() => setActive(i)}>{m.name}</button>
            ))}
          </div>
        )}
        {access.edit && current && (
          <button type="button" className="btn btn-default" style={{ marginLeft: 'auto' }} onClick={() => setImporting(true)}>
            <Icon name="list" size={16} />
            Import into {current.name}
          </button>
        )}
      </div>
      {imported > 0 && !access.names && (
        <div className="alert alert-success"><div className="body">Import finished. The office sees the new records in its own workspace.</div></div>
      )}
      {view === 'files' && <OfficeFilesPage officeId={office.id} readOnly canDownload={access.exports} />}
      {view === 'charts' && <VisualizationBoard key={imported} lockedOffice={office.name} />}
      {view === 'records' && !current && <p style={{ color: 'var(--t-muted)' }}>This office has no programs yet.</p>}
      {view === 'records' && current && (
        <DynamicOfficeRecordsPage key={`${current.id}:${imported}`} officeId={office.id} officeName={office.name} module={current} readOnly canExport={access.exports} />
      )}
      {importing && current && (
        <ImportRecordsDialog officeId={office.id} module={current} onClose={() => setImporting(false)} onImported={() => setImported((n) => n + 1)} />
      )}
    </div>
  );
}
