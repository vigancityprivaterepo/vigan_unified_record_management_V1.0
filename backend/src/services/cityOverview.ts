import { Prisma, type PrismaClient } from '@prisma/client';

// The City overview page: key numbers with last month's value beside them,
// the monthly entries trend, the program funnel, citizens per program
// ("group"), and barangay coverage per office. Counts only, no names, so a
// view-only account may read it.
//
// "In a program" = a non-archived record in a membership module: one that
// collects person info, minus the one-time vital events (birth, death), the
// same set insights.ts uses for "Served by 2+ programs".
//
// Period (owner, 2026-10-21): the last 12 months (key numbers compare with
// last month), or one calendar year: then every number is as of the end of
// that year (this year: today) and compared with the end of the year before,
// and the trend runs January to December. Archiving is read as it is today.

export type OverviewFilters = { barangayCode?: string; months: number; year?: number };

export type CityOverview = {
  asOf: string; // ISO timestamp the numbers were read at
  // The year shown, or null for the last 12 months; and every year that has
  // records or citizens, newest first, for the year picker.
  year: number | null;
  years: number[];
  monthStart: string; // 'YYYY-MM-DD', first day of the current month
  kpis: {
    citizens: { now: number; prev: number };
    entries: { now: number; prev: number };
    multiProgram: { now: number; nowOf: number; prev: number; prevOf: number };
    barangays: { now: number; prev: number; total: number };
  };
  trend: Array<{ month: string; entries: number; newCitizens: number; citizens: number }>;
  funnel: { registered: number; inProgram: number; inTwoPlus: number };
  groups: Array<{ moduleId: string; name: string; office: string; officeHue: number; officeIcon: string; citizens: number }>;
  coverage: {
    offices: Array<{ id: string; name: string; shortName: string | null }>;
    barangays: Array<{ code: string; name: string; residents: number; served: number; byOffice: Record<string, number> }>;
  };
};

const MEMBERSHIP = Prisma.sql`m.collect_person_info AND m.slug NOT IN ('birth', 'death')`;

function brgyWhere(code: string | undefined): Prisma.Sql {
  return code ? Prisma.sql`AND c.person_brgy_code = ${code}` : Prisma.empty;
}

export async function cityOverview(client: PrismaClient, f: OverviewFilters): Promise<CityOverview> {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const year = f.year != null && f.year <= now.getFullYear() ? f.year : null;
  // end: nothing on or after it counts. cmp: the key numbers compare "now"
  // (up to end) with how things stood at cmp; entries compare [cmp, end)
  // with [cmpPrev, cmp).
  const end = year !== null ? new Date(year + 1, 0, 1) : new Date(now.getFullYear() + 1, 0, 1);
  const cmp = year !== null ? new Date(year, 0, 1) : monthStart;
  const cmpPrev = year !== null ? new Date(year - 1, 0, 1) : new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const months = year === null ? f.months : year === now.getFullYear() ? now.getMonth() + 1 : 12;
  const trendStart = year !== null ? new Date(year, 0, 1) : new Date(now.getFullYear(), now.getMonth() - (f.months - 1), 1);
  const brgy = brgyWhere(f.barangayCode);
  // Records without a registry link have no barangay, so the barangay
  // filter drops them (same trade-off as officeBreakdown.ts).
  const recordBrgyJoin = f.barangayCode
    ? Prisma.sql`JOIN "Citizen" c ON c.person_key = r.person_key AND c.person_brgy_code = ${f.barangayCode}`
    : Prisma.empty;

  const [trendRows, citizenRows, people, groupRows, brgyRows, cellRows, offices, entryRows, yearRows] = await Promise.all([
    // 1. Monthly entries: every non-archived record, by the month it was made.
    client.$queryRaw<Array<{ month: string; n: number }>>(Prisma.sql`
      SELECT to_char(date_trunc('month', r.created_at), 'YYYY-MM') AS month, COUNT(*)::int AS n
      FROM office_record r
      ${recordBrgyJoin}
      WHERE NOT r.is_archived AND r.created_at >= ${trendStart} AND r.created_at < ${end}
      GROUP BY 1 ORDER BY 1`),

    // 1b. New citizens per month, plus everyone registered before the window
    // (month = NULL) so the running total can start from the right number.
    client.$queryRaw<Array<{ month: string | null; n: number }>>(Prisma.sql`
      SELECT CASE WHEN c.created_at >= ${trendStart} THEN to_char(date_trunc('month', c.created_at), 'YYYY-MM') END AS month,
        COUNT(*)::int AS n
      FROM "Citizen" c
      WHERE NOT c.is_archived AND c.created_at < ${end} ${brgy}
      GROUP BY 1`),

    // 2. Funnel and the people-based key numbers in one pass. n_prev counts
    // only programs a person had joined before this month began.
    client.$queryRaw<Array<{ registered: number; in_program: number; in_two: number; registered_prev: number; in_two_prev: number }>>(Prisma.sql`
      WITH cit AS (
        SELECT c.person_key, c.created_at FROM "Citizen" c WHERE NOT c.is_archived AND c.created_at < ${end} ${brgy}
      ),
      mem AS (
        SELECT r.person_key, r.module_id, MIN(r.created_at) AS first_at
        FROM office_record r JOIN office_module m ON m.id = r.module_id
        WHERE NOT r.is_archived AND r.person_key IS NOT NULL AND r.created_at < ${end} AND ${MEMBERSHIP}
        GROUP BY 1, 2
      ),
      per AS (
        SELECT cit.person_key, cit.created_at,
          COUNT(mem.module_id) AS n_now,
          COUNT(mem.module_id) FILTER (WHERE mem.first_at < ${cmp}) AS n_prev
        FROM cit LEFT JOIN mem ON mem.person_key = cit.person_key
        GROUP BY 1, 2
      )
      SELECT COUNT(*)::int AS registered,
        COUNT(*) FILTER (WHERE n_now >= 1)::int AS in_program,
        COUNT(*) FILTER (WHERE n_now >= 2)::int AS in_two,
        COUNT(*) FILTER (WHERE created_at < ${cmp})::int AS registered_prev,
        COUNT(*) FILTER (WHERE created_at < ${cmp} AND n_prev >= 2)::int AS in_two_prev
      FROM per`),

    // 3. Citizens by group: distinct registered people per program.
    client.$queryRaw<Array<{ module_id: string; name: string; office: string; accent_hue: number; icon: string; n: number }>>(Prisma.sql`
      SELECT m.id AS module_id, m.name, COALESCE(o.short_name, o.name) AS office, o.accent_hue, o.icon,
        COUNT(DISTINCT r.person_key)::int AS n
      FROM office_record r
      JOIN office_module m ON m.id = r.module_id
      JOIN office o ON o.id = m.office_id AND o.is_active
      JOIN "Citizen" c ON c.person_key = r.person_key AND NOT c.is_archived AND c.created_at < ${end}
      WHERE NOT r.is_archived AND r.created_at < ${end} AND ${MEMBERSHIP} ${brgy}
      GROUP BY 1, 2, 3, 4, 5
      ORDER BY n DESC`),

    // 4a. Coverage per barangay: residents, residents in any program, and
    // residents already registered before this month (for the "covered" trend).
    client.$queryRaw<Array<{ code: string; name: string; residents: number; served: number; residents_prev: number }>>(Prisma.sql`
      SELECT b.code, b.name,
        COUNT(c.person_key)::int AS residents,
        COUNT(c.person_key) FILTER (WHERE EXISTS (
          SELECT 1 FROM office_record r JOIN office_module m ON m.id = r.module_id
          WHERE r.person_key = c.person_key AND NOT r.is_archived AND r.created_at < ${end} AND ${MEMBERSHIP}
        ))::int AS served,
        COUNT(c.person_key) FILTER (WHERE c.created_at < ${cmp})::int AS residents_prev
      FROM barangay b
      LEFT JOIN "Citizen" c ON c.person_brgy_code = b.code AND NOT c.is_archived AND c.created_at < ${end}
      GROUP BY b.code, b.name`),

    // 4b. Coverage cells: residents of each barangay in each office's programs.
    client.$queryRaw<Array<{ code: string; office_id: string; n: number }>>(Prisma.sql`
      SELECT c.person_brgy_code AS code, m.office_id, COUNT(DISTINCT c.person_key)::int AS n
      FROM office_record r
      JOIN office_module m ON m.id = r.module_id
      JOIN "Citizen" c ON c.person_key = r.person_key AND NOT c.is_archived AND c.created_at < ${end}
      WHERE NOT r.is_archived AND r.created_at < ${end} AND c.person_brgy_code IS NOT NULL AND ${MEMBERSHIP}
      GROUP BY 1, 2`),

    client.office.findMany({ where: { isActive: true }, select: { id: true, name: true, shortName: true }, orderBy: { name: 'asc' } }),

    // 5. Entries in the period and in the one before it (this month and last
    // month, or this year and last year).
    client.$queryRaw<Array<{ now: number; prev: number }>>(Prisma.sql`
      SELECT COUNT(*) FILTER (WHERE r.created_at >= ${cmp})::int AS now, COUNT(*) FILTER (WHERE r.created_at < ${cmp})::int AS prev
      FROM office_record r ${recordBrgyJoin}
      WHERE NOT r.is_archived AND r.created_at >= ${cmpPrev} AND r.created_at < ${end}`),

    // 6. The years that have anything on record, for the year picker.
    client.$queryRaw<Array<{ first: number | null }>>(Prisma.sql`
      SELECT LEAST(
        (SELECT MIN(date_part('year', created_at)) FROM office_record WHERE NOT is_archived),
        (SELECT MIN(date_part('year', created_at)) FROM "Citizen" WHERE NOT is_archived))::int AS first`),
  ]);

  const byMonth = new Map(trendRows.map((r) => [r.month, r.n]));
  const newByMonth = new Map(citizenRows.map((r) => [r.month, r.n]));
  let running = newByMonth.get(null) ?? 0;
  const trend: CityOverview['trend'] = [];
  for (let i = 0; i < months; i++) {
    const d = new Date(trendStart.getFullYear(), trendStart.getMonth() + i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const added = newByMonth.get(key) ?? 0;
    running += added;
    trend.push({ month: key, entries: byMonth.get(key) ?? 0, newCitizens: added, citizens: running });
  }
  const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const first = yearRows[0]?.first ?? now.getFullYear();
  const years = Array.from({ length: Math.max(1, now.getFullYear() - first + 1) }, (_, i) => now.getFullYear() - i);

  const p = people[0] ?? { registered: 0, in_program: 0, in_two: 0, registered_prev: 0, in_two_prev: 0 };

  const cells = new Map<string, Record<string, number>>();
  for (const c of cellRows) {
    const row = cells.get(c.code) ?? {};
    row[c.office_id] = c.n;
    cells.set(c.code, row);
  }
  // Only offices that run at least one program anywhere get a column.
  const usedOffices = new Set(cellRows.map((c) => c.office_id));
  const share = (b: { residents: number; served: number }) => (b.residents ? b.served / b.residents : -1);

  return {
    asOf: now.toISOString(),
    year,
    years,
    monthStart: ym(monthStart) + '-01',
    kpis: {
      citizens: { now: p.registered, prev: p.registered_prev },
      entries: { now: entryRows[0]?.now ?? 0, prev: entryRows[0]?.prev ?? 0 },
      multiProgram: { now: p.in_two, nowOf: p.registered, prev: p.in_two_prev, prevOf: p.registered_prev },
      barangays: {
        now: brgyRows.filter((b) => b.residents > 0).length,
        prev: brgyRows.filter((b) => b.residents_prev > 0).length,
        total: brgyRows.length,
      },
    },
    trend,
    funnel: { registered: p.registered, inProgram: p.in_program, inTwoPlus: p.in_two },
    groups: groupRows.map((g) => ({ moduleId: g.module_id, name: g.name, office: g.office, officeHue: g.accent_hue, officeIcon: g.icon, citizens: g.n })),
    coverage: {
      offices: offices.filter((o) => usedOffices.has(o.id)),
      // Lowest coverage first; barangays with no residents yet come first of all.
      barangays: brgyRows
        .map((b) => ({ code: b.code, name: b.name, residents: b.residents, served: b.served, byOffice: cells.get(b.code) ?? {} }))
        .sort((a, b) => share(a) - share(b) || a.residents - b.residents || a.name.localeCompare(b.name)),
    },
  };
}
