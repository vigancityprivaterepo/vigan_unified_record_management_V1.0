import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { Modal } from '@/components/Modal';
import { Pagination } from '@/components/Pagination';
import { RowMenu } from '@/components/RowMenu';
import { Toast } from '@/components/Toast';
import {
  api,
  ApiError,
  type OfficeFileFilter,
  type OfficeFileItem,
  type OfficeFilesOverview,
  type OfficeFolderItem,
  type Paginated,
} from '@/lib/api';
import { readDocx, readXlsx, type Block, type Sheet } from '@/lib/officeDocPreview';
import '@/styles/office-files.css';

// What can be uploaded (backend lib/officeFileUpload.ts checks again).
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx';
const MAX_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 10;

// 'all' | 'none' (outside any folder) | a folder id
type FolderPick = string;

export function OfficeFilesPage({ officeId, readOnly = false, canDownload = true }: { officeId: string; readOnly?: boolean; canDownload?: boolean }) {
  const [overview, setOverview] = useState<OfficeFilesOverview | null>(null);
  const [result, setResult] = useState<Paginated<OfficeFileItem> | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [folder, setFolder] = useState<FolderPick>('all');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [year, setYear] = useState('');
  const [page, setPage] = useState(1);
  const [uploading, setUploading] = useState<File[] | null>(null);
  const [editing, setEditing] = useState<OfficeFileItem | null>(null);
  const [viewing, setViewing] = useState<OfficeFileItem | null>(null);
  const [folderDialog, setFolderDialog] = useState<{ mode: 'new' } | null>(null);
  // The one folder whose Rename / Delete panel is open in the list.
  const [openFolder, setOpenFolder] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'danger'; text: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [foldersOpen, setFoldersOpen] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const folderMenu = useRef<HTMLDivElement>(null);
  const folderToggle = useRef<HTMLButtonElement>(null);

  const reload = () => setAttempt((n) => n + 1);

  // Search waits for a pause in typing.
  useEffect(() => {
    const t = setTimeout(() => { setQuery(q.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    api.officeFilesOverview(officeId).then(setOverview).catch((err) => setLoadError(err));
  }, [officeId, attempt]);

  useEffect(() => {
    setLoadError(null);
    const f: OfficeFileFilter = { q: query || undefined, type: type || undefined, year: year ? Number(year) : undefined, page };
    if (folder !== 'all') f.folder = folder;
    api.officeFiles(officeId, f).then(setResult).catch((err) => { setResult(null); setLoadError(err); });
  }, [officeId, attempt, query, type, year, folder, page]);

  const folders = overview?.folders ?? [];
  const activeFolder = folders.find((f) => f.id === folder) ?? null;
  const filtered = !!(query || type || year);

  const folderLabel = activeFolder?.name ?? (folder === 'none' ? 'Not in a folder' : 'All files');

  // The Folders list closes on a click outside it.
  useEffect(() => {
    if (!foldersOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!folderMenu.current?.contains(e.target as Node)) { setFoldersOpen(false); setOpenFolder(null); }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [foldersOpen]);

  function closeFolders() {
    setFoldersOpen(false);
    setOpenFolder(null);
    folderToggle.current?.focus();
  }

  function pickFolder(next: FolderPick) {
    setFolder(next);
    setPage(1);
    setFoldersOpen(false);
    setOpenFolder(null);
  }

  function startUpload(list: FileList | File[] | null) {
    if (readOnly || !list || list.length === 0) return;
    const files = [...list];
    if (files.length > MAX_FILES) {
      setNotice({ kind: 'danger', text: `Upload at most ${MAX_FILES} files at a time.` });
      return;
    }
    const big = files.find((f) => f.size > MAX_BYTES);
    if (big) {
      setNotice({ kind: 'danger', text: `${big.name} is larger than 25 MB. Split or compress it first.` });
      return;
    }
    setNotice(null);
    setUploading(files);
  }

  async function archiveFile(file: OfficeFileItem) {
    if (!window.confirm(`Archive "${file.title}"? It leaves this list but is kept on record.`)) return;
    try {
      await api.archiveOfficeFile(officeId, file.id);
      setNotice({ kind: 'success', text: `"${file.title}" archived.` });
      reload();
    } catch (err) {
      setNotice({ kind: 'danger', text: err instanceof ApiError ? err.message : 'Could not archive the file' });
    }
  }

  function folderRenamed(name: string) {
    setOpenFolder(null);
    setNotice({ kind: 'success', text: `Folder renamed to "${name}".` });
    reload();
  }

  function folderDeleted(f: OfficeFolderItem) {
    setOpenFolder(null);
    if (folder === f.id) pickFolder('all');
    setNotice({
      kind: 'success',
      text: f.count ? `Folder "${f.name}" deleted. Its ${f.count.toLocaleString()} file${f.count === 1 ? ' is' : 's are'} now under Not in a folder.` : `Folder "${f.name}" deleted.`,
    });
    reload();
  }

  async function download(file: OfficeFileItem) {
    try {
      await api.downloadOfficeFile(officeId, file);
    } catch (err) {
      setNotice({ kind: 'danger', text: err instanceof ApiError ? err.message : 'Could not download the file' });
    }
  }

  const dropProps = readOnly
    ? {}
    : {
        onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } },
        onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); },
        onDrop: (e: React.DragEvent) => { e.preventDefault(); setDragging(false); startUpload(e.dataTransfer.files); },
      };

  return (
    <div className={`of${dragging ? ' is-dragging' : ''}`} {...dropProps}>
      <header className="of-head">
        <h1>Files</h1>
        <div className="of-head-actions">
          <div className="of-folder-menu" ref={folderMenu} onKeyDown={(e) => { if (e.key === 'Escape' && foldersOpen) { e.stopPropagation(); closeFolders(); } }}>
            <button
              ref={folderToggle}
              type="button"
              className={`btn btn-default of-folder-toggle${folder !== 'all' ? ' is-filtered' : ''}`}
              aria-expanded={foldersOpen}
              aria-controls="of-folder-list"
              onClick={() => (foldersOpen ? closeFolders() : setFoldersOpen(true))}
            >
              <Icon name="folder" size={16} />
              <span className="of-folder-toggle-label">{folder === 'all' ? 'Folders' : folderLabel}</span>
              <Icon name="chevR" size={12} />
            </button>
            {foldersOpen && (
              <div className="of-folders" id="of-folder-list" role="group" aria-label="Folders">
                <FolderButton label="All files" count={overview?.total} active={folder === 'all'} onClick={() => pickFolder('all')} icon="files" />
                {folders.map((f) => (
                  <FolderRow
                    key={f.id}
                    officeId={officeId}
                    folder={f}
                    active={folder === f.id}
                    open={openFolder === f.id}
                    editable={!readOnly}
                    onPick={() => pickFolder(f.id)}
                    onToggle={() => setOpenFolder((cur) => (cur === f.id ? null : f.id))}
                    onRenamed={folderRenamed}
                    onDeleted={() => folderDeleted(f)}
                  />
                ))}
                {!!overview?.unfiled && folders.length > 0 && (
                  <FolderButton label="Not in a folder" count={overview.unfiled} active={folder === 'none'} onClick={() => pickFolder('none')} icon="files" />
                )}
                {folders.length === 0 && <p className="of-folders-empty">No folders yet.</p>}
              </div>
            )}
          </div>
          {!readOnly && (
            <>
              <button type="button" className="btn btn-default" onClick={() => { setFoldersOpen(false); setFolderDialog({ mode: 'new' }); }}>
                <Icon name="plus" size={16} /> New folder
              </button>
              <button type="button" className="btn btn-primary" onClick={() => picker.current?.click()}>
                <Icon name="upload" size={16} /> Upload files
              </button>
              <input ref={picker} type="file" multiple accept={ACCEPT} hidden onChange={(e) => { startUpload(e.target.files); e.target.value = ''; }} />
            </>
          )}
        </div>
      </header>

      {notice && <Toast kind={notice.kind} text={notice.text} onClose={() => setNotice(null)} />}

      <section className="of-main">
        <div className="of-tools">
          <label className="of-search">
            <Icon name="search" size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title, file name, reference no. or tag" aria-label="Search files" />
          </label>
          <select className="form-control" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} aria-label="Type">
            <option value="">All types</option>
            {(overview?.docTypes ?? []).map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <select className="form-control" value={year} onChange={(e) => { setYear(e.target.value); setPage(1); }} aria-label="Year">
            <option value="">All years</option>
            {(overview?.years ?? []).map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>

        {loadError != null && <LoadError what="the files" error={loadError} onRetry={reload} />}
        {loadError == null && !result && <span className="spinner-border text-primary" />}
        {result && result.items.length === 0 && (
          <div className="of-empty">
            {filtered ? (
              <p>No files match.</p>
            ) : readOnly ? (
              <p>No files here yet.</p>
            ) : (
              <>
                <Icon name="upload" size={28} />
                <p>Drop files here or use Upload files.</p>
                <p className="text-muted">PDF, JPG, PNG, Word and Excel, up to 25 MB each.</p>
              </>
            )}
          </div>
        )}

        {result && result.items.length > 0 && (
          <>
            <div className="table-responsive">
              <table className="table table-hover of-table">
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Type</th>
                    <th>Date</th>
                    {folder === 'all' && <th>Folder</th>}
                    <th>Size</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((f) => (
                    <tr key={f.id}>
                      <td>
                        <button type="button" className="of-title" onClick={() => (f.canPreview ? setViewing(f) : canDownload ? void download(f) : setViewing(f))}>
                          <span className={`of-ext of-ext--${extOf(f.originalName)}`}>{extOf(f.originalName)}</span>
                          <span>
                            <span className="cell-name">{f.title}</span>
                            <span className="of-sub">
                              {f.referenceNo && <>{f.referenceNo} · </>}
                              {f.originalName}
                            </span>
                            {f.tags.length > 0 && (
                              <span className="of-tags">{f.tags.map((t) => <span key={t} className="of-tag">{t}</span>)}</span>
                            )}
                          </span>
                        </button>
                      </td>
                      <td>{f.docType}</td>
                      <td className="cell-date">{f.docDate ? longDate(f.docDate) : longDate(f.createdAt.slice(0, 10))}</td>
                      {folder === 'all' && <td className="text-muted">{f.folderName ?? '-'}</td>}
                      <td className="cell-date">{size(f.sizeBytes)}</td>
                      <td className="of-actions">
                        {f.canPreview && <button type="button" className="btn btn-default btn-sm" onClick={() => setViewing(f)}>View</button>}
                        {canDownload && <button type="button" className="btn btn-default btn-sm" onClick={() => void download(f)} aria-label={`Download ${f.title}`}><Icon name="download" size={15} /></button>}
                        {!readOnly && (
                          <RowMenu
                            items={[
                              { label: 'Edit details', onSelect: () => setEditing(f) },
                              { label: 'Archive', danger: true, onSelect: () => void archiveFile(f) },
                            ]}
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={result.page} pageSize={result.pageSize} total={result.total} onPageChange={setPage} />
          </>
        )}
      </section>

      {dragging && <div className="of-drop" aria-hidden="true"><Icon name="upload" size={32} />Drop to upload</div>}

      {uploading && overview && (
        <Modal title={uploading.length === 1 ? 'Upload a file' : `Upload ${uploading.length} files`} eyebrow="Files" onClose={() => setUploading(null)} wide>
          <UploadForm
            officeId={officeId}
            files={uploading}
            folders={folders}
            docTypes={overview.docTypes}
            defaultFolder={activeFolder?.id ?? ''}
            onCancel={() => setUploading(null)}
            onDone={(n) => { setUploading(null); setNotice({ kind: 'success', text: `${n} file${n === 1 ? '' : 's'} uploaded.` }); reload(); }}
          />
        </Modal>
      )}
      {editing && overview && (
        <Modal title="Edit details" eyebrow={editing.originalName} onClose={() => setEditing(null)}>
          <EditForm
            officeId={officeId}
            file={editing}
            folders={folders}
            docTypes={overview.docTypes}
            onCancel={() => setEditing(null)}
            onDone={() => { setEditing(null); reload(); }}
          />
        </Modal>
      )}
      {folderDialog && (
        <Modal title="New folder" eyebrow="Files" onClose={() => setFolderDialog(null)}>
          <FolderForm
            officeId={officeId}
            folder={null}
            onCancel={() => setFolderDialog(null)}
            onDone={(created) => { setFolderDialog(null); if (created) pickFolder(created); reload(); }}
          />
        </Modal>
      )}
      {viewing && (
        <Modal title={viewing.title} eyebrow={viewing.originalName} onClose={() => setViewing(null)} full>
          <Preview officeId={officeId} file={viewing} canDownload={canDownload} onDownload={() => void download(viewing)} />
        </Modal>
      )}
    </div>
  );
}

function FolderButton({ label, count, active, onClick, icon }: { label: string; count?: number; active: boolean; onClick: () => void; icon: string }) {
  return (
    <button type="button" className={`of-folder${active ? ' is-on' : ''}`} aria-current={active ? 'true' : undefined} onClick={onClick} title={count != null ? `${label} (${count.toLocaleString()})` : label}>
      <Icon name={icon} size={16} />
      <span className="of-folder-name">{label}</span>
      {count != null && <span className="of-count">{count.toLocaleString()}</span>}
    </button>
  );
}

// A folder in the list. Its arrow opens a panel under it with Rename (edited in
// place) and Delete (confirmed in place; files inside move to "Not in a folder").
function FolderRow({ officeId, folder, active, open, editable, onPick, onToggle, onRenamed, onDeleted }: {
  officeId: string;
  folder: OfficeFolderItem;
  active: boolean;
  open: boolean;
  editable: boolean;
  onPick: () => void;
  onToggle: () => void;
  onRenamed: (name: string) => void;
  onDeleted: () => void;
}) {
  const [mode, setMode] = useState<'menu' | 'rename' | 'delete'>('menu');
  const [name, setName] = useState(folder.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const panelId = `of-folder-panel-${folder.id}`;

  // Each time the panel opens it starts at its two choices.
  useEffect(() => {
    if (open) { setMode('menu'); setName(folder.name); setError(null); setBusy(false); }
  }, [open, folder.name]);

  async function rename(e: React.FormEvent) {
    e.preventDefault();
    const next = name.trim();
    if (!next || next === folder.name) { onToggle(); return; }
    setBusy(true);
    setError(null);
    try {
      await api.renameOfficeFolder(officeId, folder.id, next);
      onRenamed(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not rename the folder');
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api.archiveOfficeFolder(officeId, folder.id, true);
      onDeleted();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete the folder');
      setBusy(false);
    }
  }

  const files = `${folder.count.toLocaleString()} file${folder.count === 1 ? '' : 's'}`;
  return (
    <div className={`of-folder-row${open ? ' is-open' : ''}`}>
      <div className="of-folder-line">
        <FolderButton label={folder.name} count={folder.count} active={active} onClick={onPick} icon="folder" />
        {editable && (
          <button type="button" className="of-folder-more" onClick={onToggle} aria-expanded={open} aria-controls={panelId} aria-label={`Folder options: ${folder.name}`} title={open ? 'Close' : 'Rename or delete'}>
            <Icon name="chevR" size={12} />
          </button>
        )}
      </div>
      {editable && open && (
        <div className="of-folder-panel" id={panelId}>
          {mode === 'menu' && (
            <div className="of-folder-actions">
              <button type="button" className="btn btn-default btn-sm" onClick={() => setMode('rename')}>
                <Icon name="pencil" size={13} /> Rename
              </button>
              <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => setMode('delete')}>
                <Icon name="trash" size={13} /> Delete
              </button>
            </div>
          )}
          {mode === 'rename' && (
            <form onSubmit={rename} className="of-folder-rename">
              <label className="sr-only" htmlFor={`${panelId}-name`}>New name for {folder.name}</label>
              <input
                id={`${panelId}-name`}
                className="form-control form-control-sm"
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onToggle(); } }}
                autoFocus
                onFocus={(e) => e.currentTarget.select()}
              />
              <div className="of-folder-actions">
                <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !name.trim()}>{busy ? 'Saving...' : 'Save'}</button>
                <button type="button" className="btn btn-default btn-sm" onClick={onToggle}>Cancel</button>
              </div>
            </form>
          )}
          {mode === 'delete' && (
            <div className="of-folder-confirm" role="alertdialog" aria-label={`Delete ${folder.name}`}>
              <p>
                Delete <b>{folder.name}</b>?{' '}
                {folder.count > 0 ? <>Its {files} {folder.count === 1 ? 'stays' : 'stay'}, under <i>Not in a folder</i>.</> : 'It is empty.'}
              </p>
              <div className="of-folder-actions">
                <button type="button" className="btn btn-danger btn-sm" onClick={() => void remove()} disabled={busy} autoFocus>{busy ? 'Deleting...' : 'Delete folder'}</button>
                <button type="button" className="btn btn-default btn-sm" onClick={onToggle}>Cancel</button>
              </div>
            </div>
          )}
          {error && <div className="invalid-feedback d-block">{error}</div>}
        </div>
      )}
    </div>
  );
}

function Preview({ officeId, file, canDownload, onDownload }: { officeId: string; file: OfficeFileItem; canDownload: boolean; onDownload: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file.opensInBrowser) return;
    let made: string | null = null;
    let live = true;
    api.officeFileUrl(officeId, file.id)
      .then((u) => { made = u; if (live) setUrl(u); else URL.revokeObjectURL(u); })
      .catch((err) => live && setError(err instanceof ApiError ? err.message : 'Could not open the file'));
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [officeId, file.id, file.opensInBrowser]);

  if (!file.canPreview) return <p className="text-muted">This file cannot be shown here. {canDownload ? 'Download it to open it.' : ''}</p>;
  return (
    <div className="of-preview">
      <div className="of-preview-meta">
        <span>{file.docType}</span>
        {file.docDate && <span>{longDate(file.docDate)}</span>}
        {file.referenceNo && <span>{file.referenceNo}</span>}
        {file.addedBy && <span>Added by {file.addedBy}</span>}
        {canDownload && <button type="button" className="btn btn-default btn-sm" onClick={onDownload}><Icon name="download" size={15} /> Download</button>}
      </div>
      {error && <div className="alert alert-danger"><div className="body">{error}</div></div>}
      {file.opensInBrowser && !error && !url && <span className="spinner-border text-primary" />}
      {!file.opensInBrowser && <DocumentView officeId={officeId} file={file} canDownload={canDownload} />}
      {url && (file.mimeType === 'application/pdf'
        ? <iframe className="of-frame" src={url} title={file.title} />
        : <img className="of-image" src={url} alt={file.title} />)}
    </div>
  );
}

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// A Word or Excel file drawn as text and tables (lib/officeDocPreview.ts).
function DocumentView({ officeId, file, canDownload }: { officeId: string; file: OfficeFileItem; canDownload: boolean }) {
  const [doc, setDoc] = useState<{ blocks: Block[] } | { sheets: Sheet[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState(0);

  useEffect(() => {
    let live = true;
    setDoc(null); setError(null); setSheet(0);
    api.officeFileBytes(officeId, file.id)
      .then(async (buf) => (file.mimeType === XLSX_MIME ? { sheets: await readXlsx(buf) } : { blocks: await readDocx(buf) }))
      .then((d) => live && setDoc(d))
      .catch((err) => live && setError(err instanceof ApiError ? err.message
        : `This file could not be read for viewing.${canDownload ? ' Download it to open it.' : ''}`));
    return () => { live = false; };
  }, [officeId, file.id, file.mimeType, canDownload]);

  if (error) return <div className="alert alert-danger"><div className="body">{error}</div></div>;
  if (!doc) return <span className="spinner-border text-primary" />;
  if ('blocks' in doc) {
    return (
      <div className="of-doc">
        <div className="of-doc-page">{doc.blocks.length ? doc.blocks.map((b, i) => <DocBlock key={i} block={b} />) : <p className="text-muted">This document is empty.</p>}</div>
        <p className="of-doc-note">Simplified view: pictures and page layout are not shown.</p>
      </div>
    );
  }
  const current = doc.sheets[sheet];
  if (!current) return <p className="text-muted">This workbook has no sheets.</p>;
  const width = Math.max(1, ...current.rows.map((r) => r.length));
  return (
    <div className="of-doc">
      {doc.sheets.length > 1 && (
        <div className="of-sheet-tabs" role="tablist">
          {doc.sheets.map((s, i) => (
            <button key={s.name + i} type="button" role="tab" aria-selected={i === sheet} className={`btn btn-sm ${i === sheet ? 'btn-primary' : 'btn-default'}`} onClick={() => setSheet(i)}>{s.name}</button>
          ))}
        </div>
      )}
      <div className="of-sheet">
        <table>
          <thead><tr><th />{Array.from({ length: width }, (_, c) => <th key={c}>{columnName(c)}</th>)}</tr></thead>
          <tbody>
            {current.rows.map((row, r) => (
              <tr key={r}><th>{r + 1}</th>{Array.from({ length: width }, (_, c) => <td key={c}>{row[c] ?? ''}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="of-doc-note">
        {current.truncated ? 'Only the first 1,000 rows and 60 columns are shown. ' : ''}
        Values only: formulas, colours and charts are not shown.
      </p>
    </div>
  );
}

function columnName(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function DocBlock({ block }: { block: Block }) {
  if (block.kind === 'table') {
    return (
      <table className="of-doc-table">
        <tbody>
          {block.rows.map((row, r) => (
            <tr key={r}>{row.map((cell, c) => <td key={c}>{cell.map((b, i) => <DocBlock key={i} block={b} />)}</td>)}</tr>
          ))}
        </tbody>
      </table>
    );
  }
  const runs = block.runs.map((run, i) => {
    let node: React.ReactNode = run.text;
    if (run.underline) node = <u>{node}</u>;
    if (run.italic) node = <em>{node}</em>;
    if (run.bold) node = <strong>{node}</strong>;
    return <span key={i}>{node}</span>;
  });
  const Tag = block.style === 'title' || block.style === 'h1' ? 'h2' : block.style === 'h2' ? 'h3' : block.style === 'h3' ? 'h4' : 'p';
  return <Tag className={`of-doc-${block.style}${block.list ? ' of-doc-li' : ''}`}>{runs.length ? runs : '\u00a0'}</Tag>;
}

type DetailsState = { docType: string; folderId: string; docDate: string; referenceNo: string; tags: string };

function DetailsFields({ value, onChange, folders, docTypes, idPrefix }: {
  value: DetailsState; onChange: (v: DetailsState) => void; folders: OfficeFolderItem[]; docTypes: string[]; idPrefix: string;
}) {
  const set = (k: keyof DetailsState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange({ ...value, [k]: e.target.value });
  return (
    <div className="of-grid">
      <div className="form-group">
        <label className="field-label" htmlFor={`${idPrefix}-type`}>Type</label>
        <select id={`${idPrefix}-type`} className="form-control" value={value.docType} onChange={set('docType')} required>
          {docTypes.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div className="form-group">
        <label className="field-label" htmlFor={`${idPrefix}-folder`}>Folder</label>
        <select id={`${idPrefix}-folder`} className="form-control" value={value.folderId} onChange={set('folderId')}>
          <option value="">No folder</option>
          {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </div>
      <div className="form-group">
        <label className="field-label" htmlFor={`${idPrefix}-date`}>Document date</label>
        <input id={`${idPrefix}-date`} className="form-control" type="date" value={value.docDate} onChange={set('docDate')} />
      </div>
      <div className="form-group">
        <label className="field-label" htmlFor={`${idPrefix}-ref`}>Reference no.</label>
        <input id={`${idPrefix}-ref`} className="form-control" maxLength={80} value={value.referenceNo} onChange={set('referenceNo')} />
      </div>
      <div className="form-group of-grid-wide">
        <label className="field-label" htmlFor={`${idPrefix}-tags`}>Tags</label>
        <input id={`${idPrefix}-tags`} className="form-control" value={value.tags} onChange={set('tags')} placeholder="Separate with commas: budget, typhoon, 2026" />
      </div>
    </div>
  );
}

const splitTags = (s: string) => s.split(',').map((t) => t.trim()).filter(Boolean);

function UploadForm({ officeId, files, folders, docTypes, defaultFolder, onCancel, onDone }: {
  officeId: string; files: File[]; folders: OfficeFolderItem[]; docTypes: string[]; defaultFolder: string; onCancel: () => void; onDone: (n: number) => void;
}) {
  const [titles, setTitles] = useState(() => files.map((f) => f.name.replace(/\.[^.]+$/, '')));
  const [details, setDetails] = useState<DetailsState>({ docType: docTypes[0] ?? 'Other', folderId: defaultFolder, docDate: '', referenceNo: '', tags: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await api.uploadOfficeFiles(officeId, files, titles, {
        docType: details.docType,
        folderId: details.folderId || null,
        docDate: details.docDate || null,
        referenceNo: details.referenceNo.trim() || null,
        tags: splitTags(details.tags),
      });
      onDone(res.created.length);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed');
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="of-form">
      <ul className="of-upload-list">
        {files.map((f, i) => (
          <li key={`${f.name}-${i}`}>
            <span className={`of-ext of-ext--${extOf(f.name)}`}>{extOf(f.name)}</span>
            <div className="form-group" style={{ flex: 1 }}>
              <label className="field-label" htmlFor={`up-title-${i}`}>Title <span className="text-muted">· {f.name}, {size(f.size)}</span></label>
              <input id={`up-title-${i}`} className="form-control" required maxLength={200} value={titles[i]} onChange={(e) => setTitles((t) => t.map((x, j) => (j === i ? e.target.value : x)))} />
            </div>
          </li>
        ))}
      </ul>
      {files.length > 1 && <p className="text-muted of-note">These details apply to all {files.length} files.</p>}
      <DetailsFields value={details} onChange={setDetails} folders={folders} docTypes={docTypes} idPrefix="up" />
      {error && <div className="invalid-feedback d-block">{error}</div>}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Uploading...' : 'Upload'}</button>
        <button type="button" className="btn btn-default" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  );
}

function EditForm({ officeId, file, folders, docTypes, onCancel, onDone }: {
  officeId: string; file: OfficeFileItem; folders: OfficeFolderItem[]; docTypes: string[]; onCancel: () => void; onDone: () => void;
}) {
  const [title, setTitle] = useState(file.title);
  const [details, setDetails] = useState<DetailsState>({
    docType: file.docType, folderId: file.folderId ?? '', docDate: file.docDate ?? '', referenceNo: file.referenceNo ?? '', tags: file.tags.join(', '),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.updateOfficeFile(officeId, file.id, {
        title: title.trim(),
        docType: details.docType,
        folderId: details.folderId || null,
        docDate: details.docDate || null,
        referenceNo: details.referenceNo.trim(),
        tags: splitTags(details.tags),
      });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save');
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="of-form">
      <div className="form-group">
        <label className="field-label" htmlFor="ed-title">Title</label>
        <input id="ed-title" className="form-control" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
      </div>
      <DetailsFields value={details} onChange={setDetails} folders={folders} docTypes={docTypes} idPrefix="ed" />
      {error && <div className="invalid-feedback d-block">{error}</div>}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={saving || !title.trim()}>{saving ? 'Saving...' : 'Save'}</button>
        <button type="button" className="btn btn-default" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function FolderForm({ officeId, folder, onCancel, onDone }: { officeId: string; folder: OfficeFolderItem | null; onCancel: () => void; onDone: (createdId?: string) => void }) {
  const [name, setName] = useState(folder?.name ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (folder) {
        await api.renameOfficeFolder(officeId, folder.id, name.trim());
        onDone();
      } else {
        onDone((await api.createOfficeFolder(officeId, name.trim())).id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the folder');
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="of-form">
      <div className="form-group">
        <label className="field-label" htmlFor="folder-name">Folder name</label>
        <input id="folder-name" className="form-control" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="For example: Memos 2026" autoFocus />
      </div>
      {error && <div className="invalid-feedback d-block">{error}</div>}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={saving || !name.trim()}>{saving ? 'Saving...' : folder ? 'Rename' : 'Create folder'}</button>
        <button type="button" className="btn btn-default" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function extOf(name: string): string {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  return ext === 'jpeg' ? 'jpg' : ext;
}

function size(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function longDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00`);
  return Number.isNaN(d.getTime()) ? isoDate : d.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' });
}
