import type { DataShare, Prisma, PrismaClient } from '@prisma/client';

// Data sharing between offices (RA 10173), decided by the DPO. See the
// data_share model in schema.prisma for the lifecycle. "expired" is not
// stored: an approved access share past its expires_at reads as expired.

export type ShareMode = 'export' | 'access';
export type ShareState = 'pending' | 'approved' | 'refused' | 'revoked' | 'expired';

export type DataShareView = {
  id: string;
  requestingOffice: { id: string; name: string };
  program: { id: string; name: string; office: { id: string; name: string } };
  barangay: { code: string; name: string } | null;
  purpose: string;
  mode: ShareMode;
  days: number;
  state: ShareState;
  requestedBy: string | null;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  expiresAt: string | null;
};

export function stateOf(s: Pick<DataShare, 'status' | 'mode' | 'expiresAt'>, now = new Date()): ShareState {
  if (s.status === 'approved' && s.mode === 'access' && s.expiresAt && s.expiresAt <= now) return 'expired';
  return s.status as ShareState;
}

// An office may read the shared records only while an access share is
// approved and not past its end date.
export const isOpen = (s: Pick<DataShare, 'status' | 'mode' | 'expiresAt'>) => s.mode === 'access' && stateOf(s) === 'approved';

// people: name who requested and decided. Off for office sessions: the
// office_staff database role cannot read staff_account.
export async function describeShares(client: PrismaClient, rows: DataShare[], people = true): Promise<DataShareView[]> {
  const officeIds = [...new Set(rows.map((r) => r.requestingOfficeId))];
  const moduleIds = [...new Set(rows.map((r) => r.moduleId))];
  const staffIds = [...new Set(rows.flatMap((r) => [r.requestedBy, r.decidedBy]).filter((x): x is string => !!x))];
  const codes = [...new Set(rows.map((r) => r.barangayCode).filter((x): x is string => !!x))];
  const [offices, modules, staff, barangays] = await Promise.all([
    client.office.findMany({ where: { id: { in: officeIds } }, select: { id: true, name: true } }),
    client.officeModule.findMany({ where: { id: { in: moduleIds } }, select: { id: true, name: true, office: { select: { id: true, name: true } } } }),
    people ? client.staffAccount.findMany({ where: { id: { in: staffIds } }, select: { id: true, fullName: true, username: true } }) : Promise.resolve([]),
    client.barangay.findMany({ where: { code: { in: codes } }, select: { code: true, name: true } }),
  ]);
  const office = new Map(offices.map((o) => [o.id, o]));
  const module = new Map(modules.map((m) => [m.id, m]));
  const who = new Map(staff.map((s) => [s.id, s.fullName || s.username]));
  const brgy = new Map(barangays.map((b) => [b.code, b]));
  return rows.map((r) => {
    const m = module.get(r.moduleId);
    return {
      id: r.id,
      requestingOffice: office.get(r.requestingOfficeId) ?? { id: r.requestingOfficeId, name: 'Removed office' },
      program: m ? { id: m.id, name: m.name, office: m.office } : { id: r.moduleId, name: 'Removed program', office: { id: '', name: '' } },
      barangay: r.barangayCode ? brgy.get(r.barangayCode) ?? { code: r.barangayCode, name: r.barangayCode } : null,
      purpose: r.purpose,
      mode: r.mode as ShareMode,
      days: r.days,
      state: stateOf(r),
      requestedBy: who.get(r.requestedBy) ?? null,
      requestedAt: r.createdAt.toISOString(),
      decidedBy: r.decidedBy ? who.get(r.decidedBy) ?? null : null,
      decidedAt: r.decidedAt?.toISOString() ?? null,
      decisionNote: r.decisionNote,
      expiresAt: r.expiresAt?.toISOString() ?? null,
    };
  });
}

export type SharedRecord = {
  id: string;
  personKey: string | null;
  name: string;
  birthdate: string | null;
  barangay: string | null;
  added: string;
  values: Array<string | null>;
};

// The shared program's records: its own form fields as columns (files left
// out), narrowed to the approved barangay when there is one.
export async function sharedRecords(
  client: PrismaClient,
  share: Pick<DataShare, 'moduleId' | 'barangayCode'>,
  page: { limit: number; offset: number } | null,
): Promise<{ columns: string[]; total: number; items: SharedRecord[] }> {
  const where: Prisma.OfficeRecordWhereInput = {
    moduleId: share.moduleId,
    isArchived: false,
    ...(share.barangayCode ? { citizen: { personBrgyCode: share.barangayCode } } : {}),
  };
  const [fields, total, rows] = await Promise.all([
    client.officeFormField.findMany({ where: { moduleId: share.moduleId, fieldType: { not: 'FILE' } }, select: { key: true, label: true }, orderBy: { sortOrder: 'asc' } }),
    client.officeRecord.count({ where }),
    client.officeRecord.findMany({
      where,
      select: {
        id: true, personKey: true, data: true, unresolvedPerson: true, createdAt: true,
        citizen: { select: { personLname: true, personFname: true, personMname: true, personBdate: true, barangay: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'asc' },
      ...(page ? { take: page.limit, skip: page.offset } : {}),
    }),
  ]);
  const items = rows.map((r) => {
    const u = (r.unresolvedPerson ?? {}) as { lname?: string; fname?: string; mname?: string; bdate?: string };
    const c = r.citizen;
    const data = (r.data ?? {}) as Record<string, unknown>;
    const last = c?.personLname ?? u.lname ?? '';
    const first = [c?.personFname ?? u.fname, c?.personMname ?? u.mname].filter(Boolean).join(' ');
    return {
      id: r.id,
      personKey: r.personKey,
      name: [last, first].filter(Boolean).join(', '),
      birthdate: c?.personBdate?.toISOString().slice(0, 10) ?? u.bdate?.slice(0, 10) ?? null,
      barangay: c?.barangay?.name ?? null,
      added: r.createdAt.toISOString().slice(0, 10),
      values: fields.map((f) => {
        const v = data[f.key];
        if (v == null || v === '') return null;
        return Array.isArray(v) ? v.join('; ') : String(v);
      }),
    };
  });
  return { columns: fields.map((f) => f.label), total, items };
}

// Programs another office has shared with this office for reading in the
// system, while the access lasts: moduleId -> the approved barangay (null =
// all barangays). Used for the office's charts as well as its shared lists.
export async function activeAccessShares(client: PrismaClient, officeId: string): Promise<Map<string, string | null>> {
  const rows = await client.dataShare.findMany({
    where: { requestingOfficeId: officeId, status: 'approved', mode: 'access', expiresAt: { gt: new Date() } },
    select: { moduleId: true, barangayCode: true },
  });
  const out = new Map<string, string | null>();
  for (const r of rows) {
    // Two open shares of one program: the wider one (all barangays) wins.
    if (!out.has(r.moduleId) || r.barangayCode === null) out.set(r.moduleId, r.barangayCode);
  }
  return out;
}
