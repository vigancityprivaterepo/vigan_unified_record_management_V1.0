import type { Prisma } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { insertAuditLog } from '../lib/auditLog';
import { prisma } from '../lib/prisma';
import { loginAgent } from '../testUtils/loginAgent';
import { resetDb } from '../testUtils/resetDb';

// A weekday at 10 AM Manila (02:00 UTC), so "after hours" stays out of it.
const DAYTIME = (() => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); // this week's Monday
  d.setUTCHours(2, 0, 0, 0);
  if (d > new Date()) d.setUTCDate(d.getUTCDate() - 7);
  return d;
})();

describe('DPO notifications (/admin/notifications)', () => {
  const app = createApp();
  beforeEach(async () => {
    await resetDb();
    // Unread counts start from "never opened" in every test, reruns included.
    await prisma.staffAccount.updateMany({ data: { notificationsSeenAt: null } });
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  const account = (username: string) => prisma.staffAccount.findUniqueOrThrow({ where: { username }, select: { id: true, role: true } });
  async function logRead(username: string, changedFields: Prisma.InputJsonObject, at = DAYTIME, tableName = 'Citizen') {
    const a = await account(username);
    await insertAuditLog(prisma, { tableName, recordId: null, action: 'read', actorUserId: a.id, actorRole: a.role, changedFields });
    await prisma.auditLog.updateMany({ where: { actorUserId: a.id, timestamp: { gt: new Date(Date.now() - 60_000) } }, data: { timestamp: at } });
  }

  it('tells the DPO about exports and shown details by others, and counts what is unread', async () => {
    await logRead('cswd.demo', { event: 'printed' }, DAYTIME, 'office_record');
    await logRead('mayor.demo', { event: 'mayor-dashboard:show-details' });
    await logRead('mayor.demo', { event: 'mayor-dashboard:profile' }); // routine: daytime, one person
    await logRead('dpo.demo', { event: 'export_csv', kind: 'masterlist' }); // the DPO's own

    const dpo = await loginAgent(app, 'dpo.demo');
    const res = await dpo.get('/admin/notifications');
    expect(res.status).toBe(200);
    expect(res.body.unread).toBe(2);
    expect(res.body.items.map((i: { what: string; kinds: string[] }) => [i.what, i.kinds])).toEqual(expect.arrayContaining([
      ['Printed an office record', ['export']],
      ['Showed a resident’s birthdate and street in Who needs help', ['shown']],
    ]));
    expect(res.body.items).toHaveLength(2);

    expect((await dpo.post('/admin/notifications/seen')).status).toBe(204);
    expect((await dpo.get('/admin/notifications')).body.unread).toBe(0);
  });

  it('flags a look after hours and a large list', async () => {
    const saturdayNight = new Date(DAYTIME);
    saturdayNight.setUTCDate(saturdayNight.getUTCDate() - 2);
    saturdayNight.setUTCHours(13, 0, 0, 0); // Saturday 9 PM Manila
    await logRead('cswd.demo', { event: 'profile_view' }, saturdayNight);
    await logRead('mayor.demo', { view: 'assistance:list', rows: 150 });
    const items = (await (await loginAgent(app, 'dpo.demo')).get('/admin/notifications')).body.items;
    expect(items.map((i: { what: string; kinds: string[] }) => [i.what, i.kinds])).toEqual(expect.arrayContaining([
      ['Opened a citizen profile', ['afterHours']],
      ['Opened the Assistance list', ['large']],
    ]));
  });

  it('is for the DPO and the mayor only', async () => {
    for (const u of ['admin.demo', 'cswd.demo']) {
      expect((await (await loginAgent(app, u)).get('/admin/notifications')).status).toBe(403);
    }
    expect((await (await loginAgent(app, 'mayor.demo')).get('/admin/notifications')).status).toBe(200);
  });
});
