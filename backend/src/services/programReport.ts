import { Prisma, type PrismaClient } from '@prisma/client';

// Summary report for one program over a date range: the counts most agency
// reports are built from. Not an official form; official layouts can be
// added once the offices supply them.
//
// - Period: records registered (created_at) from `from` to `to`, inclusive.
// - Person details come from the linked registry citizen, or, for records
//   saved without a link, from the name the office recorded.
// - Age group at the end of the period: children 0-17, adults 18-59,
//   seniors 60+.
// - The program's own fields: a breakdown for every choice and yes/no field
//   (Category, Type, Barangay on a list of establishments), and totals for
//   number fields. For a program that doesn't collect a person (a list of
//   businesses or lots) these are the whole report; sex, age group and the
//   registry don't apply (owner, 2026-10-23).
// - Optionally one two-way table of two choice fields (Category by Barangay).
// Counts only; no names.

type Count = { name: string; count: number };
export type ReportField = { key: string; label: string; rows: Count[] };
export type ReportNumber = { key: string; label: string; total: number; filled: number };
export type ReportCross = { rowKey: string; rowLabel: string; colKey: string; colLabel: string; cols: string[]; rows: Array<{ name: string; counts: number[]; total: number }> };

export type ProgramReport = {
  from: string; to: string;
  aboutPeople: boolean;
  total: number; people: number; notLinked: number; sample: number;
  bySex: Array<{ name: string; count: number }>;
  byAge: Array<{ name: string; count: number }>;
  byBarangay: Array<{ name: string; count: number }>;
  byMonth: Array<{ month: string; count: number }>;
  byField: ReportField[];
  numbers: ReportNumber[];
  cross: ReportCross | null;
};

const GROUPABLE = ['SELECT', 'BOOLEAN', 'MULTISELECT'];
const NOT_RECORDED = 'Not recorded';

// A record's value(s) for one field, as the text a person reads: MULTISELECT
// gives one row per choice, BOOLEAN Yes/No, empty "Not recorded".
function valueSql(key: string, fieldType: string): Prisma.Sql {
  if (fieldType === 'MULTISELECT') {
    return Prisma.sql`v.val FROM rec LEFT JOIN LATERAL (SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(rec.data->${key}) = 'array' THEN rec.data->${key} ELSE '[]'::jsonb END) AS val) v ON true`;
  }
  if (fieldType === 'BOOLEAN') {
    return Prisma.sql`CASE rec.data->>${key} WHEN 'true' THEN 'Yes' WHEN 'false' THEN 'No' END AS val FROM rec`;
  }
  return Prisma.sql`NULLIF(btrim(rec.data->>${key}), '') AS val FROM rec`;
}

// Options in the order the office set them, then anything else, "Not recorded"
// last. A long list (39 barangays) reads better busiest first.
function ordered(rows: Array<{ name: string | null; count: number }>, options: string[], fieldType: string): Count[] {
  const order = fieldType === 'BOOLEAN' ? ['Yes', 'No'] : options.length > 12 ? [] : options;
  const rank = (n: string | null) => (n === null ? Number.MAX_SAFE_INTEGER : order.includes(n) ? order.indexOf(n) : order.length);
  return [...rows]
    .sort((a, b) => rank(a.name) - rank(b.name) || b.count - a.count || String(a.name).localeCompare(String(b.name)))
    .map((r) => ({ name: r.name ?? NOT_RECORDED, count: r.count }));
}

export async function programReport(
  client: PrismaClient, moduleId: string, from: string, to: string, opts: { cross?: [string, string] } = {},
): Promise<ProgramReport> {
  const [mod, fieldDefs] = await Promise.all([
    client.officeModule.findUniqueOrThrow({ where: { id: moduleId }, select: { collectPersonInfo: true } }),
    client.officeFormField.findMany({ where: { moduleId }, orderBy: { sortOrder: 'asc' }, select: { key: true, label: true, fieldType: true, options: true } }),
  ]);
  const base = Prisma.sql`
    WITH rec AS (
      SELECT r.record_key, r.person_key, r.created_at, r.data, r.data->>'_sample' = 'true' AS sample,
        COALESCE(NULLIF(upper(c.person_sex), ''), NULLIF(upper(r.unresolved_person->>'sex'), '')) AS sex,
        COALESCE(c.person_bdate,
          CASE WHEN r.unresolved_person->>'bdate' ~ '^\\d{4}-\\d{2}-\\d{2}' THEN left(r.unresolved_person->>'bdate', 10)::date END) AS bdate,
        b.name AS barangay
      FROM office_record r
      LEFT JOIN "Citizen" c ON c.person_key = r.person_key
      LEFT JOIN barangay b ON b.code = c.person_brgy_code
      WHERE r.module_id = ${moduleId}::uuid AND NOT r.is_archived
        AND r.created_at >= ${from}::date AND r.created_at < (${to}::date + interval '1 day')
    )`;
  const [totals, sex, age, brgy, month] = await Promise.all([
    client.$queryRaw<Array<{ total: number; people: number; not_linked: number; sample: number }>>(Prisma.sql`${base}
      SELECT COUNT(*)::int AS total, COUNT(DISTINCT person_key)::int AS people,
        COUNT(*) FILTER (WHERE person_key IS NULL)::int AS not_linked, COUNT(*) FILTER (WHERE sample)::int AS sample FROM rec`),
    client.$queryRaw<Array<{ name: string; count: number }>>(Prisma.sql`${base}
      SELECT CASE sex WHEN 'M' THEN 'Male' WHEN 'F' THEN 'Female' ELSE 'Not recorded' END AS name, COUNT(*)::int AS count
      FROM rec GROUP BY 1 ORDER BY 1`),
    client.$queryRaw<Array<{ name: string; count: number }>>(Prisma.sql`${base}
      SELECT CASE WHEN bdate IS NULL THEN 'Not recorded'
                  WHEN date_part('year', age(${to}::date, bdate)) < 18 THEN 'Children (0-17)'
                  WHEN date_part('year', age(${to}::date, bdate)) < 60 THEN 'Adults (18-59)'
                  ELSE 'Seniors (60+)' END AS name, COUNT(*)::int AS count
      FROM rec GROUP BY 1`),
    client.$queryRaw<Array<{ name: string | null; count: number }>>(Prisma.sql`${base}
      SELECT barangay AS name, COUNT(*)::int AS count FROM rec GROUP BY 1 ORDER BY 2 DESC, 1`),
    client.$queryRaw<Array<{ month: string; count: number }>>(Prisma.sql`${base}
      SELECT to_char(date_trunc('month', created_at), 'YYYY-MM') AS month, COUNT(*)::int AS count FROM rec GROUP BY 1 ORDER BY 1`),
  ]);
  const groupable = fieldDefs.filter((f) => GROUPABLE.includes(f.fieldType));
  const numberFields = fieldDefs.filter((f) => f.fieldType === 'NUMBER');
  const [fieldRows, numberRows] = await Promise.all([
    Promise.all(groupable.map((f) => client.$queryRaw<Array<{ name: string | null; count: number }>>(Prisma.sql`${base}
      SELECT val AS name, COUNT(*)::int AS count FROM (SELECT ${valueSql(f.key, f.fieldType)}) x GROUP BY 1`))),
    Promise.all(numberFields.map((f) => client.$queryRaw<Array<{ total: number | null; filled: number }>>(Prisma.sql`${base}
      SELECT SUM(CASE WHEN rec.data->>${f.key} ~ '^-?[0-9]+([.][0-9]+)?$' THEN (rec.data->>${f.key})::numeric END)::float8 AS total,
        COUNT(*) FILTER (WHERE rec.data->>${f.key} ~ '^-?[0-9]+([.][0-9]+)?$')::int AS filled FROM rec`))),
  ]);

  let cross: ReportCross | null = null;
  const rowDef = opts.cross && groupable.find((f) => f.key === opts.cross![0]);
  const colDef = opts.cross && groupable.find((f) => f.key === opts.cross![1]);
  if (rowDef && colDef && rowDef.key !== colDef.key) {
    const cells = await client.$queryRaw<Array<{ r: string | null; c: string | null; count: number }>>(Prisma.sql`${base}
      , a AS (SELECT rec.record_key, ${valueSql(rowDef.key, rowDef.fieldType)}), b AS (SELECT rec.record_key, ${valueSql(colDef.key, colDef.fieldType)})
      SELECT a.val AS r, b.val AS c, COUNT(*)::int AS count FROM a JOIN b ON a.record_key = b.record_key GROUP BY 1, 2`);
    const total = (pick: 'r' | 'c', name: string | null) => cells.filter((x) => x[pick] === name).reduce((n, x) => n + x.count, 0);
    const rowNames = ordered([...new Set(cells.map((x) => x.r))].map((n) => ({ name: n, count: total('r', n) })), rowDef.options, rowDef.fieldType);
    const colNames = ordered([...new Set(cells.map((x) => x.c))].map((n) => ({ name: n, count: total('c', n) })), colDef.options, colDef.fieldType);
    const raw = (n: string) => (n === NOT_RECORDED ? null : n);
    cross = {
      rowKey: rowDef.key, rowLabel: rowDef.label, colKey: colDef.key, colLabel: colDef.label,
      cols: colNames.map((c) => c.name),
      rows: rowNames.map((r) => {
        const counts = colNames.map((c) => cells.find((x) => x.r === raw(r.name) && x.c === raw(c.name))?.count ?? 0);
        return { name: r.name, counts, total: counts.reduce((a, b) => a + b, 0) };
      }),
    };
  }

  const t = totals[0] ?? { total: 0, people: 0, not_linked: 0, sample: 0 };
  const ageOrder = ['Children (0-17)', 'Adults (18-59)', 'Seniors (60+)', 'Not recorded'];
  return {
    from, to,
    aboutPeople: mod.collectPersonInfo,
    total: t.total, people: t.people, notLinked: t.not_linked, sample: t.sample,
    bySex: sex,
    byAge: ageOrder.map((name) => ({ name, count: age.find((a) => a.name === name)?.count ?? 0 })).filter((a) => a.count > 0 || a.name !== 'Not recorded'),
    byBarangay: brgy.map((b) => ({ name: b.name ?? 'No barangay', count: b.count })),
    byMonth: month,
    byField: groupable.map((f, i) => ({ key: f.key, label: f.label, rows: ordered(fieldRows[i] ?? [], f.options, f.fieldType) })),
    numbers: numberFields.map((f, i) => ({ key: f.key, label: f.label, total: numberRows[i]?.[0]?.total ?? 0, filled: numberRows[i]?.[0]?.filled ?? 0 })),
    cross,
  };
}
