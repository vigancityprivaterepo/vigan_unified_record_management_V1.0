-- Changing your own password (routes/auth.ts) also writes updated_at, which
-- Prisma sets on every update (@updatedAt).
GRANT UPDATE ("updated_at") ON "staff_account" TO app_service;
