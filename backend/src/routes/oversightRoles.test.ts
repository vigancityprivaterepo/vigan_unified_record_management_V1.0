import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { prisma } from '../lib/prisma';
import { isPersonal, oversightMay } from '../middleware/auth';
import { loginAgent } from '../testUtils/loginAgent';
import { resetDb } from '../testUtils/resetDb';

// Owner decision 2026-10-20 (RA 10173, need to know): the DPO and the mayor
// see everything, the administrator runs the system without personal
// information, and offices get other offices' data only through the DPO.
describe('DPO, mayor and administrator access', () => {
  const app = createApp();
  beforeEach(resetDb);
  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function farmers() {
    const farmer = await prisma.officeModule.findFirstOrThrow({ where: { slug: 'farmer' } });
    const actor = (await prisma.staffAccount.findFirstOrThrow({ where: { username: 'agri.demo' } })).id;
    const people: Array<{ personKey: string }> = [];
    for (const [lname, brgy] of [['UNO', 'VIG-001'], ['DOS', 'VIG-001'], ['TRES', 'VIG-002']] as const) {
      const c = await prisma.citizen.create({ data: { personLname: lname, personFname: 'FARMER', personBdate: new Date('1970-01-01'), personBrgyCode: brgy } });
      await prisma.officeRecord.create({ data: { moduleId: farmer.id, personKey: c.personKey, data: {}, createdBy: actor, updatedBy: actor } });
      people.push(c);
    }
    const cswd = await prisma.office.findUniqueOrThrow({ where: { slug: 'cswd' } });
    return { farmer, people, cswdId: cswd.id };
  }

  it('lets the mayor read names but not change, export or print', async () => {
    const { people } = await farmers();
    const mayor = await loginAgent(app, 'mayor.demo');
    expect((await mayor.get(`/admin/citizens/${people[0]!.personKey}`)).status).toBe(200);
    expect((await mayor.get('/admin/households')).status).toBe(200);
    expect((await mayor.get('/admin/privacy/requests')).status).toBe(200);
    expect((await mayor.get('/admin/citizens/export.csv')).status).toBe(403);
    expect((await mayor.get('/admin/disaster-lists/print')).status).toBe(403);
    expect((await mayor.post('/admin/privacy/requests').send({ requesterName: 'X', kind: 'access', receivedOn: '2026-10-01' })).status).toBe(403);
    expect((await mayor.patch(`/admin/citizens/${people[0]!.personKey}/government-ids`).send({ sss: '1' })).status).toBe(403);
  });

  it('lets the DPO read, export, answer requests and correct the registry, but not run the system', async () => {
    const { people } = await farmers();
    const dpo = await loginAgent(app, 'dpo.demo');
    expect((await dpo.get(`/admin/citizens/${people[0]!.personKey}`)).status).toBe(200);
    expect((await dpo.get('/admin/citizens/export.csv')).status).toBe(200);
    expect((await dpo.post('/admin/privacy/requests').send({ requesterName: 'Juan', kind: 'access', receivedOn: '2026-10-01' })).status).toBe(201);
    expect((await dpo.post('/admin/offices').send({ name: 'Shadow Office' })).status).toBe(403);
    expect((await dpo.post('/admin/dashboard/widgets').send({ title: 'x' })).status).toBe(403);
    expect((await dpo.post('/admin/staff-accounts').send({ username: 'x.y', fullName: 'X', role: 'admin', password: 'long-enough-password' })).status).toBe(403);
  });

  it('keeps the administrator out of personal information, but not the system or duplicate review', async () => {
    const { people, farmer } = await farmers();
    const admin = await loginAgent(app, 'admin.demo');
    const refused = await admin.get(`/admin/citizens/${people[0]!.personKey}`);
    expect(refused.status).toBe(403);
    expect(refused.body.error.code).toBe('PERSONAL_DATA');
    expect((await admin.get('/admin/households')).status).toBe(403);
    expect((await admin.get('/admin/privacy/requests')).status).toBe(403);
    expect((await admin.get(`/offices/${farmer.officeId}/modules/${farmer.id}/records`)).status).toBe(403);
    expect((await admin.get('/admin/offices')).status).toBe(200);
    expect((await admin.get(`/offices/${farmer.officeId}/modules`)).status).toBe(200);
    expect((await admin.get('/admin/duplicate-review-queue')).status).toBe(200);
    expect((await admin.get('/admin/insights/overview')).status).toBe(200);
  });

  it('lets the DPO and mayor read every office, read only', async () => {
    const { farmer } = await farmers();
    const mayor = await loginAgent(app, 'mayor.demo');
    const list = await mayor.get(`/offices/${farmer.officeId}/modules/${farmer.id}/records`);
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(3);
    expect((await mayor.get(`/offices/${farmer.officeId}/modules/${farmer.id}/records/export.csv`)).status).toBe(403);
    const dpo = await loginAgent(app, 'dpo.demo');
    expect((await dpo.get(`/offices/${farmer.officeId}/modules/${farmer.id}/records/export.csv`)).status).toBe(200);
    expect((await dpo.post(`/offices/${farmer.officeId}/modules/${farmer.id}/records`).field('lname', 'X')).status).toBe(403);
  });

  it('lets the administrator create a DPO or mayor account, switched off until the DPO activates it', async () => {
    const admin = await loginAgent(app, 'admin.demo');
    const created = await admin.post('/admin/staff-accounts').send({ username: 'dpo.two', fullName: 'Second DPO', position: 'Data Protection Officer', role: 'dpo', password: 'long-enough-password' });
    expect(created.status).toBe(201);
    // No password for the administrator, and the account starts off.
    expect(created.body).toMatchObject({ oneTimePassword: null, waitingForDpo: true, account: { isActive: false } });
    const id = created.body.account.id as string;
    try {
      expect((await request(app).post('/auth/login').send({ username: 'dpo.two', password: 'long-enough-password' })).status).toBe(401);
      // Renaming is allowed, the role is not.
      expect((await admin.patch(`/admin/staff-accounts/${id}`).send({ fullName: 'Someone Else', position: 'Alternate DPO' })).status).toBe(200);
      expect((await admin.patch(`/admin/staff-accounts/${id}`).send({ fullName: 'Someone Else', role: 'admin' })).status).toBe(403);
      expect((await admin.delete(`/admin/staff-accounts/${id}`)).status).toBe(403);
      expect((await admin.patch(`/admin/staff-accounts/${id}/reactivate`)).status).toBe(403);
      // No promoting an existing account (the administrator's own included) into DPO.
      const self = await prisma.staffAccount.findFirstOrThrow({ where: { username: 'admin.demo' } });
      expect((await admin.patch(`/admin/staff-accounts/${self.id}`).send({ role: 'dpo' })).status).toBe(400);
      expect((await admin.post(`/admin/notifications/accounts/${id}/activate`)).status).toBe(403);

      // The DPO sees it waiting, switches it on and gets the only working password.
      const dpo = await loginAgent(app, 'dpo.demo');
      expect((await dpo.get('/admin/notifications')).body.accounts.map((a: { id: string }) => a.id)).toContain(id);
      const activated = await dpo.post(`/admin/notifications/accounts/${id}/activate`);
      expect(activated.status).toBe(200);
      const fresh = activated.body.oneTimePassword as string;
      expect((await request(app).post('/auth/login').send({ username: 'dpo.two', password: 'long-enough-password' })).status).toBe(401);
      // The DPO knows that password, so the person replaces it first.
      const firstLogin = await request(app).post('/auth/login').send({ username: 'dpo.two', password: fresh });
      expect(firstLogin.status).toBe(200);
      expect(firstLogin.body.mustChangePassword).toBe(true);
      expect((await dpo.post(`/admin/notifications/accounts/${id}/activate`)).status).toBe(409);
      // Switching it off again stays possible for the administrator.
      expect((await admin.patch(`/admin/staff-accounts/${id}/deactivate`)).status).toBe(200);
      // With no DPO to do it, the administrator switches it back on through a
      // reset: the person must choose a new password, and the mayor is told.
      expect((await admin.patch(`/admin/staff-accounts/${id}/reactivate`)).status).toBe(403);
      expect((await admin.post(`/admin/staff-accounts/${id}/reset-password`).send({ password: 'admin-set-password' })).status).toBe(204);
      const back = await request(app).post('/auth/login').send({ username: 'dpo.two', password: 'admin-set-password' });
      expect(back.status).toBe(200);
      expect(back.body.mustChangePassword).toBe(true);
      const told = (await (await loginAgent(app, 'mayor.demo')).get('/admin/notifications')).body.items;
      expect(told.map((n: { what: string }) => n.what)).toContain('Switched on and reset the password of DPO dpo.two');
    } finally {
      await prisma.staffAccount.delete({ where: { id } });
    }
  });

  it('lets the administrator reset a DPO password, guarded: new password at sign-in, sessions ended, DPOs and mayor told', async () => {
    await prisma.staffAccount.deleteMany({ where: { username: 'dpo.three' } }); // left by an interrupted run
    const admin = await loginAgent(app, 'admin.demo');
    const created = await admin.post('/admin/staff-accounts').send({ username: 'dpo.three', fullName: 'Third DPO', role: 'dpo' });
    const id = created.body.account.id as string;
    try {
      const dpo = await loginAgent(app, 'dpo.demo');
      const { oneTimePassword } = (await dpo.post(`/admin/notifications/accounts/${id}/activate`)).body as { oneTimePassword: string };
      await prisma.staffAccount.update({ where: { id }, data: { mustChangePassword: false } });
      const owner = request.agent(app);
      expect((await owner.post('/auth/login').send({ username: 'dpo.three', password: oneTimePassword })).body.mustChangePassword).toBe(false);
      expect((await owner.get('/admin/notifications')).status).toBe(200);

      expect((await admin.post(`/admin/staff-accounts/${id}/reset-password`).send({ password: 'admin-knows-this' })).status).toBe(204);
      // The session the owner had open ends.
      expect((await owner.get('/admin/notifications')).status).toBe(401);

      // Signing in with the reset password allows nothing but choosing a new one.
      const next = request.agent(app);
      const login = await next.post('/auth/login').send({ username: 'dpo.three', password: 'admin-knows-this' });
      expect(login.body.mustChangePassword).toBe(true);
      expect((await next.get('/auth/me')).body.mustChangePassword).toBe(true);
      const blocked = await next.get('/admin/citizens');
      expect(blocked.status).toBe(403);
      expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
      expect((await next.post('/auth/change-password').send({ currentPassword: 'wrong-password', newPassword: 'mine-alone-now' })).status).toBe(401);
      expect((await next.post('/auth/change-password').send({ currentPassword: 'admin-knows-this', newPassword: 'admin-knows-this' })).status).toBe(400);
      expect((await next.post('/auth/change-password').send({ currentPassword: 'admin-knows-this', newPassword: 'short' })).status).toBe(400);
      expect((await next.post('/auth/change-password').send({ currentPassword: 'admin-knows-this', newPassword: 'mine-alone-now' })).status).toBe(204);
      expect((await next.get('/admin/citizens')).status).toBe(200);
      expect((await request(app).post('/auth/login').send({ username: 'dpo.three', password: 'admin-knows-this' })).status).toBe(401);
      expect((await request(app).post('/auth/login').send({ username: 'dpo.three', password: 'mine-alone-now' })).body.mustChangePassword).toBe(false);

      // Every DPO's bell and the mayor's show the reset; the mayor switches nothing on.
      const isReset = (n: { kinds: string[]; what: string }) => n.kinds.includes('passwordReset') && n.what.includes('dpo.three');
      expect((await dpo.get('/admin/notifications')).body.items.some(isReset)).toBe(true);
      const mayor = await loginAgent(app, 'mayor.demo');
      const mayorBell = await mayor.get('/admin/notifications');
      expect(mayorBell.status).toBe(200);
      expect(mayorBell.body.items.some(isReset)).toBe(true);
      expect(mayorBell.body.accounts).toEqual([]);
      expect((await mayor.post(`/admin/notifications/accounts/${id}/activate`)).status).toBe(403);
      expect((await mayor.post('/admin/notifications/seen')).status).toBe(204);
    } finally {
      await prisma.staffAccount.delete({ where: { id } });
    }
  });

  it('classifies routes the same way the middleware enforces them', () => {
    const id = '00000000-0000-0000-0000-000000000001';
    expect(isPersonal(`/admin/citizens/${id}`)).toBe(true);
    expect(isPersonal(`/admin/dashboard/widgets/${id}/explore/records?label=x`)).toBe(true);
    expect(isPersonal(`/admin/dashboard/widgets/${id}/explore/history`)).toBe(false);
    expect(isPersonal('/admin/program-gaps')).toBe(false);
    expect(isPersonal(`/admin/program-gaps/${id}/people`)).toBe(true);
    expect(oversightMay('mayor', 'GET', '/admin/citizens/export.csv')).toBe(false);
    expect(oversightMay('dpo', 'GET', '/admin/citizens/export.csv')).toBe(true);
    expect(oversightMay('dpo', 'DELETE', `/admin/households/${id}`)).toBe(true);
    expect(oversightMay('dpo', 'POST', '/admin/offices')).toBe(false);
    expect(oversightMay('admin', 'GET', '/admin/citizens')).toBe(false);
  });
});

describe('data sharing between offices, decided by the DPO', () => {
  const app = createApp();
  beforeEach(resetDb);
  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function setup() {
    const farmer = await prisma.officeModule.findFirstOrThrow({ where: { slug: 'farmer' } });
    const actor = (await prisma.staffAccount.findFirstOrThrow({ where: { username: 'agri.demo' } })).id;
    for (const [lname, brgy] of [['UNO', 'VIG-001'], ['DOS', 'VIG-001'], ['TRES', 'VIG-002']] as const) {
      const c = await prisma.citizen.create({ data: { personLname: lname, personFname: 'FARMER', personBdate: new Date('1970-01-01'), personBrgyCode: brgy } });
      await prisma.officeRecord.create({ data: { moduleId: farmer.id, personKey: c.personKey, data: {}, createdBy: actor, updatedBy: actor } });
    }
    const cswd = await prisma.office.findUniqueOrThrow({ where: { slug: 'cswd' } });
    const own = await prisma.officeModule.findFirstOrThrow({ where: { officeId: cswd.id } });
    return { farmer, cswdId: cswd.id, own, base: `/offices/${cswd.id}/data-shares` };
  }

  it('grants time-limited access, narrowed by the DPO, and ends it on revoke', async () => {
    const { farmer, base } = await setup();
    const cswd = await loginAgent(app, 'cswd.demo');
    expect((await cswd.post(base).send({ moduleId: farmer.id, purpose: 'short', mode: 'access' })).status).toBe(400);
    const asked = await cswd.post(base).send({ moduleId: farmer.id, purpose: 'Check farmers who are also solo parents for the livelihood grant', mode: 'access', days: 30 });
    expect(asked.status).toBe(201);
    expect(asked.body).toMatchObject({ state: 'pending', mode: 'access', days: 30, barangay: null });
    const id = asked.body.id as string;
    expect((await cswd.get(`${base}/${id}/records`)).status).toBe(403);

    expect((await (await loginAgent(app, 'admin.demo')).get('/admin/data-shares')).status).toBe(403);
    const mayor = await loginAgent(app, 'mayor.demo');
    expect((await mayor.get('/admin/data-shares')).body).toHaveLength(1);
    expect((await mayor.post(`/admin/data-shares/${id}/approve`).send({})).status).toBe(403);

    const dpo = await loginAgent(app, 'dpo.demo');
    const approved = await dpo.post(`/admin/data-shares/${id}/approve`).send({ barangayCode: 'VIG-001', days: 7, note: 'Barangay I only' });
    expect(approved.status).toBe(200);
    expect(approved.body).toMatchObject({ state: 'approved', days: 7, barangay: { code: 'VIG-001' }, decidedBy: 'DPO Demo' });
    expect((await dpo.post(`/admin/data-shares/${id}/approve`).send({})).status).toBe(409);

    const shared = await cswd.get(`${base}/${id}/records`);
    expect(shared.status).toBe(200);
    expect(shared.body.total).toBe(2);
    expect(shared.body.items.map((i: { name: string }) => i.name).sort()).toEqual(['DOS, FARMER', 'UNO, FARMER']);
    const logged = await prisma.auditLog.findMany({ where: { tableName: 'data_share', action: 'read' } });
    expect(logged).toHaveLength(1);
    expect((logged[0]!.changedFields as { personKeys: string[] }).personKeys).toHaveLength(2);
    expect((await (await loginAgent(app, 'agri.demo')).get(`/offices/${farmer.officeId}/data-shares/${id}/records`)).status).toBe(404);

    expect((await dpo.post(`/admin/data-shares/${id}/revoke`).send({})).status).toBe(400);
    expect((await dpo.post(`/admin/data-shares/${id}/revoke`).send({ note: 'Grant list is done' })).body.state).toBe('revoked');
    expect((await cswd.get(`${base}/${id}/records`)).status).toBe(403);
  });

  it('lets the DPO export an approved export request, and refuses with a reason', async () => {
    const { farmer, own, base } = await setup();
    const cswd = await loginAgent(app, 'cswd.demo');
    expect((await cswd.post(base).send({ moduleId: own.id, purpose: 'Our own program, no request needed', mode: 'export' })).status).toBe(400);
    const one = (await cswd.post(base).send({ moduleId: farmer.id, purpose: 'Joint report to DSWD on farming households', mode: 'export' })).body.id as string;
    const two = (await cswd.post(base).send({ moduleId: farmer.id, purpose: 'Second copy of the same list, just in case', mode: 'export' })).body.id as string;

    const dpo = await loginAgent(app, 'dpo.demo');
    expect((await dpo.get(`/admin/data-shares/${one}/export.csv`)).status).toBe(409);
    await dpo.post(`/admin/data-shares/${one}/approve`).send({});
    const csv = await dpo.get(`/admin/data-shares/${one}/export.csv`);
    expect(csv.status).toBe(200);
    expect(csv.text).toContain('TRES, FARMER');
    expect((await (await loginAgent(app, 'mayor.demo')).get(`/admin/data-shares/${one}/export.csv`)).status).toBe(403);
    expect((await cswd.get(`${base}/${one}/records`)).status).toBe(403);

    expect((await dpo.post(`/admin/data-shares/${two}/refuse`).send({ note: 'Same data as the approved request' })).body.state).toBe('refused');
    const mine = (await cswd.get(base)).body;
    expect(mine.shares.map((s: { state: string }) => s.state).sort()).toEqual(['approved', 'refused']);
    expect(mine.shares.find((s: { id: string }) => s.id === two).decisionNote).toBe('Same data as the approved request');
    expect(mine.programs.some((p: { id: string }) => p.id === own.id)).toBe(false);
  });

  it('lets the office chart a shared program within the approved barangay, without the names', async () => {
    const { farmer, cswdId, own, base } = await setup();
    const cswd = await loginAgent(app, 'cswd.demo');
    const charts = `/offices/${cswdId}/widgets`;
    const recipe = { title: 'Farmers', sourceModuleIds: [own.id, farmer.id], chartType: 'number' };
    expect((await cswd.post(charts).send(recipe)).status).toBe(403);

    const id = (await cswd.post(base).send({ moduleId: farmer.id, purpose: 'Count farmers for the livelihood grant plan', mode: 'access', days: 30 })).body.id as string;
    const dpo = await loginAgent(app, 'dpo.demo');
    await dpo.post(`/admin/data-shares/${id}/approve`).send({ barangayCode: 'VIG-001' });
    expect((await cswd.get(`/offices/${cswdId}/modules/${farmer.id}/fields`)).status).toBe(200);

    const chart = await cswd.post(charts).send(recipe);
    expect(chart.status).toBe(201);
    const farmers = async () => (await cswd.get(`${charts}/${chart.body.id}/data`)).body[0].counts[1];
    expect(await farmers()).toBe(2);
    expect((await cswd.get(`${charts}/${chart.body.id}/explore/records`)).status).toBe(403);

    await dpo.post(`/admin/data-shares/${id}/revoke`).send({ note: 'Plan is done' });
    expect(await farmers()).toBe(0);
    expect((await cswd.get(`/offices/${cswdId}/modules/${farmer.id}/fields`)).status).toBe(404);
  });

  it('treats access past its end date as ended', async () => {
    const { farmer, base } = await setup();
    const cswd = await loginAgent(app, 'cswd.demo');
    const id = (await cswd.post(base).send({ moduleId: farmer.id, purpose: 'Check farmers for the seed distribution', mode: 'access', days: 3 })).body.id as string;
    await (await loginAgent(app, 'dpo.demo')).post(`/admin/data-shares/${id}/approve`).send({});
    await prisma.dataShare.update({ where: { id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await cswd.get(`${base}/${id}/records`)).status).toBe(403);
    expect((await cswd.get(base)).body.shares[0].state).toBe('expired');
  });

  it('needs a signed-in office', async () => {
    const { base } = await setup();
    expect((await request(app).get(base)).status).toBe(401);
  });
});
