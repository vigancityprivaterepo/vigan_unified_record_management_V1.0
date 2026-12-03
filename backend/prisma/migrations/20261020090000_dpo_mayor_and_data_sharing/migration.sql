-- Two oversight accounts (RA 10173): the Data Protection Officer and the
-- city mayor. Both read everything, names included; neither changes a
-- citizen record. The administrator, in turn, no longer sees personal
-- information (middleware/auth.ts). Like 'viewer', neither is a Postgres
-- login role: they read through the admin connection and the app enforces
-- what they may do.
ALTER TYPE "StaffRole" ADD VALUE IF NOT EXISTS 'dpo';
ALTER TYPE "StaffRole" ADD VALUE IF NOT EXISTS 'mayor';

-- Data sharing between offices, decided by the DPO.
CREATE TABLE "data_share" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "requesting_office_id" UUID NOT NULL,
    "module_id" UUID NOT NULL,
    "barangay_code" VARCHAR(10),
    "purpose" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "days" INTEGER NOT NULL DEFAULT 30,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "requested_by" UUID NOT NULL,
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ,
    "decision_note" TEXT,
    "expires_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "data_share_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "data_share_office_fkey" FOREIGN KEY ("requesting_office_id") REFERENCES "office"("id"),
    CONSTRAINT "data_share_module_fkey" FOREIGN KEY ("module_id") REFERENCES "office_module"("id"),
    CONSTRAINT "data_share_mode_check" CHECK ("mode" IN ('export', 'access')),
    CONSTRAINT "data_share_status_check" CHECK ("status" IN ('pending', 'approved', 'refused', 'revoked')),
    CONSTRAINT "data_share_days_check" CHECK ("days" BETWEEN 1 AND 365)
);
CREATE INDEX "data_share_requesting_office_id_idx" ON "data_share" ("requesting_office_id");

-- No DELETE for anyone: the table is the record of what was shared.
-- Offices file requests; the DPO decides through the admin connection.
GRANT SELECT, INSERT, UPDATE ON "data_share" TO admin;
GRANT SELECT, INSERT ON "data_share" TO office_staff;
