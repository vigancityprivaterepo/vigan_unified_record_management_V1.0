import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { prisma } from '../lib/prisma';
import { loginAgent } from '../testUtils/loginAgent';
import { resetDb } from '../testUtils/resetDb';

const actor = '00000000-0000-0000-0000-000000000000';

describe("mayor's dashboard (/admin/mayor-dashboard)", () => {
  const app = createApp();
  let officeId = '';
  let aidId = '';

  beforeAll(async () => {
    officeId = (await prisma.office.create({ data: { name: 'Mayor Test Office', slug: `mayor_test_${Date.now()}` } })).id;
    aidId = (await prisma.officeModule.create({ data: { officeId, name: 'Cash Aid (mayor test)', slug: 'cash_aid_mayor', givesAssistance: true } })).id;
  });
  beforeEach(resetDb);
  afterAll(async () => {
    await prisma.officeRecord.deleteMany({ where: { moduleId: aidId } });
    await prisma.officeModule.deleteMany({ where: { officeId } });
    await prisma.office.delete({ where: { id: officeId } });
    await prisma.$disconnect();
  });

  // A PWD head of household aged 70 with no electricity: 2 sectors (senior
  // by age, PWD) + poor living conditions = 4 need points.
  async function setup() {
    const pwd = await prisma.officeModule.findFirstOrThrow({ where: { slug: 'pwd' } });
    const brgy = (await prisma.barangay.findFirstOrThrow({ orderBy: { code: 'asc' } })).code;
    const lola = await prisma.citizen.create({ data: { personLname: 'NEEDY', personFname: 'LOLA', personBdate: new Date('1950-03-01'), personStreet: 'Calle Crisologo', personBrgyCode: brgy, personIsHead: true } });
    await prisma.officeRecord.create({ data: { moduleId: pwd.id, personKey: lola.personKey, data: {}, createdBy: actor, updatedBy: actor } });
    await prisma.householdProfile.create({ data: { headPersonKey: lola.personKey, electricity: 'no' } });
    // Senior by age only: 1 point, not flagged.
    await prisma.citizen.create({ data: { personLname: 'FINE', personFname: 'LOLO', personBdate: new Date('1955-01-01'), personBrgyCode: brgy } });
    return { lola };
  }

  it('lists overlooked residents for the mayor, with the reasons, and logs each look', async () => {
    const { lola } = await setup();
    const mayor = await loginAgent(app, 'mayor.demo');
    const res = await mayor.get('/admin/mayor-dashboard');
    expect(res.status).toBe(200);
    expect(res.body.summary).toMatchObject({ flagged: 1, overlooked: 1, neverAssisted: 1 });
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({ personKey: lola.personKey, name: 'LOLA NEEDY', sectors: ['senior', 'pwd'], needs: ['sector', 'living'], urgency: 7, lastAssisted: null });

    const profile = await mayor.get(`/admin/mayor-dashboard/residents/${lola.personKey}`);
    expect(profile.status).toBe(200);
    expect(profile.body.has).toEqual({ birthdate: true, street: true });
    expect(JSON.stringify(profile.body)).not.toContain('Crisologo');
    expect(profile.body.why.join(' ')).toContain('never received assistance');

    const details = await mayor.get(`/admin/mayor-dashboard/residents/${lola.personKey}/details`);
    expect(details.body).toEqual({ birthdate: '1950-03-01', street: 'Calle Crisologo' });
    const logged = await prisma.auditLog.findMany({ where: { tableName: 'Citizen', recordId: lola.personKey, action: 'read' } });
    expect(logged.map((l) => (l.changedFields as { event: string }).event).sort()).toEqual(['mayor-dashboard:profile', 'mayor-dashboard:show-details']);
  });

  it('drops a household helped in the last 12 months from Overlooked, but keeps it flagged', async () => {
    const { lola } = await setup();
    await prisma.officeRecord.create({ data: { moduleId: aidId, personKey: lola.personKey, data: {}, createdBy: actor, updatedBy: actor } });
    const mayor = await loginAgent(app, 'mayor.demo');
    expect((await mayor.get('/admin/mayor-dashboard')).body.items).toHaveLength(0);
    const flagged = (await mayor.get('/admin/mayor-dashboard?view=flagged')).body;
    expect(flagged.items[0]).toMatchObject({ personKey: lola.personKey, releases12m: 1 });
    expect((await mayor.get('/admin/mayor-dashboard?view=flagged&sector=solo_parent')).body.items).toHaveLength(0);
    expect((await mayor.get('/admin/mayor-dashboard?view=flagged&q=lola')).body.total).toBe(1);
  });

  it('sets needy households with no help beside households helped many times that are not flagged', async () => {
    const { lola } = await setup();
    const brgy = (await prisma.barangay.findFirstOrThrow({ orderBy: { code: 'asc' } })).code;
    // Helped 4 times in the last 12 months, no need on record.
    const often = await prisma.citizen.create({ data: { personLname: 'OFTEN', personFname: 'ROSA', personBdate: new Date('1990-01-01'), personBrgyCode: brgy, personIsHead: true } });
    await prisma.citizen.create({ data: { personLname: 'OFTEN', personFname: 'BEN', personBdate: new Date('2015-01-01'), personBrgyCode: brgy, personParentKey: often.personKey } });
    for (let i = 0; i < 4; i++) await prisma.officeRecord.create({ data: { moduleId: aidId, personKey: often.personKey, data: {}, createdBy: actor, updatedBy: actor } });

    const mayor = await loginAgent(app, 'mayor.demo');
    const fair = (await mayor.get('/admin/mayor-dashboard/fairness')).body;
    expect(fair.totals).toMatchObject({ needy: 1, needyNoHelp: 1, helpedMany: 1, helpedManyNotNeedy: 1 });
    expect(fair.byBarangay.find((b: { code: string }) => b.code === brgy)).toMatchObject({ needyNoHelp: 1, helpedManyNotNeedy: 1 });

    const needy = (await mayor.get('/admin/mayor-dashboard/fairness/households?kind=needy_no_help')).body;
    expect(needy.items).toEqual([expect.objectContaining({ headKey: lola.personKey, head: 'LOLA NEEDY', releases12m: 0, lastAssisted: null })]);
    const helped = (await mayor.get(`/admin/mayor-dashboard/fairness/households?kind=helped_not_needy&barangayCode=${brgy}`)).body;
    expect(helped.items).toEqual([expect.objectContaining({ headKey: often.personKey, head: 'ROSA OFTEN', members: 2, releases12m: 4 })]);
    expect((await mayor.get('/admin/mayor-dashboard/fairness/households?kind=everyone')).status).toBe(400);
    const logged = await prisma.auditLog.findMany({ where: { tableName: 'Citizen', action: 'read', actorRole: 'mayor' } });
    expect(logged.filter((l) => (l.changedFields as { view?: string }).view === 'mayor-dashboard:fairness')).toHaveLength(2);
    // Names: never for the administrator.
    expect((await (await loginAgent(app, 'admin.demo')).get('/admin/mayor-dashboard/fairness/households?kind=needy_no_help')).status).toBe(403);
  });

  it('is open to the mayor and the DPO only', async () => {
    await setup();
    expect((await (await loginAgent(app, 'dpo.demo')).get('/admin/mayor-dashboard')).status).toBe(200);
    expect((await (await loginAgent(app, 'admin.demo')).get('/admin/mayor-dashboard')).status).toBe(403);
    expect((await (await loginAgent(app, 'cswd.demo')).get('/admin/mayor-dashboard')).status).toBe(403);
    expect((await (await loginAgent(app, 'mayor.demo')).get('/admin/mayor-dashboard?view=everyone')).status).toBe(400);
  });
});
