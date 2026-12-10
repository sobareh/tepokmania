import { timingSafeEqual } from "node:crypto";
import { checkDatabaseHealth } from "@/lib/db/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store", "Vercel-CDN-Cache-Control": "no-store" };
const tokenShape = /^[a-f0-9]{64}$/;

export async function GET(request: Request) {
  const expected = process.env.DATABASE_HEALTH_TOKEN;
  const provided = /^Bearer ([a-f0-9]{64})$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!expected || !tokenShape.test(expected) || !provided || !timingSafeEqual(Buffer.from(expected), Buffer.from(provided))) {
    return new Response(null, { status: 404, headers });
  }
  const result = await checkDatabaseHealth();
  return Response.json(result, { status: result.ok ? 200 : 503, headers });
}
