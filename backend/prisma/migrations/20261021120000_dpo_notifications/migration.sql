-- DPO notifications (services/accessNotifications.ts): when the account last
-- opened its notifications, for the unread count. Covered by the existing
-- table-level grants on staff_account.
ALTER TABLE "staff_account" ADD COLUMN "notifications_seen_at" TIMESTAMPTZ;

-- The notifications read the newest audit log entries first.
CREATE INDEX "audit_log_timestamp_idx" ON "audit_log" ("timestamp" DESC);
