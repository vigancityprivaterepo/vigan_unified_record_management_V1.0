import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../lib/asyncHandler';
import { insertAuditLog } from '../lib/auditLog';
import { sendCsv } from '../lib/csv';
import { sendError } from '../lib/errors';
import { getPrismaForRole } from '../lib/prismaByRole';
import { requireRole } from '../middleware/auth';
import { describeShares, sharedRecords, stateOf } from '../services/dataShares';

// The DPO's side of data sharing between offices. middleware/auth.ts keeps
// the administrator out (personal information), lets the mayor read, and
// lets only the DPO decide and export.
export const adminDataSharesRouter = Router();
adminDataSharesRouter.use(requireRole('admin'));

const idOk = (id: string | undefined): id is string => !!id && z.string().uuid().safeParse(id).success;

adminDataSharesRouter.get('/', asyncHandler(async (_req, res) => {
  const client = getPrismaForRole('admin');
  const rows = await client.dataShare.findMany({ orderBy: { createdAt: 'desc' } });
  res.json(await describeShares(client, rows));
}));

const approveSchema = z.object({
  mode: z.enum(['export', 'access']).optional(),
  // The DPO may narrow the request: one barangay instead of the city, or
  // fewer days. null clears a barangay the office asked for.
  barangayCode: z.string().max(10).nullable().optional(),
  days: z.number().int().min(1).max(365).optional(),
  note: z.string().trim().max(1000).optional(),
});

adminDataSharesRouter.post('/:id/approve', asyncHandler(async (req, res) => {
  const id = req.params.id;
  const parsed = approveSchema.safeParse(req.body ?? {});
  if (!idOk(id) || !parsed.success) {
    sendError(res, 400, 'VALIDATION_ERROR', 'Invalid approval', parsed.success ? undefined : parsed.error.flatten());
    return;
  }
  const client = getPrismaForRole('admin');
  const share = await client.dataShare.findUnique({ where: { id } });
  if (!share) { sendError(res, 404, 'NOT_FOUND', 'No such request'); return; }
  if (share.status !== 'pending') { sendError(res, 409, 'CONFLICT', 'This request has already been decided'); return; }
  const d = parsed.data;
  const mode = d.mode ?? share.mode;
  const days = d.days ?? share.days;
  const now = new Date();
  const updated = await client.dataShare.update({
    where: { id },
    data: {
      status: 'approved', mode, days,
      barangayCode: d.barangayCode === undefined ? share.barangayCode : d.barangayCode,
      decidedBy: req.session.userId!, decidedAt: now, decisionNote: d.note || null,
      expiresAt: mode === 'access' ? new Date(now.getTime() + days * 86400000) : null,
    },
  });
  await insertAuditLog(client, {
    tableName: 'data_share', recordId: id, action: 'update', actorUserId: req.session.userId, actorRole: req.session.role,
    changedFields: { status: 'approved', mode, days, barangayCode: updated.barangayCode },
  });
  res.json((await describeShares(client, [updated]))[0]);
}));

const noteSchema = z.object({ note: z.string().trim().min(3, 'Give a reason of at least 3 characters').max(1000) });

// Refuse a pending request, or revoke an approved one early. Both need a
// reason, which the requesting office sees.
const DECISIONS = [
  { action: 'refuse', from: 'pending', to: 'refused', wrong: 'Only a pending request can be refused' },
  { action: 'revoke', from: 'approved', to: 'revoked', wrong: 'Only an approved request can be revoked' },
] as const;

for (const step of DECISIONS) {
  adminDataSharesRouter.post(`/:id/${step.action}`, asyncHandler(async (req, res) => {
    const id = req.params.id;
    const parsed = noteSchema.safeParse(req.body ?? {});
    if (!idOk(id) || !parsed.success) {
      sendError(res, 400, 'VALIDATION_ERROR', parsed.success ? 'Invalid request' : parsed.error.issues[0]!.message);
      return;
    }
    const client = getPrismaForRole('admin');
    const share = await client.dataShare.findUnique({ where: { id } });
    if (!share) { sendError(res, 404, 'NOT_FOUND', 'No such request'); return; }
    if (share.status !== step.from) { sendError(res, 409, 'CONFLICT', step.wrong); return; }
    const updated = await client.dataShare.update({
      where: { id },
      data: {
        status: step.to, decidedBy: req.session.userId!, decidedAt: new Date(), decisionNote: parsed.data.note,
        ...(step.to === 'revoked' ? { expiresAt: new Date() } : {}),
      },
    });
    await insertAuditLog(client, {
      tableName: 'data_share', recordId: id, action: 'update', actorUserId: req.session.userId, actorRole: req.session.role,
      changedFields: { status: step.to },
    });
    res.json((await describeShares(client, [updated]))[0]);
  }));
}

// The file the DPO hands over for an approved export. Logged with every
// person in it, so each citizen's access history shows the release.
adminDataSharesRouter.get('/:id/export.csv', asyncHandler(async (req, res) => {
  const id = req.params.id;
  if (!idOk(id)) { sendError(res, 404, 'NOT_FOUND', 'No such request'); return; }
  const client = getPrismaForRole('admin');
  const share = await client.dataShare.findUnique({ where: { id } });
  if (!share || share.mode !== 'export' || stateOf(share) !== 'approved') {
    sendError(res, 409, 'CONFLICT', 'Only an approved export can be downloaded');
    return;
  }
  const { columns, items } = await sharedRecords(client, share, null);
  await insertAuditLog(client, {
    tableName: 'data_share', recordId: id, action: 'read', actorUserId: req.session.userId, actorRole: req.session.role,
    changedFields: { event: 'export_csv', rowCount: items.length, personKeys: items.map((i) => i.personKey).filter((k): k is string => !!k) },
  });
  sendCsv(
    res,
    `data-share-${id.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.csv`,
    ['Name', 'Birthdate', 'Barangay', 'Added', ...columns],
    items.map((i) => [i.name, i.birthdate, i.barangay, i.added, ...i.values]),
  );
}));
