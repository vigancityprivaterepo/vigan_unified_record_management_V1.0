import { Prisma, type PrismaClient } from '@prisma/client';
import { DELETED_USERNAME, EXPORT_WHERE, exportWhat, ROWS, who } from './privacy';

// The DPO's notifications (owner, 2026-10-21): who accessed personal data in
// a way the DPO should know about, read straight from the audit log. Not
// every look (an office opening its own list is routine and would bury the
// rest), only these, by anyone but the DPO reading them:
//   export     a file or printout of people (exports, prints)
//   shared     records opened through Data sharing
//   shown      hidden details shown in Who needs help
//   afterHours any look at personal data before 7 AM, after 7 PM or on a
//              weekend, Manila time
//   large      one list of LARGE_LIST people or more
//   passwordReset  an administrator reset a DPO or mayor password (and
//              switched it on, if it was off)
//              (owner, 2026-10-22); the mayor sees this feed too
// The last 30 days are kept in the feed; the Privacy page has the full log.

export const LARGE_LIST = 100;
export const KINDS = ['export', 'shared', 'shown', 'afterHours', 'large', 'passwordReset'] as const;
export type NotificationKind = (typeof KINDS)[number];

export type AccessNotification = {
  id: string;
  at: string;
  who: string;
  office: string | null;
  role: string | null;
  what: string;
  rows: number | null;
  kinds: NotificationKind[];
  unread: boolean;
};

const MANILA = Prisma.sql`(a.timestamp AT TIME ZONE 'Asia/Manila')`;
const IS_EXPORT = Prisma.sql`(${EXPORT_WHERE} OR COALESCE(a.changed_fields->>'event' = 'printed', false))`;
const IS_SHARED = Prisma.sql`(a.table_name = 'data_share')`;
const IS_SHOWN = Prisma.sql`COALESCE(a.changed_fields->>'event' = 'mayor-dashboard:show-details', false)`;
const IS_AFTER_HOURS = Prisma.sql`(extract(isodow FROM ${MANILA}) >= 6 OR extract(hour FROM ${MANILA}) < 7 OR extract(hour FROM ${MANILA}) >= 19)`;
const IS_LARGE = Prisma.sql`COALESCE(${ROWS} >= ${LARGE_LIST}, false)`;
// An administrator reset a DPO or mayor password (routes/adminUsers.ts).
const IS_RESET = Prisma.sql`(a.table_name = 'staff_account' AND COALESCE(a.changed_fields->>'oversightResetByAdmin' = 'true', false))`;
// What reaches the bell: the access events above, plus those resets.
const SHOWN = Prisma.sql`((a.action = 'read' AND a.table_name <> 'staff_account'
      AND (${IS_EXPORT} OR ${IS_SHARED} OR ${IS_SHOWN} OR ${IS_AFTER_HOURS} OR ${IS_LARGE})) OR ${IS_RESET})`;

type Row = {
  id: string; at: Date; full_name: string | null; username: string | null; deleted_username: string | null; office: string | null; actor_role: string | null;
  table_name: string; changed_fields: Record<string, unknown> | null; rule_name: string | null; rows: number | null;
  is_export: boolean; is_shared: boolean; is_shown: boolean; after_hours: boolean; large: boolean; is_reset: boolean;
};

const ROLE_LABEL: Record<string, string> = { admin: 'Administrator', office_staff: 'Office staff', viewer: 'City official', dpo: 'DPO', mayor: 'City Mayor' };

const LIST_LABEL: Record<string, string> = {
  'assistance:list': 'the Assistance list',
  'business-renewals:list': 'the Business renewals list',
  'disaster-list:people': 'a Disaster list',
  'mayor-dashboard:list': 'the Who needs help list',
  people: 'a Program gaps list',
};

// One line for what happened, e.g. "Exported the citizen masterlist".
function describe(r: Row): string {
  const f = r.changed_fields ?? {};
  const view = typeof f.view === 'string' ? f.view : '';
  const event = typeof f.event === 'string' ? f.event : '';
  if (r.is_reset) return `${f.isActive === true ? 'Switched on and reset the password of' : 'Reset the password of'} ${f.role === 'mayor' ? 'City Mayor' : 'DPO'} ${typeof f.username === 'string' ? f.username : 'account'}`;
  if (r.is_export) return event === 'printed' ? 'Printed an office record' : exportWhat(f, r.rule_name);
  if (r.is_shared) return 'Opened records shared through Data sharing';
  if (r.is_shown) return 'Showed a resident’s birthdate and street in Who needs help';
  if (event === 'mayor-dashboard:profile') return 'Opened a resident in Who needs help';
  if (event === 'profile_view') return 'Opened a citizen profile';
  if (event === 'household_view') return 'Opened a household';
  if (event === 'document_view') return 'Opened an uploaded document';
  if (r.table_name === 'program_gap_rule') return `Opened Program gaps: ${r.rule_name ?? 'a rule'}`;
  if (LIST_LABEL[view]) return `Opened ${LIST_LABEL[view]}`;
  if (r.table_name === 'OfficeRecord' || r.table_name === 'office_record') return 'Viewed office records';
  return 'Viewed personal data';
}

export async function accessNotifications(client: PrismaClient, me: string, limit = 50): Promise<{ unread: number; items: AccessNotification[] }> {
  const seenAt = (await client.staffAccount.findUnique({ where: { id: me }, select: { notificationsSeenAt: true } }))?.notificationsSeenAt ?? null;
  const base = Prisma.sql`
    FROM audit_log a
    WHERE ${SHOWN}
      AND a.actor_user_id IS DISTINCT FROM ${me}::uuid
      AND a.timestamp >= now() - interval '30 days'`;
  const [rows, count] = await Promise.all([
    client.$queryRaw<Row[]>(Prisma.sql`
      SELECT a.id, a.timestamp AS at, s.full_name, s.username, ${DELETED_USERNAME} AS deleted_username, o.name AS office, a.actor_role,
        a.table_name, a.changed_fields, g.name AS rule_name, ${ROWS} AS rows,
        ${IS_EXPORT} AS is_export, ${IS_SHARED} AS is_shared, ${IS_SHOWN} AS is_shown, ${IS_AFTER_HOURS} AS after_hours, ${IS_LARGE} AS large, ${IS_RESET} AS is_reset
      FROM audit_log a
      LEFT JOIN staff_account s ON s.id = a.actor_user_id
      LEFT JOIN office o ON o.id = s.office_id
      LEFT JOIN program_gap_rule g ON a.table_name = 'program_gap_rule' AND g.id = a.record_id
      WHERE ${SHOWN}
        AND a.actor_user_id IS DISTINCT FROM ${me}::uuid
        AND a.timestamp >= now() - interval '30 days'
      ORDER BY a.timestamp DESC
      LIMIT ${limit}`),
    client.$queryRaw<Array<{ n: number }>>(Prisma.sql`SELECT COUNT(*)::int AS n ${base} ${seenAt ? Prisma.sql`AND a.timestamp > ${seenAt}` : Prisma.empty}`),
  ]);
  return {
    unread: count[0]?.n ?? 0,
    items: rows.map((r) => ({
      id: r.id,
      at: r.at.toISOString(),
      who: who(r),
      office: r.office,
      role: r.actor_role ? ROLE_LABEL[r.actor_role] ?? r.actor_role : null,
      what: describe(r),
      rows: r.rows,
      kinds: r.is_reset ? ['passwordReset'] : KINDS.filter((k) => (k === 'export' ? r.is_export : k === 'shared' ? r.is_shared : k === 'shown' ? r.is_shown : k === 'afterHours' ? r.after_hours : k === 'large' && r.large)),
      unread: !seenAt || r.at > seenAt,
    })),
  };
}

export async function markNotificationsSeen(client: PrismaClient, me: string): Promise<void> {
  await client.staffAccount.update({ where: { id: me }, data: { notificationsSeenAt: new Date() }, select: { id: true } });
}
