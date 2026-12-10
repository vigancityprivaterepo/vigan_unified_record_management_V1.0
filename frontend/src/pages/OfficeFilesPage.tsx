import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { Modal } from '@/components/Modal';
import { Pagination } from '@/components/Pagination';
import { RowMenu } from '@/components/RowMenu';
import {
  api,
  ApiError,
  type OfficeFileFilter,
  type OfficeFileItem,
  type OfficeFilesOverview,
  type OfficeFolderItem,
  type Paginated,
} from '@/lib/api';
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
  const [folderDialog, setFolderDialog] = useState<{ mode: 'new' } | { mode: 'rename'; folder: OfficeFolderItem } | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'danger'; text: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('of-folders-collapsed') === '1'; } catch { return false; }
  });
  const picker = useRef<HTMLInputElement>(null);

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

  function toggleFolders() {
    setCollapsed((c) => {
      try { localStorage.setItem('of-folders-collapsed', c ? '0' : '1'); } catch { /* storage disabled */ }
      return !c;
    });
  }

  function pickFolder(next: FolderPick) {
    setFolder(next);
    setPage(1);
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

  async function archiveFolder(f: OfficeFolderItem) {
    if (!window.confirm(`Remove the folder "${f.name}"?`)) return;
    try {
      await api.archiveOfficeFolder(officeId, f.id);
      pickFolder('all');
      reload();
    } catch (err) {
      setNotice({ kind: 'danger', text: err instanceof ApiError ? err.message : 'Could not remove the folder' });
    }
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
        {!readOnly && (
          <>
            <button type="button" className="btn btn-primary" onClick={() => picker.current?.click()}>
              <Icon name="upload" size={16} /> Upload files
            </button>
            <input ref={picker} type="file" multiple accept={ACCEPT} hidden onChange={(e) => { startUpload(e.target.files); e.target.value = ''; }} />
          </>
        )}
      </header>

      {notice && (
        <div className={`alert alert-${notice.kind}`} role={notice.kind === 'danger' ? 'alert' : 'status'}>
          <div className="body">{notice.text}</div>
          <button type="button" className="btn btn-default btn-sm" onClick={() => setNotice(null)} aria-label="Dismiss">
            <Icon name="x" size={14} />
          </button>
        </div>
      )}

      <div className={`of-body${collapsed ? ' is-collapsed' : ''}`}>
        <nav className="of-folders" aria-label="Folders">
          <button
            type="button"
            className="of-folder of-folder--toggle"
            onClick={toggleFolders}
            aria-expanded={!collapsed}
            title={collapsed ? 'Show folders' : 'Hide folders'}
          >
            <Icon name="panel" size={16} />
            <span className="of-folder-name">Folders</span>
          </button>
          <FolderButton label="All files" count={overview?.total} active={folder === 'all'} onClick={() => pickFolder('all')} icon="files" />
          {folders.map((f) => (
            <FolderButton key={f.id} label={f.name} count={f.count} active={folder === f.id} onClick={() => pickFolder(f.id)} icon="folder" />
          ))}
          {!!overview?.unfiled && folders.length > 0 && (
            <FolderButton label="Not in a folder" count={overview.unfiled} active={folder === 'none'} onClick={() => pickFolder('none')} icon="files" />
          )}
          {!readOnly && (
            <button type="button" className="of-folder of-folder--new" onClick={() => setFolderDialog({ mode: 'new' })} title="New folder">
              <Icon name="plus" size={16} /><span className="of-folder-name">New folder</span>
            </button>
          )}
        </nav>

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
            {activeFolder && !readOnly && (
              <RowMenu
                label={`Folder ${activeFolder.name}`}
                items={[
                  { label: 'Rename folder', onSelect: () => setFolderDialog({ mode: 'rename', folder: activeFolder }) },
                  { label: 'Remove folder', danger: true, onSelect: () => void archiveFolder(activeFolder) },
                ]}
              />
            )}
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
                          <button type="button" className="of-title" onClick={() => (f.opensInBrowser ? setViewing(f) : canDownload ? void download(f) : setViewing(f))}>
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
                          {f.opensInBrowser && <button type="button" className="btn btn-default btn-sm" onClick={() => setViewing(f)}>View</button>}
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
      </div>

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
        <Modal title={folderDialog.mode === 'new' ? 'New folder' : 'Rename folder'} eyebrow="Files" onClose={() => setFolderDialog(null)}>
          <FolderForm
            officeId={officeId}
            folder={folderDialog.mode === 'rename' ? folderDialog.folder : null}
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

function Preview({ officeId, file, canDownload, onDownload }: { officeId: string; file: OfficeFileItem; canDownload: boolean; onDownload: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let made: string | null = null;
    let live = true;
    api.officeFileUrl(officeId, file.id)
      .then((u) => { made = u; if (live) setUrl(u); else URL.revokeObjectURL(u); })
      .catch((err) => live && setError(err instanceof ApiError ? err.message : 'Could not open the file'));
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [officeId, file.id]);

  if (!file.opensInBrowser) return <p className="text-muted">This file cannot be shown here. {canDownload ? 'Download it to open it.' : ''}</p>;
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
      {!error && !url && <span className="spinner-border text-primary" />}
      {url && (file.mimeType === 'application/pdf'
        ? <iframe className="of-frame" src={url} title={file.title} />
        : <img className="of-image" src={url} alt={file.title} />)}
    </div>
  );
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
