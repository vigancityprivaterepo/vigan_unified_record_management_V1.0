import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { prisma } from '../lib/prisma';
import { loginAgent } from '../testUtils/loginAgent';
import { resetDb } from '../testUtils/resetDb';

// One record's details: person, this record, the person's other records in
// the office, its history with who and when, and possible residents for a
// record not yet matched.
describe('record details (/offices/:officeId/modules/:moduleId/records/:recordId)', () => {
  const app = createApp();
  let officeId = '';
  let strictId = '';
  let looseId = '';
  const url = (moduleId: string, recordId: string) => `/offices/${officeId}/modules/${moduleId}/records/${recordId}`;

  beforeAll(async () => {
    officeId = (await prisma.office.findUniqueOrThrow({ where: { slug: 'agriculture' } })).id;
    strictId = (await prisma.officeModule.create({ data: { officeId, name: 'Details Test', slug: `details_${Date.now()}` } })).id;
    looseId = (await prisma.officeModule.create({ data: { officeId, name: 'Details Loose', slug: `details_loose_${Date.now()}`, requiresCitizenLink: false } })).id;
    await prisma.officeFormField.create({ data: { moduleId: strictId, key: 'crop', label: 'Crop', fieldType: 'TEXT', options: [], isRequired: false, sortOrder: 0 } });
  });
  beforeEach(resetDb);
  afterAll(async () => {
    await prisma.officeRecord.deleteMany({ where: { moduleId: { in: [strictId, looseId] } } });
    await prisma.officeFormField.deleteMany({ where: { moduleId: strictId } });
    await prisma.officeModule.deleteMany({ where: { id: { in: [strictId, looseId] } } });
    await prisma.$disconnect();
  });

  const register = (agent: Awaited<ReturnType<typeof loginAgent>>, crop: string) =>
    agent.post(`/offices/${officeId}/modules/${strictId}/records`)
      .field('lname', 'DETALYE').field('fname', 'JUANA').field('bdate', '1970-05-06')
      .field('fields', JSON.stringify({ crop }));

  it('shows the record, the person’s other records, and its history with who and why', async () => {
    const agri = await loginAgent(app, 'agri.demo');
    const first = await register(agri, 'Rice');
    expect(first.status).toBe(201);
    const second = await register(agri, 'Corn');
    expect(second.status).toBe(201);
    const recordId = first.body.recordId as string;
    expect((await agri.patch(url(strictId, recordId)).send({ reason: 'Wrong crop', fields: { crop: 'Onion' } })).status).toBe(200);

    const res = await agri.get(url(strictId, recordId));
    expect(res.status).toBe(200);
    expect(res.body.record).toMatchObject({ id: recordId, status: expect.stringMatching(/new|linked/), citizen: { personLname: 'DETALYE' } });
    expect(res.body.others.map((o: { id: string }) => o.id)).toEqual([second.body.recordId]);
    expect(res.body.history.map((h: { what: string }) => h.what)).toEqual(['added', 'corrected']);
    expect(res.body.history[1]).toMatchObject({ who: 'Agriculture Demo Staff', reason: 'Wrong crop', changes: [{ field: 'crop', from: 'RICE', to: 'ONION' }] });
    expect(res.body.candidates).toBeNull();

    const log = await prisma.auditLog.findFirst({ where: { recordId, action: 'read' } });
    expect(log?.changedFields).toMatchObject({ view: 'record_details' });
  });

  it('offers possible residents for a record not yet matched', async () => {
    const agri = await loginAgent(app, 'agri.demo');
    await prisma.citizen.create({ data: { personLname: 'TUGMA', personFname: 'PEDRO', personBdate: new Date('1960-01-01') } });
    const saved = await agri.post(`/offices/${officeId}/modules/${looseId}/import`).send({ dryRun: false, rows: [{ core: { lname: 'Tugma', fname: 'Pedro' } }] });
    expect(saved.body.results[0].outcome).toBe('record');
    const record = await prisma.officeRecord.findFirstOrThrow({ where: { moduleId: looseId } });

    const res = await agri.get(url(looseId, record.id));
    expect(res.body.record.status).toBe('unlinked');
    expect(res.body.candidates[0]).toMatchObject({ name: 'TUGMA, PEDRO', exactName: true, sameBirthdate: false });
  });

  it('follows the same access rules as the records list', async () => {
    const agri = await loginAgent(app, 'agri.demo');
    const recordId = (await register(agri, 'Rice')).body.recordId as string;
    expect((await (await loginAgent(app, 'cswd.demo')).get(url(strictId, recordId))).status).toBe(403);
    expect((await (await loginAgent(app, 'admin.demo')).get(url(strictId, recordId))).status).toBe(403);
    expect((await (await loginAgent(app, 'mayor.demo')).get(url(strictId, recordId))).status).toBe(200);
    expect((await agri.get(url(strictId, '00000000-0000-0000-0000-000000000000'))).status).toBe(404);
  });
});
