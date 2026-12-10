import { PrismaClient } from '@prisma/client';
import { env } from '../env';

// Interactive transaction limits for every client. Prisma's default 5 s is
// too tight here: office_record and citizen carry GIN trigram indexes, and
// when an index's pending list fills, the insert that fills it flushes the
// whole list on the spot -- a one-off pause of several seconds that made an
// otherwise fine save (or an AICS pull) fail with "Transaction already closed".
export const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 30_000 } as const;

export const prisma = new PrismaClient({
  datasources: { db: { url: env.databaseUrl } },
  transactionOptions: TRANSACTION_OPTIONS,
});
