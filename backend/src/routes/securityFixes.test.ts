import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { prisma } from '../lib/prisma';
import { loginAgent } from '../testUtils/loginAgent';
import { resetDb } from '../testUtils/resetDb';

const actor = '00000000-0000-0000-0000-000000000000';

describe('security review fixes (2026-10-21)', () => {
  const app = createApp();
  beforeEach(resetDb);
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('lets the frontend port on the server address call the API, but not other apps on the same server', async () => {
    const ask = (origin: string) => request(app).get('/health').set('Host', '192.168.1.20:4000').set('Origin', origin);
    // CORS_ORIGIN in tests: the default http://localhost:5173.
    expect((await ask('http://localhost:5173')).headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect((await ask('http://192.168.1.20:5173')).headers['access-control-allow-origin']).toBe('http://192.168.1.20:5173');
    expect((await ask('http://192.168.1.20:8080')).headers['access-control-allow-origin']).toBeUndefined();
    expect((await ask('http://evil.example:5173')).headers['access-control-allow-origin']).toBeUndefined();
  });

  it("shows only the office's own programs beside a suggested match", async () => {
    const agri = await prisma.office.findUniqueOrThrow({ where: { slug: 'agriculture' } });
    const farmer = await prisma.officeModule.findFirstOrThrow({ where: { slug: 'farmer' } });
    const pwd = await prisma.officeModule.findFirstOrThrow({ where: { slug: 'pwd' } });
    const loose = await prisma.officeModule.create({ data: { officeId: agri.id, name: 'Seed Recipients (test)', slug: 'seed_recipients', requiresCitizenLink: false } });
    try {
      const c = await prisma.citizen.create({ data: { personLname: 'MATCH', personFname: 'ME', personBdate: new Date('1980-02-02') } });
      for (const moduleId of [farmer.id, pwd.id]) {
        await prisma.officeRecord.create({ data: { moduleId, personKey: c.personKey, data: {}, createdBy: actor, updatedBy: actor } });
      }
      const rec = await prisma.officeRecord.create({ data: { moduleId: loose.id, unresolvedPerson: { lname: 'MATCH', fname: 'ME', bdate: '1980-02-02' }, data: {}, createdBy: actor, updatedBy: actor } });
      const res = await (await loginAgent(app, 'agri.demo')).get(`/offices/${agri.id}/modules/${loose.id}/records/${rec.id}`);
      expect(res.status).toBe(200);
      const cand = res.body.candidates.find((x: { personKey: string }) => x.personKey === c.personKey);
      expect(cand.programs).toEqual(['Farmer']);
    } finally {
      await prisma.officeRecord.deleteMany({ where: { moduleId: loose.id } });
      await prisma.officeModule.delete({ where: { id: loose.id } });
    }
  });
});
