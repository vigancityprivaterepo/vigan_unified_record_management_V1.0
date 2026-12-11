import type { RequestHandler } from 'express';
import type { StaffRole } from '@prisma/client';
import { sendError } from '../lib/errors';

export const requireAuth: RequestHandler = (req, res, next) => {
  if (!req.session.userId) {
    sendError(res, 401, 'UNAUTHENTICATED', 'Login required');
    return;
  }
  next();
};

const ID = '[0-9a-f-]{36}';
const pathOf = (url: string) => (url.split('?')[0] ?? '').replace(/\/+$/, '');

// What a 'viewer' account (councilors and other officials) may open: the
// city-wide pages that show counts and charts. Everything else is refused,
// in particular anything that lists people (citizens, households, the names
// behind a program gap or a chart, exports) and every change. Adding a page
// for officials means adding its route here, on purpose.
const VIEWER_CAN_READ: RegExp[] = [
  /^\/admin\/dashboard\/summary$/,
  /^\/admin\/insights\/(summary|sankey|barangay-ranking|trend|office-breakdown|questions|attention|overview)$/,
  /^\/admin\/dashboard\/widgets$/,
  new RegExp(`^/admin/dashboard/widgets/${ID}/(data|explore/history|explore/profile)$`),
  /^\/admin\/offices$/,
  new RegExp(`^/admin/offices/${ID}/modules$`),
  /^\/admin\/program-gaps$/,
  /^\/admin\/assistance$/,
  /^\/admin\/barangay-profiles(\/[^/]+)?$/,
];

export function viewerMayRead(method: string, url: string): boolean {
  return method === 'GET' && VIEWER_CAN_READ.some((re) => re.test(pathOf(url)));
}

// Routes that show or change personal information: names, records, the
// people behind a count, exports and prints of them, and the privacy tools.
// Owner decision 2026-10-20 (RA 10173, need to know): the administrator runs
// the system but does not see these; the DPO and the mayor do. Duplicate
// review stays with the administrator on purpose (merging two records cannot
// be judged without seeing both), and every look there is logged.
const PERSONAL: RegExp[] = [
  /^\/admin\/(citizens|households)(\/|$)/,
  /^\/admin\/privacy(\/|$)/,
  /^\/admin\/data-shares(\/|$)/,
  /^\/admin\/mayor-dashboard(\/|$)/,
  /^\/admin\/program-gaps\/[^/]+\/(people|print)/,
  /^\/admin\/disaster-lists\/(people|print)/,
  /^\/admin\/(business-renewals|assistance)\/list/,
  /^\/admin\/dashboard\/widgets\/[^/]+\/explore\/records/,
  /^\/admin\/insights\/citizens$/,
  /^\/offices\/[^/]+\/citizen-search$/,
  // Not import: an office may hand the administrator a file to bulk import
  // into its program. The administrator holds that file already; the saved
  // records stay closed to them.
  /^\/offices\/[^/]+\/modules\/[^/]+\/(records|registry-links)(\/|$)/,
  /^\/offices\/[^/]+\/program-gaps\/[^/]+\/(people|print)/,
  /^\/offices\/[^/]+\/disaster-lists\/(people|print|relief$)/,
  /^\/offices\/[^/]+\/business-renewals\/list/,
  /^\/offices\/[^/]+\/widgets\/[^/]+\/explore\/records/,
  /^\/offices\/[^/]+\/data-shares(\/|$)/,
  // An office's own files: scanned letters and reports can name anyone.
  /^\/offices\/[^/]+\/(files|folders)(\/|$)/,
];
export const isPersonal = (url: string) => PERSONAL.some((re) => re.test(pathOf(url)));

// Files and printouts of people: the mayor reads on screen only.
const isExport = (url: string) => /(\.csv|\/print)$/.test(pathOf(url));

// The changes the DPO makes: answering data requests, deciding data
// sharing, and the registry corrections those requests lead to (a
// citizen's government IDs, household membership and profile), which the
// administrator used to make and can no longer see. Office records stay
// with their offices. The mayor changes nothing.
const DPO_WRITES: RegExp[] = [
  /^\/admin\/privacy\/requests(\/[^/]+)?$/,
  new RegExp(`^/admin/data-shares/${ID}/(approve|refuse|revoke)$`),
  new RegExp(`^/admin/citizens/${ID}/government-ids$`),
  // Certificates and IDs: offices no longer print personal information.
  new RegExp(`^/offices/[^/]+/modules/[^/]+/records/${ID}/print$`),
  /^\/admin\/households(\/[^/]+(\/profile|\/members(\/[^/]+)?)?)?$/,
];

export function oversightMay(role: StaffRole, method: string, url: string): boolean {
  if (role !== 'dpo' && role !== 'mayor') return false;
  if (method === 'GET') return role === 'dpo' || !isExport(url);
  return role === 'dpo' && DPO_WRITES.some((re) => re.test(pathOf(url)));
}

const PERSONAL_MESSAGE = 'Personal information is open to the Data Protection Officer and the mayor only';

export function requireRole(...roles: StaffRole[]): RequestHandler {
  return (req, res, next) => {
    if (!req.session.userId) {
      sendError(res, 401, 'UNAUTHENTICATED', 'Login required');
      return;
    }
    const role = req.session.role;
    if (role === 'viewer' && roles.includes('admin') && viewerMayRead(req.method, req.originalUrl)) {
      next();
      return;
    }
    // DPO and mayor reach every admin page, read-only (see oversightMay).
    if ((role === 'dpo' || role === 'mayor') && roles.includes('admin') && !roles.includes(role)) {
      if (oversightMay(role, req.method, req.originalUrl)) next();
      else sendError(res, 403, 'FORBIDDEN', role === 'mayor' ? 'The mayor account can read but not change, export or print' : 'The DPO account does not change records');
      return;
    }
    if (!role || !roles.includes(role)) {
      sendError(res, 403, 'FORBIDDEN', 'Insufficient role for this action');
      return;
    }
    if (role === 'admin' && isPersonal(req.originalUrl)) {
      sendError(res, 403, 'PERSONAL_DATA', PERSONAL_MESSAGE);
      return;
    }
    next();
  };
}

// Every office (CSWD/Agriculture/Civil Registry included, as of the
// offices-as-modules unification) shares one Postgres role (office_staff)
// instead of one role each, so isolation between offices isn't enforced at
// the DB grant level -- this middleware is what actually enforces it: an
// office_staff session can only reach routes whose :officeId param matches
// the office it was logged into. The administrator reaches every office's
// setup but not its records; the DPO and the mayor read every office.
export const requireOfficeAccess: RequestHandler = (req, res, next) => {
  if (!req.session.userId) {
    sendError(res, 401, 'UNAUTHENTICATED', 'Login required');
    return;
  }
  const role = req.session.role;
  if (role === 'admin') {
    if (isPersonal(req.originalUrl)) sendError(res, 403, 'PERSONAL_DATA', PERSONAL_MESSAGE);
    else next();
    return;
  }
  if (role === 'dpo' || role === 'mayor') {
    if (oversightMay(role, req.method, req.originalUrl)) next();
    else sendError(res, 403, 'FORBIDDEN', 'Read only');
    return;
  }
  if (role === 'office_staff' && req.session.officeId === req.params.officeId) {
    // Owner decisions 2026-10-20/21: offices see their records on screen
    // but neither download nor print personal information (lists, call
    // sheets, certificates, IDs), or the DPO's data sharing could be
    // bypassed by a file or a printout. Only the DPO exports and prints
    // people. Counts-only reports stay (their paths are not personal).
    if (isPersonal(req.originalUrl) && /(\.csv|\/print)$/.test(pathOf(req.originalUrl))) {
      sendError(res, 403, 'EXPORT_DPO_ONLY', 'Personal information is exported and printed by the Data Protection Officer. Ask through Data sharing.');
      return;
    }
    next();
    return;
  }
  sendError(res, 403, 'FORBIDDEN', 'Insufficient role for this action');
};
