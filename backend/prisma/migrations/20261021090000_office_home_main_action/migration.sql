-- The office Home page's main action: which program its one main button
-- registers into. Null = decide from the office's programs. Covered by the
-- existing table-level grants on office.
ALTER TABLE "office" ADD COLUMN "home_main_module_id" UUID;
ALTER TABLE "office" ADD CONSTRAINT "office_home_main_module_fkey"
  FOREIGN KEY ("home_main_module_id") REFERENCES "office_module"("id") ON DELETE SET NULL;
