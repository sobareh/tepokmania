import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import type { EventEmitter } from "node:events";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { createPool, type Pool } from "mariadb";
import { PrismaClient } from "@/lib/db/generated/client";
import { AppError } from "@/lib/errors";
import { databaseFailure, elapsedMs } from "./diagnostics";
import { databaseOptions } from "./options";

const transactionOptions = { maxWait: 15_000, timeout: 30_000 };
const operationContext = new AsyncLocalStorage<string>();
const handles = globalThis as typeof globalThis & { tepokmaniaDatabase?: ReturnType<typeof createRuntimeDatabase> };

export function createDatabaseClient(address: string | undefined, config?: Parameters<typeof databaseOptions>[1]) {
  return new PrismaClient({ adapter: new PrismaMariaDb(databaseOptions(address, config)), transactionOptions });
}

function poolStats(pool: Pool, limit: number) {
  return { limit, active: pool.activeConnections(), idle: pool.idleConnections(), queued: pool.taskQueueSize() };
}

function failureCategory(error: unknown, pool?: ReturnType<typeof poolStats>) {
  const category = databaseFailure(error);
  return category === "pool_acquire_timeout" && pool && pool.active >= pool.limit && pool.idle === 0
    ? "pool_exhausted" : category;
}

function createRuntimeDatabase() {
  const options = databaseOptions(process.env.DATABASE_URL, {
    caBase64: process.env.DATABASE_CA_PEM_BASE64 || undefined,
    limit: process.env.DATABASE_CONNECTION_LIMIT ? Number(process.env.DATABASE_CONNECTION_LIMIT) : process.env.VERCEL === "1" ? 2 : 5,
  });
  const pool = createPool({ ...options, connectTimeout: 5_000, acquireTimeout: 12_000,
    socketTimeout: 35_000, idleTimeout: 30, minimumIdle: 0, prepareCacheLength: 0 });
  const stats = () => poolStats(pool, options.connectionLimit);
  const lastConnectionLog = new Map<string, number>();
  const connectionError = (error: unknown) => {
    const category = databaseFailure(error);
    const now = Date.now();
    if (now - (lastConnectionLog.get(category) ?? 0) < 30_000) return;
    lastConnectionLog.set(category, now);
    console.warn({ event: "db_connection_failed", category, pool: stats() });
  };
  // The driver emits errors, but its Pool declaration omits this event.
  (pool as Pool & EventEmitter).on("error", connectionError);
  const client = new PrismaClient({
    adapter: new PrismaMariaDb(pool, { database: options.database, disposeExternalPool: true, onConnectionError: connectionError }),
    transactionOptions,
    log: [{ emit: "event", level: "query" }],
  });
  client.$on("query", ({ duration }) => {
    if (duration >= 1_000) console.warn({ event: "db_slow_query", operation: operationContext.getStore() ?? "prisma.query", durationMs: duration, pool: stats() });
  });
  return { client, pool, stats };
}

function runtimeDatabase() {
  if (!handles.tepokmaniaDatabase || handles.tepokmaniaDatabase.pool.closed) handles.tepokmaniaDatabase = createRuntimeDatabase();
  return handles.tepokmaniaDatabase;
}

export function db(): PrismaClient {
  return runtimeDatabase().client;
}

export async function observeDatabase<T>(operation: string, run: () => PromiseLike<T>, keepOriginalError = false): Promise<T> {
  const start = performance.now();
  try {
    return await operationContext.run(operation, async () => await run());
  } catch (error) {
    if (!(error instanceof AppError)) {
      const pool = handles.tepokmaniaDatabase?.stats();
      const category = failureCategory(error, pool);
      console.warn({ event: "db_operation_failed", operation, category, durationMs: elapsedMs(start), pool });
      if (!keepOriginalError) throw new Error("Database operation unavailable.");
    }
    throw error;
  }
}

export async function checkDatabaseHealth() {
  const started = performance.now();
  let acquireMs: number | null = null;
  let queryStarted: number | null = null;
  try {
    const connection = await runtimeDatabase().pool.getConnection();
    acquireMs = elapsedMs(started);
    try {
      queryStarted = performance.now();
      await connection.query("SELECT 1");
      const queryMs = elapsedMs(queryStarted);
      return { ok: true as const, acquireMs, queryMs };
    } finally {
      await connection.release();
    }
  } catch (error) {
    const pool = handles.tepokmaniaDatabase?.stats();
    const category = failureCategory(error, pool);
    const result = { ok: false as const, category, acquireMs: acquireMs ?? elapsedMs(started), queryMs: queryStarted === null ? null : elapsedMs(queryStarted) };
    console.warn({ event: "db_health_failed", ...result, pool });
    return result;
  }
}
