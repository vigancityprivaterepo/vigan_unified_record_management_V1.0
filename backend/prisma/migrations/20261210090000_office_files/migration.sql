-- Office files: each office's own documents (memos, letters, reports,
-- contracts, scans), apart from the records it keeps about citizens. One
-- level of folders. Nothing is deleted: archiving hides a file or folder and
-- the stored file stays, so neither table is granted DELETE.
CREATE TABLE "office_folder" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "office_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "created_by" UUID,
    CONSTRAINT "office_folder_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "office_folder_name_check" CHECK (length(btrim("name")) BETWEEN 1 AND 80)
);

CREATE TABLE "office_file" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "office_id" UUID NOT NULL,
    "folder_id" UUID,
    "title" TEXT NOT NULL,
    "doc_type" TEXT NOT NULL,
    "doc_date" DATE,
    "reference_no" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "object_key" TEXT NOT NULL,
    "original_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    CONSTRAINT "office_file_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "office_file_size_check" CHECK ("size_bytes" >= 0)
);

CREATE INDEX "office_folder_office_id_idx" ON "office_folder"("office_id");
-- Two folders of one office never share a name, archived ones aside.
CREATE UNIQUE INDEX "office_folder_office_name_key" ON "office_folder"("office_id", lower("name")) WHERE NOT "is_archived";
CREATE INDEX "office_file_office_id_created_at_idx" ON "office_file"("office_id", "created_at" DESC);
CREATE INDEX "office_file_folder_id_idx" ON "office_file"("folder_id");

ALTER TABLE "office_folder" ADD CONSTRAINT "office_folder_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "office_file" ADD CONSTRAINT "office_file_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "office_file" ADD CONSTRAINT "office_file_folder_id_fkey" FOREIGN KEY ("folder_id") REFERENCES "office_folder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Offices keep their own files (routes/officeFiles.ts limits each office to
-- its own). The DPO and the mayor read through the admin connection; the
-- administrator's own sessions are refused by middleware/auth.ts.
GRANT SELECT, INSERT, UPDATE ON "office_folder", "office_file" TO office_staff;
GRANT SELECT, INSERT, UPDATE ON "office_folder", "office_file" TO admin;
