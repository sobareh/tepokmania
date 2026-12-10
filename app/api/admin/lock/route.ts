import { NextResponse } from "next/server";
import { grantCookie } from "@/lib/security/grant";
import { errorResponse, privateHeaders, sameOrigin } from "@/lib/security/request";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const response = NextResponse.json({ ok: true }, { headers: privateHeaders });
    const cookie = grantCookie();
    response.cookies.set(cookie.name, "", { ...cookie.options, maxAge: 0 });
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
