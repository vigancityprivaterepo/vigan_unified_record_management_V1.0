import type { PrismaClient } from '@prisma/client';
import { getModuleRecord, type RecordListItem } from './officeRecordList';
import { recordCandidates, type LinkCandidate } from './registryLinking';

// One record's details page: the person, this record, the person's other
// records in the same office, what happened to the record (added,
// corrected, matched, archived, restored, with who and when), and, for a
// record not yet matched to a resident, the residents it may be.
//
// history reads audit_log and staff_account, which the office's own
// database role may not read; the route passes the admin connection for
// that part only, after the office check, and only for this record.

export type RecordHistoryEntry = {
  at: string;
  who: string;
  what: 'added' | 'corrected' | 'matched' | 'archived' | 'restored';
  reason: string | null;
  changes: Array<{ field: string; from: unknown; to: unknown }>;
};

export type RecordDetails = {
  personKey: string | null;
  record: RecordListItem & { isArchived: boolean };
  person: { sex: string | null; street: string | null; civilStatus: string | null } | null;
  others: Array<{ id: string; moduleId: string; moduleName: string; createdAt: string; data: unknown }>;
  history: RecordHistoryEntry[];
  // Only for a record that may still be matched to a resident.
  candidates: LinkCandidate[] | null;
};

const BRIDGE_NAMES: Record<string, string> = { aics_bridge: 'AICS connection' };

export async function recordDetails(
  client: PrismaClient,
  auditClient: PrismaClient,
  module: { id: string; officeId: string; collectPersonInfo: boolean; requiresCitizenLink: boolean },
  recordId: string,
): Promise<RecordDetails | null> {
  const record = await getModuleRecord(client, module.id, recordId);
  if (!record) return null;
  const { personKey, ...shown } = record;

  const [person, others, logs, candidates] = await Promise.all([
    personKey
      ? client.citizen.findUnique({ where: { personKey }, select: { personSex: true, personStreet: true, personCivilStatus: true } })
      : null,
    personKey
      ? client.officeRecord.findMany({
          where: { personKey, isArchived: false, id: { not: recordId }, module: { officeId: module.officeId } },
          select: { id: true, createdAt: true, data: true, module: { select: { id: true, name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 20,
        })
      : [],
    auditClient.auditLog.findMany({
      where: { recordId, tableName: { in: ['OfficeRecord', 'office_record'] }, action: { in: ['insert', 'update', 'delete'] } },
      select: { timestamp: true, action: true, actorUserId: true, actorRole: true, changedFields: true },
      orderBy: { timestamp: 'asc' },
    }),
    !personKey && !record.isArchived && module.collectPersonInfo && !module.requiresCitizenLink && record.unresolvedPerson
      ? recordCandidates(client, module.id, recordId)
      : null,
  ]);

  const staffIds = [...new Set(logs.map((l) => l.actorUserId).filter((x): x is string => !!x))];
  const staff = staffIds.length
    ? await auditClient.staffAccount.findMany({ where: { id: { in: staffIds } }, select: { id: true, fullName: true, username: true } })
    : [];
  const nameOf = new Map(staff.map((s) => [s.id, s.fullName || s.username]));

  const history: RecordHistoryEntry[] = logs.map((l) => {
    const f = (l.changedFields ?? {}) as { event?: string; reason?: string; changes?: Record<string, { from: unknown; to: unknown }> };
    const what: RecordHistoryEntry['what'] = l.action === 'insert' ? 'added'
      : l.action === 'delete' ? 'archived'
      : f.event === 'restore' ? 'restored'
      : f.event === 'registry_link' ? 'matched'
      : 'corrected';
    return {
      at: l.timestamp.toISOString(),
      who: (l.actorUserId && nameOf.get(l.actorUserId)) || BRIDGE_NAMES[l.actorRole ?? ''] || 'System',
      what,
      reason: f.reason ?? null,
      changes: Object.entries(f.changes ?? {}).map(([field, c]) => ({ field, from: c.from, to: c.to })),
    };
  });

  return {
    personKey,
    record: shown,
    person: person ? { sex: person.personSex, street: person.personStreet, civilStatus: person.personCivilStatus } : null,
    others: others.map((o) => ({ id: o.id, moduleId: o.module.id, moduleName: o.module.name, createdAt: o.createdAt.toISOString(), data: o.data })),
    history,
    candidates,
  };
}
