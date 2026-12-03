import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { prisma } from '../lib/prisma';
import { loginAgent } from '../testUtils/loginAgent';
import { resetDb } from '../testUtils/resetDb';

const actor = '00000000-0000-0000-0000-000000000000';

describe('city overview by year (/admin/insights/overview?year=)', () => {
  const app = createApp();
  beforeEach(resetDb);
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('shows one calendar year against the year before', async () => {
    const pwd = await prisma.officeModule.findFirstOrThrow({ where: { slug: 'pwd' } });
    const at = (iso: string) => new Date(`${iso}T08:00:00`);
    const person = (iso: string) => prisma.citizen.create({ data: { personLname: 'YEAR', personFname: iso, personBdate: new Date('1970-01-01'), createdAt: at(iso) } });
    const record = (personKey: string, iso: string) =>
      prisma.officeRecord.create({ data: { moduleId: pwd.id, personKey, data: {}, createdBy: actor, updatedBy: actor, createdAt: at(iso) } });
    const a = await person('2024-05-10');
    const b = await person('2025-03-02');
    await person('2026-01-15');
    await record(a.personKey, '2024-06-01');
    await record(b.personKey, '2025-03-05');
    await record(b.personKey, '2025-11-20');

    const admin = await loginAgent(app, 'admin.demo');
    const res = await admin.get('/admin/insights/overview?year=2025');
    expect(res.status).toBe(200);
    expect(res.body.year).toBe(2025);
    expect(res.body.years).toEqual(expect.arrayContaining([2025, 2024]));
    expect(res.body.trend.map((t: { month: string }) => t.month)).toEqual(Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, '0')}`));
    // Registry at the end of 2025 (a, b) vs the end of 2024 (a); entries in 2025 vs 2024.
    expect(res.body.kpis.citizens).toEqual({ now: 2, prev: 1 });
    expect(res.body.kpis.entries).toEqual({ now: 2, prev: 1 });
    expect(res.body.funnel).toEqual({ registered: 2, inProgram: 2, inTwoPlus: 0 });

    const rolling = (await admin.get('/admin/insights/overview')).body;
    expect(rolling.year).toBeNull();
    expect(rolling.trend).toHaveLength(12);
    expect(rolling.kpis.citizens.now).toBeGreaterThanOrEqual(3);
  });
});
