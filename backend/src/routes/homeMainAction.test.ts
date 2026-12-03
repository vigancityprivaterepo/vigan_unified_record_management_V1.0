import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { prisma } from '../lib/prisma';
import { loginAgent } from '../testUtils/loginAgent';

// The office Home page's one main button: which program it registers into,
// set by the administrator, read by the office.
describe('office Home main action', () => {
  const app = createApp();
  afterAll(async () => {
    await prisma.office.update({ where: { slug: 'cswd' }, data: { homeMainModuleId: null } });
    await prisma.$disconnect();
  });

  it('takes one of the office\'s own programs, refuses another office\'s, and shows it to the office', async () => {
    const cswd = await prisma.office.findUniqueOrThrow({ where: { slug: 'cswd' } });
    const senior = await prisma.officeModule.findFirstOrThrow({ where: { officeId: cswd.id } });
    const farmer = await prisma.officeModule.findFirstOrThrow({ where: { slug: 'farmer' } });
    const admin = await loginAgent(app, 'admin.demo');

    expect((await admin.patch(`/admin/offices/${cswd.id}`).send({ homeMainModuleId: farmer.id })).status).toBe(400);
    const set = await admin.patch(`/admin/offices/${cswd.id}`).send({ homeMainModuleId: senior.id });
    expect(set.status).toBe(200);
    expect(set.body.homeMainModuleId).toBe(senior.id);

    const staff = await loginAgent(app, 'cswd.demo');
    expect((await staff.get(`/offices/${cswd.id}`)).body.homeMainModuleId).toBe(senior.id);

    expect((await admin.patch(`/admin/offices/${cswd.id}`).send({ homeMainModuleId: null })).body.homeMainModuleId).toBeNull();
  });
});
