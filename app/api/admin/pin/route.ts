import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { createGrant, grantCookie, securityConfig, verifyPin } from "@/lib/security/grant";
import { checkLimitedPin, clientDigest, clientIdentity } from "@/lib/security/limiter";
import { errorResponse, privateHeaders, readJson, sameOrigin } from "@/lib/security/request";
import { pinSchema } from "@/lib/validation";

export const runtime = "nodejs";
const schema = z.strictObject({ pin: pinSchema });

export async function POST(request: Request) {
  try {
    const origin = sameOrigin(request);
    const config = securityConfig();
    const identity = clientIdentity(request.headers, origin);
    const candidate = schema.safeParse(await readJson(request));
    const outcome = await checkLimitedPin(clientDigest(identity, config.secret), async () =>
      candidate.success && verifyPin(candidate.data.pin, config));
    if (!outcome.allowed) throw new AppError(429, "PIN_RATE_LIMIT", "Terlalu banyak percobaan PIN. Coba lagi nanti.", { retryAfter: outcome.retryAfter });
    if (!candidate.success) throw new AppError(422, "PIN_FORMAT", "PIN harus terdiri dari empat angka.");
    if (!outcome.valid) throw new AppError(401, "PIN_INVALID", "PIN salah. Coba lagi.");
    const response = NextResponse.json({ ok: true }, { headers: privateHeaders });
    const cookie = grantCookie();
    response.cookies.set(cookie.name, createGrant(config.secret), cookie.options);
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
