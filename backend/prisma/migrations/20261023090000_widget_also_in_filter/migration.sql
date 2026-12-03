-- Charts: "only people also in <program>" (seniors who received AICS).
-- Covered by the existing table-level grants on dashboard_widget. A program
-- deleted later just drops the filter.
ALTER TABLE "dashboard_widget" ADD COLUMN "filter_also_in_module_id" UUID;
ALTER TABLE "dashboard_widget" ADD CONSTRAINT "dashboard_widget_filter_also_in_module_id_fkey"
  FOREIGN KEY ("filter_also_in_module_id") REFERENCES "office_module"("id") ON DELETE SET NULL ON UPDATE CASCADE;
