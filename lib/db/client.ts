import "server-only";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@/lib/db/generated/client";
import { databaseOptions } from "./options";

const handles = globalThis as typeof globalThis & { tepokmaniaDb?: PrismaClient };

export function createDatabaseClient(address: string | undefined, config?: Parameters<typeof databaseOptions>[1]) {
  return new PrismaClient({ adapter: new PrismaMariaDb(databaseOptions(address, config)) });
}

export function db() {
  return handles.tepokmaniaDb ??= createDatabaseClient(process.env.DATABASE_URL, {
    caBase64: process.env.DATABASE_CA_PEM_BASE64 || undefined,
    limit: process.env.DATABASE_CONNECTION_LIMIT ? Number(process.env.DATABASE_CONNECTION_LIMIT) : process.env.VERCEL === "1" ? 2 : 5,
    requireTls: process.env.VERCEL === "1",
  });
}
