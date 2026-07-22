import { PrismaClient } from "@prisma/client";

// Reuse a single PrismaClient across hot reloads in dev, so each edit to a
// Server Component doesn't open a fresh pool of DB connections.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
