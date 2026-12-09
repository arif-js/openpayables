import { PrismaClient } from '@prisma/client';

function resolveDatabaseUrl(): string {
  const raw = (process.env.DATABASE_URL || '').trim();

  // On Vercel's read-only serverless filesystem, SQLite must live in /tmp
  if (process.env.VERCEL) {
    if (!raw || (raw.startsWith('file:') && !raw.startsWith('file:/tmp/'))) {
      const tmpUrl = 'file:/tmp/openpayables.db';
      process.env.DATABASE_URL = tmpUrl;
      return tmpUrl;
    }
  }

  if (!raw) {
    const localDefault = 'file:./dev.db';
    process.env.DATABASE_URL = localDefault;
    return localDefault;
  }

  return raw;
}

export const resolvedDatabaseUrl = resolveDatabaseUrl();

const globalForPrisma = global as unknown as { prisma: PrismaClient };

export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    datasources: {
      db: { url: resolvedDatabaseUrl },
    },
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
