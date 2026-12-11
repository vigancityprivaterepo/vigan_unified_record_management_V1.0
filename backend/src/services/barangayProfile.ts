import { Prisma, type PrismaClient } from '@prisma/client';
import { summarizeAssistance } from './assistance';
import { BUSINESS_PERMITS_SLUG } from './businessRenewals';
import { summarize as summarizeDisaster } from './disasterLists';
import { getHeritageBarangays } from './heritageZone';
import { fairness, HELPED_MANY } from './mayorDashboard';

// Barangay profiles (owner, 2026-12-11): one page per barangay for barangay
// visits and budget hearings. Counts only, no names, so a view-only account
// may read it. Everything is read from what other pages already work out,
// so a number here always matches the page it comes from:
//   people          living citizens (not archived, no death record) whose
//                   barangay is this one; households as in disasterLists.ts
//   vulnerable      Disaster lists (services/disasterLists.ts)
//   assistance      Assistance (services/assistance.ts), the last 12 months
//   fair share      Who needs help (services/mayorDashboard.ts fairness)
//   businesses      Business renewals (business_barangay on the permit
//                   record is a typed name, matched loosely to this barangay)

export type BarangayRow = {
  code: string;
  name: string;
  residents: number;
  households: number;
  seniors: number;
  householdsAssisted: number;
  needyNoHelp: number;
  helpedManyNotNeedy: number;
};

export type BarangayProfile = {
  code: string;
  name: string;
  heritageZone: boolean;
  people: {
    residents: number;
    households: number;
    female: number;
    male: number;
    ages: { under5: number; from5to17: number; from18to59: number; over60: number; unknown: number };
  };
  vulnerable: { people: number; households: number; evacuatedNow: number; senior: number; young_child: number; pwd: number; pregnant: number; solo_parent: number };
  programs: Array<{ moduleId: string; name: string; office: string; residents: number }>;
  assistance: {
    from: string;
    to: string;
    releases: number;
    value: number;
    households: { total: number; never: number; once: number; few: number; many: number };
    programs: Array<{ name: string; office: string; releases: number; value: number; hasAmount: boolean }>;
  };
  fairShare: { households: number; needy: number; needyNoHelp: number; helpedMany: number; helpedManyNotNeedy: number; helpedManyAt: number };
  businesses: { total: number; renewed: number; notRenewed: number; lapsedLonger: number; year: number };
};

// Living, not archived, no death record.
const LIVING = Prisma.sql`NOT c.is_archived AND NOT EXISTS (
  SELECT 1 FROM office_record d JOIN office_module dm ON dm.id = d.module_id
  WHERE dm.slug = 'death' AND NOT d.is_archived AND d.person_key = c.person_key)`;
const HH = Prisma.sql`CASE WHEN c.person_is_head THEN c.person_key ELSE COALESCE(c.person_parent_key, c.person_key) END`;
// "Brgy. I", "Barangay I (Poblacion)" and "barangay i" are the same place (as in aicsBridge.ts).
const placeKey = (expr: Prisma.Sql) => Prisma.sql`regexp_replace(regexp_replace(lower(regexp_replace(COALESCE(${expr}, ''), '\\(.*?\\)', '', 'g')), '\\m(barangay|brgy)\\M\\.?', '', 'g'), '[^a-z0-9]+', '', 'g')`;

function lastYear(): { from: string; to: string } {
  const to = new Date();
  const from = new Date(to);
  from.setFullYear(from.getFullYear() - 1);
  from.setDate(from.getDate() + 1);
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}

export async function listBarangays(client: PrismaClient): Promise<BarangayRow[]> {
  const period = lastYear();
  const [people, assistance, fair] = await Promise.all([
    client.$queryRaw<Array<{ code: string; name: string; residents: number; households: number; seniors: number }>>(Prisma.sql`
      SELECT b.code, b.name, count(c.person_key)::int AS residents, count(DISTINCT ${HH})::int AS households,
        count(*) FILTER (WHERE date_part('year', age(c.person_bdate)) >= 60)::int AS seniors
      FROM barangay b LEFT JOIN "Citizen" c ON c.person_brgy_code = b.code AND ${LIVING}
      GROUP BY b.code, b.name ORDER BY b.name`),
    summarizeAssistance(client, period),
    fairness(client),
  ]);
  const helped = new Map(assistance.byBarangay.map((b) => [b.code, b.assisted]));
  const fairBy = new Map(fair.byBarangay.map((b) => [b.code, b]));
  return people.map((p) => ({
    ...p,
    householdsAssisted: helped.get(p.code) ?? 0,
    needyNoHelp: fairBy.get(p.code)?.needyNoHelp ?? 0,
    helpedManyNotNeedy: fairBy.get(p.code)?.helpedManyNotNeedy ?? 0,
  }));
}

export async function barangayProfile(client: PrismaClient, code: string): Promise<BarangayProfile | null> {
  const barangay = await client.barangay.findUnique({ where: { code }, select: { code: true, name: true } });
  if (!barangay) return null;
  const period = lastYear();
  const year = new Date().getFullYear();
  const [people, disaster, programs, assistance, fair, businesses, heritage] = await Promise.all([
    client.$queryRaw<Array<{ residents: number; households: number; female: number; male: number; under5: number; from5to17: number; from18to59: number; over60: number; unknown: number }>>(Prisma.sql`
      WITH p AS (SELECT c.*, date_part('year', age(c.person_bdate)) AS age, ${HH} AS hh FROM "Citizen" c WHERE c.person_brgy_code = ${code} AND ${LIVING})
      SELECT count(*)::int AS residents, count(DISTINCT hh)::int AS households,
        count(*) FILTER (WHERE person_sex = 'F')::int AS female, count(*) FILTER (WHERE person_sex = 'M')::int AS male,
        count(*) FILTER (WHERE age < 5)::int AS under5, count(*) FILTER (WHERE age BETWEEN 5 AND 17)::int AS "from5to17",
        count(*) FILTER (WHERE age BETWEEN 18 AND 59)::int AS "from18to59", count(*) FILTER (WHERE age >= 60)::int AS "over60",
        count(*) FILTER (WHERE age IS NULL)::int AS unknown
      FROM p`),
    summarizeDisaster(client, { barangayCode: code }),
    // Residents on each program's list: membership programs only (as in cityOverview.ts), not one-time events.
    client.$queryRaw<BarangayProfile['programs']>(Prisma.sql`
      SELECT m.id AS "moduleId", m.name, o.name AS office, count(DISTINCT r.person_key)::int AS residents
      FROM office_record r JOIN office_module m ON m.id = r.module_id JOIN office o ON o.id = m.office_id
      JOIN "Citizen" c ON c.person_key = r.person_key
      WHERE NOT r.is_archived AND m.collect_person_info AND m.slug NOT IN ('birth', 'death') AND NOT m.gives_assistance
        AND c.person_brgy_code = ${code} AND ${LIVING}
      GROUP BY m.id, m.name, o.name ORDER BY residents DESC, m.name LIMIT 12`),
    summarizeAssistance(client, { ...period, barangayCode: code }),
    fairness(client, code),
    client.$queryRaw<Array<{ total: number; renewed: number; not_renewed: number; lapsed: number }>>(Prisma.sql`
      WITH y AS (
        SELECT CASE WHEN r.data->>'permit_year' ~ '^\\d{4}$' THEN (r.data->>'permit_year')::int END AS yr
        FROM office_record r JOIN office_module m ON m.id = r.module_id
        WHERE m.slug = ${BUSINESS_PERMITS_SLUG} AND NOT r.is_archived
          AND ${placeKey(Prisma.sql`r.data->>'business_barangay'`)} = ${placeKey(Prisma.sql`${barangay.name}::text`)}
      )
      SELECT count(*)::int AS total, count(*) FILTER (WHERE yr = ${year})::int AS renewed,
        count(*) FILTER (WHERE yr = ${year - 1})::int AS not_renewed, count(*) FILTER (WHERE yr < ${year - 1})::int AS lapsed
      FROM y`),
    getHeritageBarangays(),
  ]);
  const p = people[0]!;
  const d = disaster.totals;
  const f = fair.totals;
  const b = businesses[0]!;
  return {
    code: barangay.code,
    name: barangay.name,
    heritageZone: heritage.includes(code),
    people: {
      residents: p.residents,
      households: p.households,
      female: p.female,
      male: p.male,
      ages: { under5: p.under5, from5to17: p.from5to17, from18to59: p.from18to59, over60: p.over60, unknown: p.unknown },
    },
    vulnerable: { people: d.people, households: d.households, evacuatedNow: d.evacuatedNow, senior: d.senior, young_child: d.young_child, pwd: d.pwd, pregnant: d.pregnant, solo_parent: d.solo_parent },
    programs,
    assistance: {
      ...period,
      releases: assistance.releases,
      value: assistance.value,
      households: assistance.households,
      programs: assistance.programs.filter((x) => x.releases > 0).map((x) => ({ name: x.name, office: x.office, releases: x.releases, value: x.value, hasAmount: x.hasAmount })),
    },
    fairShare: { households: f.households, needy: f.needy, needyNoHelp: f.needyNoHelp, helpedMany: f.helpedMany, helpedManyNotNeedy: f.helpedManyNotNeedy, helpedManyAt: HELPED_MANY },
    businesses: { total: b.total, renewed: b.renewed, notRenewed: b.not_renewed, lapsedLonger: b.lapsed, year },
  };
}
