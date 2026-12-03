-- Set when someone other than the person knows the account's password: the
-- administrator reset a DPO or mayor password, or a DPO switched one on. The
-- person must choose a new password at their next sign-in (routes/auth.ts).
ALTER TABLE "staff_account" ADD COLUMN "must_change_password" BOOLEAN NOT NULL DEFAULT false;

-- Changing your own password happens on the sign-in path (app_service, which
-- otherwise only reads staff_account). Just these two columns.
GRANT UPDATE ("password_hash", "must_change_password") ON "staff_account" TO app_service;
