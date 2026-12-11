import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler';
import { sendError } from '../lib/errors';
import { getPrismaForRole } from '../lib/prismaByRole';
import { requireRole } from '../middleware/auth';
import { barangayProfile, listBarangays } from '../services/barangayProfile';

// Barangay profiles (services/barangayProfile.ts). Counts only, no names: open
// to the administrator, the mayor, the DPO and view-only accounts.
export const barangayProfilesRouter = Router();
barangayProfilesRouter.use(requireRole('admin'));

barangayProfilesRouter.get('/', asyncHandler(async (_req, res) => {
  res.json(await listBarangays(getPrismaForRole('admin')));
}));

barangayProfilesRouter.get('/:code', asyncHandler(async (req, res) => {
  const profile = await barangayProfile(getPrismaForRole('admin'), req.params.code!);
  if (!profile) { sendError(res, 404, 'NOT_FOUND', 'No such barangay'); return; }
  res.json(profile);
}));
