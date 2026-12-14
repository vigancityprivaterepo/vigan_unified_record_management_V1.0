import { Prisma, type PrismaClient } from '@prisma/client';
import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { asyncHandler } from '../lib/asyncHandler';
import { insertAuditLog } from '../lib/auditLog';
import { readDocument, uploadDocument } from '../lib/documentStorage';
import { sendError } from '../lib/errors';
import { canPreview, checkedMimeType, MAX_OFFICE_FILES_PER_UPLOAD, officeFileUpload, opensInBrowser } from '../lib/officeFileUpload';
import { parsePage } from '../lib/pagination';
import { getPrismaForRole } from '../lib/prismaByRole';
import { makeDocumentObjectKey } from '../lib/sanitizeFilename';
import { requireOfficeAccess } from '../middleware/auth';

// Each office's own documents: memos, letters, reports, contracts, scans.
// Apart from the records about citizens, but with the same rules: an office
// reaches only its own (requireOfficeAccess), the DPO and the mayor read
// every office's, the administrator none (the paths are listed as personal
// in middleware/auth.ts, since a scanned letter can name anyone). Every
// view, download and change is in the audit log. Nothing is deleted.
export const officeFilesRouter = Router();

const PAGE_SIZE = 25;

export const DOC_TYPES = [
  'Memo',
  'Letter',
  'Report',
  'Contract',
  'Ordinance',
  'Resolution',
  'Executive order',
  'Minutes',
  'Form',
  'Certificate',
  'Other',
] as const;

const FILE_SELECT = {
  id: true,
  folderId: true,
  title: true,
  docType: true,
  docDate: true,
  referenceNo: true,
  tags: true,
  originalName: true,
  mimeType: true,
  sizeBytes: true,
  createdAt: true,
  updatedAt: true,
  createdBy: true,
} as const;

type Client = PrismaClient;

async function officeExists(client: Client, officeId: string): Promise<boolean> {
  if (!z.string().uuid().safeParse(officeId).success) return false;
  return (await client.office.count({ where: { id: officeId } })) > 0;
}

// Folder of this office, not archived, or null.
async function findFolder(client: Client, officeId: string, folderId: string) {
  if (!z.string().uuid().safeParse(folderId).success) return null;
  return client.officeFolder.findFirst({ where: { id: folderId, officeId, isArchived: false } });
}

async function findFile(client: Client, officeId: string, fileId: string) {
  if (!z.string().uuid().safeParse(fileId).success) return null;
  return client.officeFile.findFirst({ where: { id: fileId, officeId, isArchived: false } });
}

// Names of the staff who added files, for the list. The office_staff
// connection has no grant on staff_account, so names are read through the
// admin connection, as recordDetails does for its history.
async function namesOf(ids: Array<string | null>): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  if (wanted.length === 0) return new Map();
  const rows = await getPrismaForRole('admin').staffAccount.findMany({ where: { id: { in: wanted } }, select: { id: true, fullName: true, username: true } });
  return new Map(rows.map((r) => [r.id, r.fullName || r.username]));
}

const tagsSchema = z
  .union([z.array(z.string()), z.string()])
  .transform((v) => (Array.isArray(v) ? v : v.split(',')))
  .transform((list) => [...new Set(list.map((t) => t.trim().toLowerCase()).filter(Boolean))])
  .pipe(z.array(z.string().max(40)).max(20, 'At most 20 tags'));

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-10')
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Not a real date');

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => (s === '' ? null : s));

const detailsSchema = z.object({
  title: z.string().trim().min(1, 'Give the file a title').max(200),
  docType: z.enum(DOC_TYPES),
  docDate: z.union([dateSchema, z.literal('')]).nullable().optional().transform((v) => (v ? new Date(`${v}T00:00:00Z`) : null)),
  referenceNo: optionalText(80).nullable().optional(),
  tags: tagsSchema.optional(),
  folderId: z.union([z.string().uuid(), z.literal('')]).nullable().optional().transform((v) => v || null),
});

// ---------------------------------------------------------------- folders

// Folders with how many files each holds, the count outside any folder,
// and the years that have files (for the year filter).
officeFilesRouter.get(
  '/:officeId/folders',
  requireOfficeAccess,
  asyncHandler(async (req, res) => {
    const client = getPrismaForRole(req.session.role!);
    const officeId = req.params.officeId!;
    if (!(await officeExists(client, officeId))) {
      sendError(res, 404, 'NOT_FOUND', 'No such office');
      return;
    }
    const [folders, counts, years] = await Promise.all([
      client.officeFolder.findMany({ where: { officeId, isArchived: false }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
      client.officeFile.groupBy({ by: ['folderId'], where: { officeId, isArchived: false }, _count: { _all: true } }),
      client.$queryRaw<Array<{ year: number }>>`
        SELECT DISTINCT extract(year FROM coalesce(doc_date, created_at::date))::int AS year
        FROM office_file WHERE office_id = ${officeId}::uuid AND NOT is_archived ORDER BY year DESC`,
    ]);
    const countOf = new Map(counts.map((c) => [c.folderId, c._count._all]));
    res.json({
      folders: folders.map((f) => ({ ...f, count: countOf.get(f.id) ?? 0 })),
      unfiled: countOf.get(null) ?? 0,
      total: counts.reduce((n, c) => n + c._count._all, 0),
      years: years.map((y) => y.year),
      docTypes: DOC_TYPES,
    });
  }),
);

const folderNameSchema = z.object({ name: z.string().trim().min(1, 'Give the folder a name').max(80) });

function isUniqueViolation(err: unknown): boolean {
  // The partial unique index (see the migration) may surface as P2002 or,
  // being unknown to Prisma's schema, as a raw database error.
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return true;
  return err instanceof Error && /office_folder_office_name_key|23505/.test(err.message);
}

officeFilesRouter.post(
  '/:officeId/folders',
  requireOfficeAccess,
  asyncHandler(async (req, res) => {
    const parsed = folderNameSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid folder', parsed.error.flatten());
      return;
    }
    const client = getPrismaForRole(req.session.role!);
    const officeId = req.params.officeId!;
    if (!(await officeExists(client, officeId))) {
      sendError(res, 404, 'NOT_FOUND', 'No such office');
      return;
    }
    try {
      const folder = await client.officeFolder.create({
        data: { officeId, name: parsed.data.name, createdBy: req.session.userId },
        select: { id: true, name: true },
      });
      await insertAuditLog(client, {
        tableName: 'office_folder', recordId: folder.id, action: 'insert',
        actorUserId: req.session.userId, actorRole: req.session.role,
        changedFields: { officeId, name: folder.name },
      });
      res.status(201).json({ ...folder, count: 0 });
    } catch (err) {
      if (isUniqueViolation(err)) {
        sendError(res, 409, 'FOLDER_EXISTS', `There is already a folder named "${parsed.data.name}"`);
        return;
      }
      throw err;
    }
  }),
);

officeFilesRouter.patch(
  '/:officeId/folders/:folderId',
  requireOfficeAccess,
  asyncHandler(async (req, res) => {
    const parsed = folderNameSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid folder', parsed.error.flatten());
      return;
    }
    const client = getPrismaForRole(req.session.role!);
    const folder = await findFolder(client, req.params.officeId!, req.params.folderId!);
    if (!folder) {
      sendError(res, 404, 'NOT_FOUND', 'No such folder');
      return;
    }
    try {
      await client.officeFolder.update({ where: { id: folder.id }, data: { name: parsed.data.name } });
    } catch (err) {
      if (isUniqueViolation(err)) {
        sendError(res, 409, 'FOLDER_EXISTS', `There is already a folder named "${parsed.data.name}"`);
        return;
      }
      throw err;
    }
    await insertAuditLog(client, {
      tableName: 'office_folder', recordId: folder.id, action: 'update',
      actorUserId: req.session.userId, actorRole: req.session.role,
      changedFields: { name: { from: folder.name, to: parsed.data.name } },
    });
    res.json({ id: folder.id, name: parsed.data.name });
  }),
);

// Archives a folder. One with files in it is refused unless ?moveFiles=true:
// then its files move out to "Not in a folder" first, so no file disappears
// with the folder.
officeFilesRouter.delete(
  '/:officeId/folders/:folderId',
  requireOfficeAccess,
  asyncHandler(async (req, res) => {
    const client = getPrismaForRole(req.session.role!);
    const folder = await findFolder(client, req.params.officeId!, req.params.folderId!);
    if (!folder) {
      sendError(res, 404, 'NOT_FOUND', 'No such folder');
      return;
    }
    const moveFiles = req.query.moveFiles === 'true';
    const inside = await client.officeFile.count({ where: { folderId: folder.id, isArchived: false } });
    if (inside > 0 && !moveFiles) {
      sendError(res, 409, 'FOLDER_NOT_EMPTY', `"${folder.name}" still has ${inside} file${inside === 1 ? '' : 's'}. Move or archive them first.`);
      return;
    }
    // Archived files keep their folder too, so the whole folder empties.
    const [moved] = await client.$transaction([
      client.officeFile.updateMany({ where: { folderId: folder.id }, data: { folderId: null, updatedBy: req.session.userId } }),
      client.officeFolder.update({ where: { id: folder.id }, data: { isArchived: true } }),
    ]);
    await insertAuditLog(client, {
      tableName: 'office_folder', recordId: folder.id, action: 'update',
      actorUserId: req.session.userId, actorRole: req.session.role,
      changedFields: { isArchived: { from: false, to: true }, ...(moved.count ? { filesMovedOut: moved.count } : {}) },
    });
    res.status(204).end();
  }),
);

// ---------------------------------------------------------------- files

const listQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  // A folder id, 'none' for files outside any folder, or absent for all.
  folder: z.union([z.string().uuid(), z.literal('none')]).optional(),
  type: z.enum(DOC_TYPES).optional(),
  year: z.coerce.number().int().min(1900).max(2200).optional(),
});

officeFilesRouter.get(
  '/:officeId/files',
  requireOfficeAccess,
  asyncHandler(async (req, res) => {
    const parsed = listQuerySchema.safeParse(Object.fromEntries(Object.entries(req.query).filter(([, v]) => v !== '')));
    if (!parsed.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid filter', parsed.error.flatten());
      return;
    }
    const client = getPrismaForRole(req.session.role!);
    const officeId = req.params.officeId!;
    if (!(await officeExists(client, officeId))) {
      sendError(res, 404, 'NOT_FOUND', 'No such office');
      return;
    }
    const { q, folder, type, year } = parsed.data;
    const and: Prisma.OfficeFileWhereInput[] = [{ officeId, isArchived: false }];
    if (folder) and.push({ folderId: folder === 'none' ? null : folder });
    if (type) and.push({ docType: type });
    if (year) {
      const from = new Date(Date.UTC(year, 0, 1));
      const to = new Date(Date.UTC(year + 1, 0, 1));
      and.push({ OR: [{ docDate: { gte: from, lt: to } }, { docDate: null, createdAt: { gte: from, lt: to } }] });
    }
    if (q) {
      and.push({
        OR: [
          { title: { contains: q, mode: 'insensitive' } },
          { originalName: { contains: q, mode: 'insensitive' } },
          { referenceNo: { contains: q, mode: 'insensitive' } },
          { tags: { has: q.toLowerCase() } },
        ],
      });
    }
    const where: Prisma.OfficeFileWhereInput = { AND: and };
    const page = parsePage(req.query.page);
    const [rows, total] = await Promise.all([
      client.officeFile.findMany({
        where,
        select: { ...FILE_SELECT, folder: { select: { name: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      client.officeFile.count({ where }),
    ]);
    const names = await namesOf(rows.map((r) => r.createdBy));
    res.json({
      items: rows.map(({ folder: f, createdBy, docDate, ...r }) => ({
        ...r,
        docDate: docDate ? docDate.toISOString().slice(0, 10) : null,
        folderName: f?.name ?? null,
        addedBy: (createdBy && names.get(createdBy)) ?? null,
        opensInBrowser: opensInBrowser(r.mimeType),
        canPreview: canPreview(r.mimeType),
      })),
      total,
      page,
      pageSize: PAGE_SIZE,
    });
  }),
);

// Runs the multer upload and turns its errors into plain messages.
const receiveFiles: RequestHandler = (req, res, next) => {
  officeFileUpload.array('files', MAX_OFFICE_FILES_PER_UPLOAD)(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      const message =
        err.code === 'LIMIT_FILE_SIZE' ? 'A file is larger than 25 MB. Split or compress it first.'
        : err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE' ? `Upload at most ${MAX_OFFICE_FILES_PER_UPLOAD} files at a time.`
        : err.message;
      sendError(res, 400, 'UPLOAD_ERROR', message);
      return;
    }
    next(err);
  });
};

// One or more files with the details they share (type, folder, date,
// reference number, tags). Each file's title is the matching entry of
// `titles` (a JSON array), or its file name without the extension.
officeFilesRouter.post(
  '/:officeId/files',
  requireOfficeAccess,
  receiveFiles,
  asyncHandler(async (req, res) => {
    const client = getPrismaForRole(req.session.role!);
    const officeId = req.params.officeId!;
    if (!(await officeExists(client, officeId))) {
      sendError(res, 404, 'NOT_FOUND', 'No such office');
      return;
    }
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Choose at least one file');
      return;
    }
    let titles: unknown = [];
    try {
      titles = typeof req.body.titles === 'string' && req.body.titles ? JSON.parse(req.body.titles) : [];
    } catch {
      titles = [];
    }
    const titleList = Array.isArray(titles) ? titles : [];
    const shared = detailsSchema.omit({ title: true }).safeParse(req.body);
    if (!shared.success) {
      sendError(res, 400, 'VALIDATION_ERROR', shared.error.issues[0]?.message ?? 'Check the details', shared.error.flatten());
      return;
    }
    if (shared.data.folderId && !(await findFolder(client, officeId, shared.data.folderId))) {
      sendError(res, 400, 'VALIDATION_ERROR', 'That folder is not in this office');
      return;
    }

    // Check every file before storing any, so a bad one stops the batch.
    const checked = files.map((file, i) => {
      const raw = titleList[i];
      const fallback = file.originalname.replace(/\.[^.]+$/, '');
      const title = (typeof raw === 'string' && raw.trim() ? raw.trim() : fallback).slice(0, 200) || 'Untitled';
      return { file, title, mimeType: checkedMimeType(file.originalname, file.buffer) };
    });
    const bad = checked.find((c) => !c.mimeType);
    if (bad) {
      sendError(res, 400, 'UPLOAD_ERROR', `${bad.file.originalname} is not a real PDF, JPG, PNG, Word or Excel file`);
      return;
    }

    const created = [];
    for (const { file, title, mimeType } of checked) {
      const objectKey = makeDocumentObjectKey(file.originalname);
      await uploadDocument(objectKey, file.buffer, mimeType!);
      const row = await client.officeFile.create({
        data: {
          officeId,
          folderId: shared.data.folderId ?? null,
          title,
          docType: shared.data.docType,
          docDate: shared.data.docDate ?? null,
          referenceNo: shared.data.referenceNo ?? null,
          tags: shared.data.tags ?? [],
          objectKey,
          originalName: file.originalname.slice(0, 255),
          mimeType: mimeType!,
          sizeBytes: file.size,
          createdBy: req.session.userId,
          updatedBy: req.session.userId,
        },
        select: { id: true, title: true },
      });
      await insertAuditLog(client, {
        tableName: 'office_file', recordId: row.id, action: 'insert',
        actorUserId: req.session.userId, actorRole: req.session.role,
        changedFields: { officeId, title, docType: shared.data.docType, folderId: shared.data.folderId ?? null, originalName: file.originalname, sizeBytes: file.size },
      });
      created.push(row);
    }
    res.status(201).json({ created });
  }),
);

// Edits a file's details or moves it to another folder.
officeFilesRouter.patch(
  '/:officeId/files/:fileId',
  requireOfficeAccess,
  asyncHandler(async (req, res) => {
    const parsed = detailsSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Check the details', parsed.error.flatten());
      return;
    }
    const client = getPrismaForRole(req.session.role!);
    const officeId = req.params.officeId!;
    const file = await findFile(client, officeId, req.params.fileId!);
    if (!file) {
      sendError(res, 404, 'NOT_FOUND', 'No such file');
      return;
    }
    const data = Object.fromEntries(Object.entries(parsed.data).filter(([k]) => k in req.body)) as Partial<typeof parsed.data>;
    if (data.folderId && !(await findFolder(client, officeId, data.folderId))) {
      sendError(res, 400, 'VALIDATION_ERROR', 'That folder is not in this office');
      return;
    }
    const changed: Record<string, { from: unknown; to: unknown }> = {};
    for (const [key, to] of Object.entries(data)) {
      const from = (file as Record<string, unknown>)[key];
      const same = from instanceof Date && to instanceof Date ? from.getTime() === to.getTime() : JSON.stringify(from) === JSON.stringify(to);
      if (!same) changed[key] = { from, to };
    }
    if (Object.keys(changed).length === 0) {
      res.json({ id: file.id, changed: 0 });
      return;
    }
    await client.officeFile.update({ where: { id: file.id }, data: { ...data, updatedBy: req.session.userId } });
    await insertAuditLog(client, {
      tableName: 'office_file', recordId: file.id, action: 'update',
      actorUserId: req.session.userId, actorRole: req.session.role,
      changedFields: JSON.parse(JSON.stringify(changed)) as Prisma.InputJsonObject,
    });
    res.json({ id: file.id, changed: Object.keys(changed).length });
  }),
);

// Archives a file: gone from the list, kept in storage and the audit log.
officeFilesRouter.delete(
  '/:officeId/files/:fileId',
  requireOfficeAccess,
  asyncHandler(async (req, res) => {
    const client = getPrismaForRole(req.session.role!);
    const file = await findFile(client, req.params.officeId!, req.params.fileId!);
    if (!file) {
      sendError(res, 404, 'NOT_FOUND', 'No such file');
      return;
    }
    await client.officeFile.update({ where: { id: file.id }, data: { isArchived: true, updatedBy: req.session.userId } });
    await insertAuditLog(client, {
      tableName: 'office_file', recordId: file.id, action: 'update',
      actorUserId: req.session.userId, actorRole: req.session.role,
      changedFields: { isArchived: { from: false, to: true } },
    });
    res.status(204).end();
  }),
);

// The file itself. PDFs and images open in the browser unless ?download=1;
// Word and Excel files download, except with ?preview=1, which the Files page
// uses to draw .docx/.xlsx/.xls on screen (a view, not a download). The mayor
// reads on screen only, so the mayor's copy is never sent as a download.
officeFilesRouter.get(
  '/:officeId/files/:fileId/content',
  requireOfficeAccess,
  asyncHandler(async (req, res) => {
    const client = getPrismaForRole(req.session.role!);
    const file = await findFile(client, req.params.officeId!, req.params.fileId!);
    if (!file) {
      sendError(res, 404, 'NOT_FOUND', 'No such file');
      return;
    }
    const inline = opensInBrowser(file.mimeType);
    const preview = req.query.preview === '1' && canPreview(file.mimeType);
    const wantsDownload = req.query.download === '1' || (!inline && !preview);
    if (wantsDownload && req.session.role === 'mayor') {
      sendError(res, 403, 'FORBIDDEN', 'The mayor account can read but not download');
      return;
    }
    const doc = await readDocument(file.objectKey);
    if (!doc) {
      sendError(res, 404, 'NOT_FOUND', 'The file is missing from storage');
      return;
    }
    await insertAuditLog(client, {
      tableName: 'office_file', recordId: file.id, action: 'read',
      actorUserId: req.session.userId, actorRole: req.session.role,
      changedFields: { event: wantsDownload ? 'file_download' : 'file_view' },
    });
    const ascii = file.originalName.replace(/[^\w.() -]/g, '_') || 'file';
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `${wantsDownload ? 'attachment' : 'inline'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.originalName)}`);
    res.setHeader('Content-Length', String(doc.body.length));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(doc.body);
  }),
);
