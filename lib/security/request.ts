import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { databaseErrorCodes } from "@/lib/db/diagnostics";
import { AppError } from "@/lib/errors";
import { checkGrant, grantCookie, securityConfig } from "./grant";

const maxBody = 32 * 1024;
export const privateHeaders = { "Cache-Control": "no-store" };

export async function hasGrant() {
  try {
    const { secret } = securityConfig();
    return checkGrant((await cookies()).get(grantCookie().name)?.value, secret);
  } catch {
    return false;
  }
}

export function sameOrigin(request: Request) {
  const configured = process.env.APP_ORIGIN;
  let origin: URL;
  try {
    origin = new URL(configured ?? "");
    if (!["http:", "https:"].includes(origin.protocol) || origin.origin !== configured) throw new Error();
    if (origin.protocol !== "https:" && !["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname)) throw new Error();
  } catch {
    throw new AppError(503, "ORIGIN_CONFIG", "Akses admin belum tersedia.");
  }
  if (request.headers.get("origin") !== origin.origin) {
    throw new AppError(403, "INVALID_ORIGIN", "Permintaan harus berasal dari Tepokmania.");
  }
  return origin.origin;
}

export async function readJson(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new AppError(415, "CONTENT_TYPE", "Gunakan data JSON.");
  }
  if (Number(request.headers.get("content-length")) > maxBody || !request.body) {
    throw new AppError(400, "INVALID_BODY", "Data permintaan tidak valid.");
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBody) {
        await reader.cancel();
        throw new AppError(413, "BODY_TOO_LARGE", "Data permintaan terlalu besar.");
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(400, "INVALID_JSON", "Data permintaan tidak valid.");
  } finally {
    reader.releaseLock();
  }
}

export function errorResponse(error: unknown) {
  if (error instanceof AppError) {
    const headers = new Headers(privateHeaders);
    if (error.data?.retryAfter) headers.set("Retry-After", String(error.data.retryAfter));
    return NextResponse.json({ code: error.code, message: error.message, ...error.data }, { status: error.status, headers });
  }
  const codes = databaseErrorCodes(error);
  if (codes.length) console.warn({ event: "database_request_failed", codes });
  return NextResponse.json({ code: "UNAVAILABLE", message: "Sistem sedang tidak tersedia. Coba lagi." }, { status: 503, headers: privateHeaders });
}

export function mutation<T>(schema: z.ZodType<T>, save: (input: T) => Promise<{ result: { id: string; amount: string }; replayed: boolean }>) {
  return async (request: Request) => {
    try {
      sameOrigin(request);
      securityConfig();
      if (!(await hasGrant())) throw new AppError(401, "ADMIN_REQUIRED", "Masukkan PIN admin untuk melanjutkan.");
      const input = schema.safeParse(await readJson(request));
      if (!input.success) {
        throw new AppError(422, "INVALID_INPUT", input.error.issues.find((issue) => issue.code === "custom")?.message ?? "Periksa kembali isian transaksi.");
      }
      const { result, replayed } = await save(input.data);
      return NextResponse.json({ ...result, replayed }, { status: replayed ? 200 : 201, headers: privateHeaders });
    } catch (error) {
      return errorResponse(error);
    }
  };
}
