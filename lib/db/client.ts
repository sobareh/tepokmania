import "server-only";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import type { PoolConfig } from "mariadb";
import { PrismaClient } from "@/lib/db/generated/client";
import { databaseErrorCodes } from "./diagnostics";
import { runtimeDatabaseOptions } from "./options";

const handles = globalThis as typeof globalThis & { tepokmaniaDb?: PrismaClient };

export function createDatabaseClient(options: PoolConfig, connectionLimit = 2) {
  let lastError = "";
  let lastLoggedAt = 0;
  const adapter = new PrismaMariaDb({
    ...options, connectionLimit, minimumIdle: 0, idleTimeout: 30,
    logger: { error(error) {
      const codes = databaseErrorCodes(error);
      const key = codes.join("/");
      const now = Date.now();
      if (!key || (key === lastError && now - lastLoggedAt < 10_000)) return;
      lastError = key;
      lastLoggedAt = now;
      console.warn({ event: "database_driver_error", codes });
    } },
  }, { database: options.database });
  return new PrismaClient({ adapter, transactionOptions: { maxWait: 15_000, timeout: 30_000 } });
}

export function db() {
  return handles.tepokmaniaDb ??= createDatabaseClient(runtimeDatabaseOptions());
}

// Keep database error details out of errors reported by Next.js SSR.
export async function readDatabase<T>(operation: string, read: () => PromiseLike<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    console.warn({ event: "database_read_failed", operation, codes: databaseErrorCodes(error) });
    throw new Error("Database operation unavailable.");
  }
}
