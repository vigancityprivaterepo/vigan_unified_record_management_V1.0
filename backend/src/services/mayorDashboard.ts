import { Prisma, type PrismaClient } from '@prisma/client';
import { householdAssistance, type HouseholdRelease } from './assistance';

// The mayor's dashboard: residents who most need help and are not getting
// it. Owner decisions 2026-10-21: four signals, "no recent assistance" means
// no release to the household in the last 12 months, open to the mayor and
// the DPO only, details masked until asked for (and that is logged).
//
// Need points, per resident (living, not archived, no death record):
//   vulnerable group  1 for the first of: aged 60+ or on the Senior Citizen
//                     list (slug senior or senior_citizen), PWD list, Solo Parent list, 4Ps list; +1 for each
//                     further one
//   living conditions 2 when the household has no electricity, no toilet (or
//                     an unsafe one) or unsafe water on record
//   low income        2 when a program recorded a monthly income below the
//                     poverty line (LOW_INCOME)
//   open requests     1 per Pending or In Progress request at PACC, up to 2
// Flagged: 2 points or more. Overlooked: flagged, and nobody in the
// household got a release from an assistance program in the last 12 months.
// Urgency = need points, +2 when overlooked, +1 more when never assisted.
// Nothing new is recorded; everything is read from the offices' records.

// PSA 2023 poverty threshold for a family of five, per month (₱13,873).
export const LOW_INCOME = 13873;
const INCOME_KEYS = ['monthly_income_php', 'monthly_income', 'household_monthly_income'];
const UNSAFE_TOILET = ['none', 'bucket', 'pit_without_slab', 'flush_elsewhere'];
const UNSAFE_WATER = ['unprotected_well', 'surface_water'];

export const SECTORS = ['senior', 'pwd', 'solo_parent', 'fourps'] as const;
export type Sector = (typeof SECTORS)[number];
export const NEEDS = ['sector', 'living', 'income', 'requests'] as const;
export type Need = (typeof NEEDS)[number];
export const SECTOR_LABEL: Record<Sector, string> = { senior: 'Senior citizen', pwd: 'PWD', solo_parent: 'Solo parent', fourps: '4Ps' };
export const NEED_LABEL: Record<Need, string> = { sector: 'Vulnerable group', living: 'Poor living conditions', income: 'Low income', requests: 'Open requests' };

export type MayorFilters = {
  view: 'overlooked' | 'flagged';
  barangayCode?: string;
  sector?: Sector;
  need?: Need;
  q?: string;
};

export type FlaggedResident = {
  personKey: string;
  name: string;
  barangay: string | null;
  age: number | null;
  sectors: Sector[];
  needs: Need[];
  urgency: number;
  releases12m: number;
  lastAssisted: string | null;
};

export type MayorSummary = {
  flagged: number;
  overlooked: number;
  neverAssisted: number;
  byBarangay: Array<{ code: string | null; name: string | null; flagged: number; overlooked: number }>;
  byNeed: Array<{ key: Need; label: string; overlooked: number }>;
};

// One row per resident with their points; the list and the summary read it.
function scored(): Prisma.Sql {
  const income = Prisma.join(INCOME_KEYS.map((k) => Prisma.sql`CASE WHEN r.data->>${k} ~ '^[0-9]+(\\.[0-9]+)?$' THEN (r.data->>${k})::numeric END`), ', ');
  return Prisma.sql`
    WITH flags AS (
      SELECT r.person_key,
        bool_or(m.slug IN ('senior', 'senior_citizen')) AS senior_listed,
        bool_or(m.slug = 'pwd') AS pwd,
        bool_or(m.slug = 'solo_parent') AS solo_parent,
        bool_or(m.slug = '4ps') AS fourps,
        bool_or(m.slug = 'death') AS dead,
        count(*) FILTER (WHERE m.slug = 'citizen_requests' AND r.data->>'request_status' IN ('Pending', 'In Progress'))::int AS open_requests,
        min(LEAST(${income})) AS income
      FROM office_record r JOIN office_module m ON m.id = r.module_id
      WHERE NOT r.is_archived AND r.person_key IS NOT NULL
        AND (m.slug IN ('senior', 'senior_citizen', 'pwd', 'solo_parent', '4ps', 'death', 'citizen_requests') OR r.data ?| ${INCOME_KEYS})
      GROUP BY r.person_key
    ),
    rel AS (
      SELECT CASE WHEN c.person_is_head THEN c.person_key ELSE COALESCE(c.person_parent_key, c.person_key) END AS hh,
        count(*) FILTER (WHERE r.created_at >= now() - interval '12 months')::int AS n12,
        max(r.created_at) AS last_on
      FROM office_record r
      JOIN office_module m ON m.id = r.module_id
      JOIN "Citizen" c ON c.person_key = r.person_key
      WHERE m.gives_assistance AND NOT r.is_archived
      GROUP BY 1
    ),
    living AS (
      SELECT head_person_key AS hh,
        (electricity = 'no' OR toilet_facility = ANY(${UNSAFE_TOILET}) OR drinking_water = ANY(${UNSAFE_WATER}) OR water_source = ANY(${UNSAFE_WATER})) AS poor
      FROM household_profile
    ),
    people AS (
      SELECT c.person_key, c.person_lname, c.person_fname, c.person_mname, c.person_brgy_code, b.name AS barangay,
        CASE WHEN c.person_is_head THEN c.person_key ELSE COALESCE(c.person_parent_key, c.person_key) END AS hh,
        date_part('year', age(c.person_bdate))::int AS age,
        (date_part('year', age(c.person_bdate)) >= 60 OR COALESCE(f.senior_listed, false)) AS senior,
        COALESCE(f.pwd, false) AS pwd, COALESCE(f.solo_parent, false) AS solo_parent, COALESCE(f.fourps, false) AS fourps,
        COALESCE(f.open_requests, 0) AS open_requests, f.income
      FROM "Citizen" c
      LEFT JOIN barangay b ON b.code = c.person_brgy_code
      LEFT JOIN flags f ON f.person_key = c.person_key
      WHERE NOT c.is_archived AND NOT COALESCE(f.dead, false)
    ),
    points AS (
      SELECT p.*, COALESCE(l.poor, false) AS poor_living, COALESCE(rel.n12, 0) AS n12, rel.last_on,
        (p.senior::int + p.pwd::int + p.solo_parent::int + p.fourps::int) AS sectors
      FROM people p
      LEFT JOIN living l ON l.hh = p.hh
      LEFT JOIN rel ON rel.hh = p.hh
    ),
    scored AS (
      SELECT *,
        (sectors + CASE WHEN poor_living THEN 2 ELSE 0 END + CASE WHEN income < ${LOW_INCOME} THEN 2 ELSE 0 END + LEAST(open_requests, 2)) AS need
      FROM points
    ),
    flagged AS (
      SELECT *, need + CASE WHEN n12 = 0 THEN 2 ELSE 0 END + CASE WHEN last_on IS NULL THEN 1 ELSE 0 END AS urgency
      FROM scored WHERE need >= 2
    )`;
}

function where(f: MayorFilters): Prisma.Sql {
  const parts: Prisma.Sql[] = [Prisma.sql`TRUE`];
  if (f.view === 'overlooked') parts.push(Prisma.sql`n12 = 0`);
  if (f.barangayCode) parts.push(Prisma.sql`person_brgy_code = ${f.barangayCode}`);
  if (f.sector) parts.push(Prisma.raw(f.sector));
  if (f.need === 'sector') parts.push(Prisma.sql`sectors > 0`);
  if (f.need === 'living') parts.push(Prisma.sql`poor_living`);
  if (f.need === 'income') parts.push(Prisma.sql`income < ${LOW_INCOME}`);
  if (f.need === 'requests') parts.push(Prisma.sql`open_requests > 0`);
  if (f.q) {
    for (const word of f.q.trim().split(/\s+/).slice(0, 4)) {
      const like = `%${word.replace(/[%_\\]/g, (ch) => `\\${ch}`)}%`;
      parts.push(Prisma.sql`(person_lname ILIKE ${like} OR person_fname ILIKE ${like} OR person_mname ILIKE ${like})`);
    }
  }
  return Prisma.join(parts, ' AND ');
}

type Row = {
  person_key: string; person_lname: string; person_fname: string; person_mname: string | null; barangay: string | null; age: number | null;
  senior: boolean; pwd: boolean; solo_parent: boolean; fourps: boolean; poor_living: boolean; income: string | null; open_requests: number;
  sectors: number; urgency: number; n12: number; last_on: Date | null;
};

function toResident(r: Row): FlaggedResident {
  return {
    personKey: r.person_key,
    name: [r.person_fname, r.person_mname, r.person_lname].filter(Boolean).join(' '),
    barangay: r.barangay,
    age: r.age,
    sectors: SECTORS.filter((s) => r[s]),
    needs: NEEDS.filter((n) => (n === 'sector' ? r.sectors > 0 : n === 'living' ? r.poor_living : n === 'income' ? r.income !== null && Number(r.income) < LOW_INCOME : r.open_requests > 0)),
    urgency: Number(r.urgency),
    releases12m: Number(r.n12),
    lastAssisted: r.last_on ? r.last_on.toISOString().slice(0, 10) : null,
  };
}

export async function mayorSummary(client: PrismaClient): Promise<MayorSummary> {
  const base = scored();
  const [totals, byBarangay, byNeed] = await Promise.all([
    client.$queryRaw<Array<{ flagged: number; overlooked: number; never: number }>>(Prisma.sql`${base}
      SELECT count(*)::int AS flagged, count(*) FILTER (WHERE n12 = 0)::int AS overlooked, count(*) FILTER (WHERE last_on IS NULL)::int AS never FROM flagged`),
    client.$queryRaw<MayorSummary['byBarangay']>(Prisma.sql`${base}
      SELECT person_brgy_code AS code, barangay AS name, count(*)::int AS flagged, count(*) FILTER (WHERE n12 = 0)::int AS overlooked
      FROM flagged GROUP BY 1, 2 ORDER BY overlooked DESC, flagged DESC, name`),
    client.$queryRaw<Array<{ sector: number; living: number; income: number; requests: number }>>(Prisma.sql`${base}
      SELECT count(*) FILTER (WHERE sectors > 0)::int AS sector, count(*) FILTER (WHERE poor_living)::int AS living,
        count(*) FILTER (WHERE income < ${LOW_INCOME})::int AS income, count(*) FILTER (WHERE open_requests > 0)::int AS requests
      FROM flagged WHERE n12 = 0`),
  ]);
  const t = totals[0] ?? { flagged: 0, overlooked: 0, never: 0 };
  const n = byNeed[0] ?? { sector: 0, living: 0, income: 0, requests: 0 };
  return {
    flagged: t.flagged,
    overlooked: t.overlooked,
    neverAssisted: t.never,
    byBarangay,
    byNeed: NEEDS.map((key) => ({ key, label: NEED_LABEL[key], overlooked: n[key] })),
  };
}

export async function listFlagged(client: PrismaClient, f: MayorFilters, page: { limit: number; offset: number }): Promise<{ total: number; items: FlaggedResident[] }> {
  const base = scored();
  const [count, rows] = await Promise.all([
    client.$queryRaw<Array<{ n: number }>>(Prisma.sql`${base} SELECT count(*)::int AS n FROM flagged WHERE ${where(f)}`),
    client.$queryRaw<Row[]>(Prisma.sql`${base}
      SELECT * FROM flagged WHERE ${where(f)}
      ORDER BY urgency DESC, last_on ASC NULLS FIRST, person_lname, person_fname
      LIMIT ${page.limit} OFFSET ${page.offset}`),
  ]);
  return { total: count[0]?.n ?? 0, items: rows.map(toResident) };
}

export type ResidentProfile = FlaggedResident & {
  sex: string | null;
  why: string[];
  household: { head: string; members: number; living: Array<{ label: string; value: string }> };
  assistance: HouseholdRelease[];
  openRequests: Array<{ on: string; concern: string | null; status: string }>;
  // Masked until "Show" (masked() below): only whether each is on record.
  has: { birthdate: boolean; street: boolean };
};

const LIVING_LABEL: Record<string, string> = {
  electricity: 'Electricity', toiletFacility: 'Toilet', drinkingWater: 'Drinking water', waterSource: 'Water source',
};

// One resident, flagged or not (the mayor may open anyone from the list).
export async function residentProfile(client: PrismaClient, personKey: string): Promise<ResidentProfile | null> {
  const [row] = await client.$queryRaw<Row[]>(Prisma.sql`${scored()}
    SELECT s.*, s.need + CASE WHEN s.n12 = 0 THEN 2 ELSE 0 END + CASE WHEN s.last_on IS NULL THEN 1 ELSE 0 END AS urgency
    FROM scored s WHERE s.person_key = ${personKey}::uuid`);
  if (!row) return null;
  const c = await client.citizen.findUnique({
    where: { personKey },
    select: { personSex: true, personBdate: true, personStreet: true, personIsHead: true, personParentKey: true },
  });
  if (!c) return null;
  const hh = c.personIsHead ? personKey : c.personParentKey ?? personKey;
  const [head, members, profile, assistance, requests] = await Promise.all([
    client.citizen.findUnique({ where: { personKey: hh }, select: { personFname: true, personLname: true } }),
    client.citizen.count({ where: { isArchived: false, OR: [{ personKey: hh }, { personParentKey: hh }] } }),
    client.householdProfile.findUnique({ where: { headPersonKey: hh }, select: { electricity: true, toiletFacility: true, drinkingWater: true, waterSource: true } }),
    householdAssistance(client, hh, 50),
    client.$queryRaw<ResidentProfile['openRequests']>(Prisma.sql`
      SELECT to_char(r.created_at, 'YYYY-MM-DD') AS "on", NULLIF(r.data->>'category', '') AS concern, r.data->>'request_status' AS status
      FROM office_record r JOIN office_module m ON m.id = r.module_id
      WHERE m.slug = 'citizen_requests' AND NOT r.is_archived AND r.person_key = ${personKey}::uuid
        AND r.data->>'request_status' IN ('Pending', 'In Progress')
      ORDER BY r.created_at DESC LIMIT 10`),
  ]);
  const base = toResident(row);
  const why: string[] = [];
  if (base.sectors.length) why.push(`${base.sectors.map((s) => SECTOR_LABEL[s]).join(', ')}.`);
  if (row.poor_living) why.push('The household lacks electricity, a safe toilet or safe water.');
  if (row.income !== null && Number(row.income) < LOW_INCOME) why.push(`Monthly income on record (₱${Number(row.income).toLocaleString('en-PH')}) is below the poverty line (₱${LOW_INCOME.toLocaleString('en-PH')}).`);
  if (row.open_requests > 0) why.push(`${row.open_requests} request${row.open_requests === 1 ? '' : 's'} at PACC still open.`);
  why.push(base.lastAssisted === null ? 'The household has never received assistance on record.'
    : base.releases12m === 0 ? `No assistance to the household in the last 12 months (last on ${base.lastAssisted}).`
      : `The household received assistance ${base.releases12m} time${base.releases12m === 1 ? '' : 's'} in the last 12 months.`);
  return {
    ...base,
    sex: c.personSex === 'F' ? 'Female' : c.personSex === 'M' ? 'Male' : c.personSex,
    why,
    household: {
      head: head ? `${head.personFname} ${head.personLname}` : '',
      members,
      living: profile ? Object.entries(LIVING_LABEL).flatMap(([k, label]) => {
        const v = profile[k as keyof typeof profile];
        return v ? [{ label, value: v.replace(/_/g, ' ') }] : [];
      }) : [],
    },
    assistance,
    openRequests: requests,
    has: { birthdate: c.personBdate !== null, street: Boolean(c.personStreet) },
  };
}

// The masked details, for "Show". The caller logs it.
export async function maskedDetails(client: PrismaClient, personKey: string): Promise<{ birthdate: string | null; street: string | null } | null> {
  const c = await client.citizen.findUnique({ where: { personKey }, select: { personBdate: true, personStreet: true } });
  return c ? { birthdate: c.personBdate?.toISOString().slice(0, 10) ?? null, street: c.personStreet } : null;
}

// Fair share, per household (owner, 2026-12-11): needy households that got
// no help in the last 12 months, beside households helped HELPED_MANY or
// more times in that time that the need points above do not flag. The
// second is not proof of anything wrong (a need may simply not be on record
// yet); it says where to look. A household is needy when anyone in it is
// flagged (2 need points or more). Household = the head and members, as in
// the rest of this file; someone in no household counts as their own.
export const HELPED_MANY = 4;
export const FAIRNESS_KINDS = ['needy_no_help', 'helped_not_needy'] as const;
export type FairnessKind = (typeof FAIRNESS_KINDS)[number];

export type FairnessRow = {
  code: string | null;
  name: string | null;
  households: number;
  needy: number;
  needyNoHelp: number;
  helpedMany: number;
  helpedManyNotNeedy: number;
};
export type FairHousehold = {
  headKey: string;
  head: string;
  barangay: string | null;
  members: number;
  releases12m: number;
  lastAssisted: string | null;
  needPoints: number;
};

function households(): Prisma.Sql {
  return Prisma.sql`${scored()},
    units AS (
      SELECT s.hh, bool_or(s.need >= 2) AS needy, max(s.n12) AS n12, max(s.last_on) AS last_on, count(*)::int AS members, max(s.need) AS need
      FROM scored s GROUP BY s.hh
    ),
    homes AS (
      SELECT u.*, h.person_brgy_code AS code, b.name, h.person_fname, h.person_mname, h.person_lname
      FROM units u JOIN "Citizen" h ON h.person_key = u.hh LEFT JOIN barangay b ON b.code = h.person_brgy_code
    )`;
}
const fairWhere = (kind: FairnessKind) => (kind === 'needy_no_help' ? Prisma.sql`needy AND n12 = 0` : Prisma.sql`NOT needy AND n12 >= ${HELPED_MANY}`);

export async function fairness(client: PrismaClient, barangayCode?: string): Promise<{ totals: FairnessRow; byBarangay: FairnessRow[] }> {
  const rows = await client.$queryRaw<FairnessRow[]>(Prisma.sql`${households()}
    SELECT code, name, count(*)::int AS households, count(*) FILTER (WHERE needy)::int AS needy,
      count(*) FILTER (WHERE ${fairWhere('needy_no_help')})::int AS "needyNoHelp",
      count(*) FILTER (WHERE n12 >= ${HELPED_MANY})::int AS "helpedMany",
      count(*) FILTER (WHERE ${fairWhere('helped_not_needy')})::int AS "helpedManyNotNeedy"
    FROM homes WHERE ${barangayCode ? Prisma.sql`code = ${barangayCode}` : Prisma.sql`TRUE`}
    GROUP BY code, name ORDER BY name NULLS LAST`);
  const sum = (k: keyof Omit<FairnessRow, 'code' | 'name'>) => rows.reduce((n, r) => n + r[k], 0);
  return {
    totals: { code: null, name: null, households: sum('households'), needy: sum('needy'), needyNoHelp: sum('needyNoHelp'), helpedMany: sum('helpedMany'), helpedManyNotNeedy: sum('helpedManyNotNeedy') },
    byBarangay: rows,
  };
}

export async function listFairness(client: PrismaClient, kind: FairnessKind, barangayCode: string | undefined, page: { limit: number; offset: number }): Promise<{ total: number; items: FairHousehold[] }> {
  const where = Prisma.sql`${fairWhere(kind)}${barangayCode ? Prisma.sql` AND code = ${barangayCode}` : Prisma.empty}`;
  const [count, rows] = await Promise.all([
    client.$queryRaw<Array<{ n: number }>>(Prisma.sql`${households()} SELECT count(*)::int AS n FROM homes WHERE ${where}`),
    client.$queryRaw<Array<{ hh: string; person_fname: string; person_mname: string | null; person_lname: string; name: string | null; members: number; n12: number; last_on: Date | null; need: number }>>(Prisma.sql`${households()}
      SELECT hh, person_fname, person_mname, person_lname, name, members, n12, last_on, need FROM homes WHERE ${where}
      ORDER BY ${kind === 'needy_no_help' ? Prisma.sql`need DESC, last_on ASC NULLS FIRST` : Prisma.sql`n12 DESC, need ASC`}, person_lname, person_fname
      LIMIT ${page.limit} OFFSET ${page.offset}`),
  ]);
  return {
    total: count[0]?.n ?? 0,
    items: rows.map((r) => ({
      headKey: r.hh,
      head: [r.person_fname, r.person_mname, r.person_lname].filter(Boolean).join(' '),
      barangay: r.name,
      members: r.members,
      releases12m: Number(r.n12),
      lastAssisted: r.last_on ? r.last_on.toISOString().slice(0, 10) : null,
      needPoints: Number(r.need),
    })),
  };
}
