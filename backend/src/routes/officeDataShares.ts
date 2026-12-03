import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../lib/asyncHandler';
import { insertAuditLog } from '../lib/auditLog';
import { sendError } from '../lib/errors';
import { parsePage } from '../lib/pagination';
import { getPrismaForRole } from '../lib/prismaByRole';
import { requireOfficeAccess } from '../middleware/auth';
import { describeShares, isOpen, sharedRecords } from '../services/dataShares';

// An office's side of data sharing: ask the DPO for another office's
// program data, follow the request, and read what was shared while the
// access lasts. Read only: shared records cannot be changed from here.
export const officeDataSharesRouter = Router();

const SHARED_PAGE_SIZE = 25;

officeDataSharesRouter.get('/:officeId/data-shares', requireOfficeAccess, asyncHandler(async (req, res) => {
  const client = getPrismaForRole(req.session.role!);
  const officeId = req.params.officeId!;
  const [rows, programs] = await Promise.all([
    client.dataShare.findMany({ where: { requestingOfficeId: officeId }, orderBy: { createdAt: 'desc' } }),
    client.officeModule.findMany({
      where: { officeId: { not: officeId }, office: { isActive: true } },
      select: { id: true, name: true, office: { select: { id: true, name: true } } },
      orderBy: [{ office: { name: 'asc' } }, { sortOrder: 'asc' }],
    }),
  ]);
  res.json({ shares: await describeShares(client, rows, req.session.role !== 'office_staff'), programs });
}));

const requestSchema = z.object({
  moduleId: z.string().uuid(),
  barangayCode: z.string().max(10).nullable().optional(),
  purpose: z.string().trim().min(10, 'Say what the data is for, in at least 10 characters').max(1000),
  mode: z.enum(['export', 'access']),
  days: z.number().int().min(1).max(365).default(30),
});

officeDataSharesRouter.post('/:officeId/data-shares', requireOfficeAccess, asyncHandler(async (req, res) => {
  const parsed = requestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]!.message, parsed.error.flatten());
    return;
  }
  const client = getPrismaForRole(req.session.role!);
  const officeId = req.params.officeId!;
  const d = parsed.data;
  const module = await client.officeModule.findUnique({ where: { id: d.moduleId }, select: { officeId: true } });
  if (!module) { sendError(res, 404, 'NOT_FOUND', 'No such program'); return; }
  if (module.officeId === officeId) {
    sendError(res, 400, 'VALIDATION_ERROR', 'This program belongs to your own office, so no request is needed');
    return;
  }
  const created = await client.dataShare.create({
    data: {
      requestingOfficeId: officeId, moduleId: d.moduleId, barangayCode: d.barangayCode || null,
      purpose: d.purpose, mode: d.mode, days: d.days, requestedBy: req.session.userId!,
    },
  });
  await insertAuditLog(client, {
    tableName: 'data_share', recordId: created.id, action: 'insert', actorUserId: req.session.userId, actorRole: req.session.role,
    changedFields: { moduleId: d.moduleId, mode: d.mode, days: d.days, barangayCode: d.barangayCode ?? null, officeId },
  });
  res.status(201).json((await describeShares(client, [created], false))[0]);
}));

// Shared records, while the access lasts. Each page read is logged with the
// people on it, like the other people lists.
officeDataSharesRouter.get('/:officeId/data-shares/:id/records', requireOfficeAccess, asyncHandler(async (req, res) => {
  const id = req.params.id;
  if (!id || !z.string().uuid().safeParse(id).success) { sendError(res, 404, 'NOT_FOUND', 'No such share'); return; }
  const client = getPrismaForRole(req.session.role!);
  const share = await client.dataShare.findUnique({ where: { id } });
  if (!share || share.requestingOfficeId !== req.params.officeId) { sendError(res, 404, 'NOT_FOUND', 'No such share'); return; }
  if (!isOpen(share)) { sendError(res, 403, 'FORBIDDEN', 'This access has ended or was not approved'); return; }
  const page = parsePage(req.query.page);
  const result = await sharedRecords(client, share, { limit: SHARED_PAGE_SIZE, offset: (page - 1) * SHARED_PAGE_SIZE });
  await insertAuditLog(client, {
    tableName: 'data_share', recordId: id, action: 'read', actorUserId: req.session.userId, actorRole: req.session.role,
    changedFields: {
      view: 'shared_records', page, rows: result.items.length, officeId: req.params.officeId!,
      personKeys: result.items.map((i) => i.personKey).filter((k): k is string => !!k),
    },
  });
  res.json({ ...result, page, pageSize: SHARED_PAGE_SIZE, expiresAt: share.expiresAt?.toISOString() ?? null });
}));
