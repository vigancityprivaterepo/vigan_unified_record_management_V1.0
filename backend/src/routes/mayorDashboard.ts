import type { Prisma } from '@prisma/client';
import { Router, type Request } from 'express';
import { asyncHandler } from '../lib/asyncHandler';
import { insertAuditLog } from '../lib/auditLog';
import { sendError } from '../lib/errors';
import { parsePage } from '../lib/pagination';
import { getPrismaForRole } from '../lib/prismaByRole';
import { requireRole } from '../middleware/auth';
import { FAIRNESS_KINDS, fairness, listFairness, listFlagged, maskedDetails, mayorSummary, NEEDS, residentProfile, SECTORS, type FairnessKind, type MayorFilters, type Need, type Sector } from '../services/mayorDashboard';

// The mayor's dashboard (services/mayorDashboard.ts). Open to the mayor and
// the DPO only, read only. Every list, profile and "Show" is written to the
// audit log, so a resident's access history (Privacy) shows each look.
export const mayorDashboardRouter = Router();
mayorDashboardRouter.use(requireRole('mayor', 'dpo'));

const PAGE_SIZE = 25;
const ID = /^[0-9a-f-]{36}$/;

function filters(req: Request): MayorFilters | null {
  const str = (k: string) => (typeof req.query[k] === 'string' && req.query[k] !== '' ? (req.query[k] as string) : undefined);
  const view = str('view') ?? 'overlooked';
  const sector = str('sector');
  const need = str('need');
  if (view !== 'overlooked' && view !== 'flagged') return null;
  if (sector && !(SECTORS as readonly string[]).includes(sector)) return null;
  if (need && !(NEEDS as readonly string[]).includes(need)) return null;
  const q = str('q')?.slice(0, 80);
  return { view, barangayCode: str('barangayCode'), sector: sector as Sector | undefined, need: need as Need | undefined, q };
}

const log = (req: Request, recordId: string | null, changedFields: Prisma.InputJsonObject) =>
  insertAuditLog(getPrismaForRole('admin'), {
    tableName: 'Citizen', recordId, action: 'read', actorUserId: req.session.userId, actorRole: req.session.role, changedFields,
  });

mayorDashboardRouter.get('/', asyncHandler(async (req, res) => {
  const f = filters(req);
  if (!f) { sendError(res, 400, 'VALIDATION_ERROR', 'view must be overlooked or flagged; sector and need must be known values'); return; }
  const page = parsePage(req.query.page);
  const client = getPrismaForRole('admin');
  const [summary, list] = await Promise.all([mayorSummary(client), listFlagged(client, f, { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE })]);
  await log(req, null, { view: 'mayor-dashboard:list', filters: f, rows: list.items.length, personKeys: list.items.map((i) => i.personKey) });
  res.json({ summary, ...list, page, pageSize: PAGE_SIZE });
}));

mayorDashboardRouter.get('/residents/:personKey', asyncHandler(async (req, res) => {
  const key = req.params.personKey!;
  if (!ID.test(key)) { sendError(res, 404, 'NOT_FOUND', 'No such resident'); return; }
  const profile = await residentProfile(getPrismaForRole('admin'), key);
  if (!profile) { sendError(res, 404, 'NOT_FOUND', 'No such resident'); return; }
  await log(req, key, { event: 'mayor-dashboard:profile' });
  res.json(profile);
}));

// The masked details (birthdate, street), one look at a time.
mayorDashboardRouter.get('/residents/:personKey/details', asyncHandler(async (req, res) => {
  const key = req.params.personKey!;
  if (!ID.test(key)) { sendError(res, 404, 'NOT_FOUND', 'No such resident'); return; }
  const details = await maskedDetails(getPrismaForRole('admin'), key);
  if (!details) { sendError(res, 404, 'NOT_FOUND', 'No such resident'); return; }
  await log(req, key, { event: 'mayor-dashboard:show-details', fields: ['birthdate', 'street'] });
  res.json(details);
}));

// Fair share (services/mayorDashboard.ts fairness): the households behind a
// count. Names, so mayor and DPO only, and logged like the list above.
mayorDashboardRouter.get('/fairness/households', asyncHandler(async (req, res) => {
  const kind = req.query.kind;
  if (typeof kind !== 'string' || !(FAIRNESS_KINDS as readonly string[]).includes(kind)) { sendError(res, 400, 'VALIDATION_ERROR', `kind must be one of ${FAIRNESS_KINDS.join(', ')}`); return; }
  const barangayCode = typeof req.query.barangayCode === 'string' && req.query.barangayCode !== '' ? req.query.barangayCode : undefined;
  const page = parsePage(req.query.page);
  const list = await listFairness(getPrismaForRole('admin'), kind as FairnessKind, barangayCode, { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });
  await log(req, null, { view: 'mayor-dashboard:fairness', kind, barangayCode: barangayCode ?? null, rows: list.items.length, personKeys: list.items.map((i) => i.headKey) });
  res.json({ ...list, page, pageSize: PAGE_SIZE });
}));

mayorDashboardRouter.get('/fairness', asyncHandler(async (_req, res) => {
  res.json(await fairness(getPrismaForRole('admin')));
}));
