// One-time load of the City Tourism Office's establishment lists (the
// tourismdatas/*.xlsx files: registered businesses from the permit lists and
// DOT-accredited enterprises) under City Tourism: two programs, Registered
// Establishments and DOT Accreditations, each list told apart by a category
// field (owner decision 2026-10-22; one program per list was too many).
//
// The spreadsheets are read and cleaned beforehand into one JSON file of
// programs, fields and rows (duplicates merged, barangays matched, leading
// zeros of mobile numbers restored). This script creates each program and
// its fields the way the Offices page does, then saves the rows through the
// same bulk import as the Import button (services/officeImport.ts): same
// validation, same audit entries, data._importBatch on every record.
//
// None of these programs collects a person: the lists name businesses (and
// for tour guides, a name with no birthdate to match on), so the records
// stand on their own, like the Assessor's EGAPS list.
//
// A program that already exists and has records is left alone, so running
// this twice does not load the rows twice.
//
// Usage (DATABASE_URL must be the migration-owner connection, same as the
// other scripts/*.ts files):
//   npx tsx --env-file=.env scripts/importTourismData.ts <tourism.json> <actor username> [--dry-run]
import { readFileSync } from 'node:fs';
import type { OfficeFieldType } from '@prisma/client';
import { insertAuditLog } from '../src/lib/auditLog';
import { prisma } from '../src/lib/prisma';
import { MAX_ROWS_PER_REQUEST, runImport } from '../src/services/officeImport';

type FieldSpec = { key: string; label: string; fieldType: OfficeFieldType; options: string[]; isRequired: boolean };
type ModuleSpec = { name: string; slug: string; source: string; fields: FieldSpec[]; rows: Array<Record<string, string>> };

const OFFICE_SLUG = 'city_tourism';

async function main(): Promise<void> {
  const [file, username] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const dryRun = process.argv.includes('--dry-run');
  if (!file || !username) throw new Error('Usage: importTourismData.ts <tourism.json> <actor username> [--dry-run]');
  const specs = JSON.parse(readFileSync(file, 'utf-8')) as ModuleSpec[];
  const actor = await prisma.staffAccount.findUniqueOrThrow({ where: { username }, select: { id: true, role: true } });
  const office = await prisma.office.findUniqueOrThrow({ where: { slug: OFFICE_SLUG } });
  const audit = { actorUserId: actor.id, actorRole: actor.role };

  for (const spec of specs) {
    let mod = await prisma.officeModule.findUnique({ where: { officeId_slug: { officeId: office.id, slug: spec.slug } } });
    if (mod && (await prisma.officeRecord.count({ where: { moduleId: mod.id } })) > 0) {
      console.log(`${spec.name}: already has records, left alone`);
      continue;
    }
    if (dryRun) {
      console.log(`${spec.name}: would create with ${spec.fields.length} fields and import ${spec.rows.length} rows`);
      continue;
    }
    if (!mod) {
      const maxSort = await prisma.officeModule.aggregate({ where: { officeId: office.id }, _max: { sortOrder: true } });
      mod = await prisma.officeModule.create({
        data: {
          officeId: office.id, name: spec.name, slug: spec.slug, sortOrder: (maxSort._max.sortOrder ?? -1) + 1,
          collectPersonInfo: false, requiresCitizenLink: false,
          collectSex: false, collectCivilStatus: false, collectStreet: false, collectBarangay: false,
        },
      });
      await insertAuditLog(prisma, {
        tableName: 'office_module', recordId: mod.id, action: 'insert', ...audit,
        changedFields: { officeId: office.id, name: mod.name, slug: mod.slug, source: spec.source },
      });
      for (const [i, f] of spec.fields.entries()) {
        const field = await prisma.officeFormField.create({
          data: { moduleId: mod.id, key: f.key, label: f.label, fieldType: f.fieldType, options: f.options, isRequired: f.isRequired, sortOrder: i },
        });
        await insertAuditLog(prisma, {
          tableName: 'office_form_field', recordId: field.id, action: 'insert', ...audit,
          changedFields: { moduleId: mod.id, key: field.key, label: field.label, fieldType: field.fieldType },
        });
      }
    }

    const intakeModule = { id: mod.id, slug: mod.slug, requiresCitizenLink: false, collectPersonInfo: false };
    const outcomes = new Map<string, number>();
    let batchId: string | undefined;
    for (let start = 0; start < spec.rows.length; start += MAX_ROWS_PER_REQUEST) {
      const chunk = spec.rows.slice(start, start + MAX_ROWS_PER_REQUEST).map((fields) => ({ fields }));
      const result = await runImport(prisma, intakeModule, chunk, { dryRun: false, batchId, actor: { userId: actor.id, role: actor.role } });
      batchId = result.batchId;
      for (const r of result.results) {
        outcomes.set(r.outcome, (outcomes.get(r.outcome) ?? 0) + 1);
        if (r.errors?.length) console.log(`  row ${start + r.row + 1}: ${r.outcome}: ${r.errors.join('; ')}`);
      }
    }
    console.log(`${spec.name}: ${[...outcomes].map(([k, n]) => `${n} ${k}`).join(', ')} (batch ${batchId})`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
