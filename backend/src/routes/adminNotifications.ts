import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../lib/asyncHandler';
import { insertAuditLog } from '../lib/auditLog';
import { sendError } from '../lib/errors';
import { getPrismaForRole } from '../lib/prismaByRole';
import { generatePassword, hashPassword } from '../lib/staffAccountCredentials';
import { requireRole } from '../middleware/auth';
import { accessNotifications, markNotificationsSeen } from '../services/accessNotifications';

// The DPO's notifications: who accessed personal data in a way the DPO
// should know about (services/accessNotifications.ts), and DPO or mayor
// accounts waiting to be switched on. The mayor reads the same feed (so an
// administrator's reset of a DPO or mayor password reaches them too) but
// switches nothing on.
export const adminNotificationsRouter = Router();
adminNotificationsRouter.use(requireRole('dpo', 'mayor'));

// DPO and mayor accounts that are switched off: new ones the administrator
// created (they start off, security review 2026-10-21) or ones switched off.
const waitingAccounts = () =>
  getPrismaForRole('admin').staffAccount.findMany({
    where: { role: { in: ['dpo', 'mayor'] }, isActive: false },
    select: { id: true, username: true, fullName: true, position: true, role: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });

adminNotificationsRouter.get('/', asyncHandler(async (req, res) => {
  const [feed, accounts] = await Promise.all([
    accessNotifications(getPrismaForRole('admin'), req.session.userId!),
    req.session.role === 'dpo' ? waitingAccounts() : Promise.resolve([]),
  ]);
  res.json({ ...feed, accounts: accounts.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() })) });
}));

// Opening the panel: everything up to now counts as seen.
adminNotificationsRouter.post('/seen', asyncHandler(async (req, res) => {
  await markNotificationsSeen(getPrismaForRole('admin'), req.session.userId!);
  res.status(204).send();
}));

// Switch a waiting DPO or mayor account on. A new password is made here and
// shown to this DPO only, who hands it to the person: whatever password
// existed before (for instance when the administrator created the account)
// no longer works, and the person replaces this one at their first sign-in.
adminNotificationsRouter.post('/accounts/:id/activate', requireRole('dpo'), asyncHandler(async (req, res) => {
  const id = req.params.id;
  if (!id || !z.string().uuid().safeParse(id).success) { sendError(res, 404, 'NOT_FOUND', 'No such account'); return; }
  const client = getPrismaForRole('admin');
  const target = await client.staffAccount.findUnique({ where: { id }, select: { role: true, isActive: true, username: true } });
  if (!target || (target.role !== 'dpo' && target.role !== 'mayor')) { sendError(res, 404, 'NOT_FOUND', 'No such account'); return; }
  if (target.isActive) { sendError(res, 409, 'CONFLICT', 'This account is already switched on'); return; }
  const password = generatePassword();
  await client.staffAccount.update({ where: { id }, data: { isActive: true, passwordHash: await hashPassword(password), mustChangePassword: true }, select: { id: true } });
  await insertAuditLog(client, {
    tableName: 'staff_account', recordId: id, action: 'update', actorUserId: req.session.userId, actorRole: req.session.role,
    changedFields: { isActive: true, passwordReset: true, activatedByDpo: true, username: target.username },
  });
  res.json({ oneTimePassword: password });
}));
