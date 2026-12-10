import { PrismaClient, type StaffRole } from '@prisma/client';
import { env } from '../env';
import { TRANSACTION_OPTIONS } from './prisma';

// One PrismaClient (one connection pool) per RBAC role, created lazily and
// reused -- office route handlers use the client matching the
// authenticated session's role, so every citizen-domain query actually
// runs under that role's Postgres grants, not the migration-owner
// superuser. StaffRole's four values are a subset of env's five DbRole
// values (everything except app_service, which is auth-subsystem only).
const clients = new Map<StaffRole, PrismaClient>();

// 'viewer', 'dpo' and 'mayor' have no Postgres role of their own. The routes
// they reach were written for admin, and middleware/auth.ts limits them to
// reading (the DPO also answers data requests and decides data sharing), so
// they go through the admin connection.
export function getPrismaForRole(role: StaffRole): PrismaClient {
  const dbRole = role === 'viewer' || role === 'dpo' || role === 'mayor' ? 'admin' : role;
  let client = clients.get(dbRole);
  if (!client) {
    client = new PrismaClient({ datasources: { db: { url: env.databaseUrlForRole(dbRole) } }, transactionOptions: TRANSACTION_OPTIONS });
    clients.set(dbRole, client);
  }
  return client;
}
