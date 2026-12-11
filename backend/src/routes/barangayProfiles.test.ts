import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { prisma } from '../lib/prisma';
import { loginAgent } from '../testUtils/loginAgent';
import { resetDb } from '../testUtils/resetDb';

const actor = '00000000-0000-0000-0000-000000000000';

describe('barangay profiles (/admin/barangay-profiles)', () => {
  const app = createApp();
  let officeId = '';
  let aidId = '';
  let bizId = '';

  beforeAll(async () => {
    officeId = (await prisma.office.create({ data: { name: 'Barangay Profile Test Office', slug: `brgy_profile_test_${Date.now()}` } })).id;
    aidId = (await prisma.officeModule.create({ data: { officeId, name: 'Cash Aid (profile test)', slug: 'cash_aid_profile', givesAssistance: true, assistanceAmountKey: 'amount' } })).id;
    bizId = (await prisma.officeModule.findFirst({ where: { slug: 'business_permits' } }))?.id
      ?? (await prisma.officeModule.create({ data: { officeId, name: 'Business Permits', slug: 'business_permits', collectPersonInfo: false } })).id;
  });
  beforeEach(resetDb);
  afterAll(async () => {
    await prisma.officeRecord.deleteMany({ where: { moduleId: { in: [aidId, bizId] }, data: { path: ['_test'], equals: 'profile' } } });
    await prisma.officeRecord.deleteMany({ where: { moduleId: aidId } });
    await prisma.officeModule.deleteMany({ where: { officeId } });
    await prisma.office.delete({ where: { id: officeId } });
    await prisma.$disconnect();
  });

  it('counts the people, the help and the businesses of one barangay, with no names', async () => {
    const brgy = await prisma.barangay.findFirstOrThrow({ orderBy: { code: 'asc' } });
    const other = await prisma.barangay.findFirstOrThrow({ where: { code: { not: brgy.code } }, orderBy: { code: 'asc' } });
    const head = await prisma.citizen.create({ data: { personLname: 'CRUZ', personFname: 'ANA', personSex: 'F', personBdate: new Date('1950-01-01'), personBrgyCode: brgy.code, personIsHead: true } });
    await prisma.citizen.create({ data: { personLname: 'CRUZ', personFname: 'JOSE', personSex: 'M', personBdate: new Date(Date.now() - 2 * 365 * 864e5), personBrgyCode: brgy.code, personParentKey: head.personKey } });
    await prisma.citizen.create({ data: { personLname: 'SANTOS', personFname: 'LEO', personSex: 'M', personBdate: new Date('1990-01-01'), personBrgyCode: other.code } });
    await prisma.officeRecord.create({ data: { moduleId: aidId, personKey: head.personKey, data: { amount: '1500', _test: 'profile' }, createdBy: actor, updatedBy: actor } });
    await prisma.officeRecord.create({ data: { moduleId: bizId, data: { business_barangay: `Brgy. ${brgy.name.replace(/\s*\(.*\)/, '').toUpperCase()}`, permit_year: String(new Date().getFullYear()), _test: 'profile' }, createdBy: actor, updatedBy: actor } });

    const admin = await loginAgent(app, 'admin.demo');
    const res = await admin.get(`/admin/barangay-profiles/${brgy.code}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      code: brgy.code,
      name: brgy.name,
      people: { residents: 2, households: 1, female: 1, male: 1, ages: { under5: 1, over60: 1 } },
      vulnerable: { senior: 1, young_child: 1 },
      assistance: { releases: 1, value: 1500, households: { total: 1, never: 0, once: 1 } },
      businesses: { total: 1, renewed: 1 },
    });
    expect(JSON.stringify(res.body)).not.toContain('CRUZ');

    const list = (await admin.get('/admin/barangay-profiles')).body as Array<{ code: string; residents: number; householdsAssisted: number }>;
    expect(list.find((b) => b.code === brgy.code)).toMatchObject({ residents: 2, householdsAssisted: 1 });
    expect(list.find((b) => b.code === other.code)).toMatchObject({ residents: 1, householdsAssisted: 0 });
    expect((await admin.get('/admin/barangay-profiles/NOPE')).status).toBe(404);
  });

  it('is open to the mayor and the DPO, not to office staff', async () => {
    expect((await (await loginAgent(app, 'mayor.demo')).get('/admin/barangay-profiles')).status).toBe(200);
    expect((await (await loginAgent(app, 'dpo.demo')).get('/admin/barangay-profiles')).status).toBe(200);
    expect((await (await loginAgent(app, 'cswd.demo')).get('/admin/barangay-profiles')).status).toBe(403);
  });
});
