import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, requirePrivateMode } from "@/lib/server/guard";
import { clearSessionCookie, revokeRequestSession } from "@/lib/server/session-cookie";

export const dynamic = "force-dynamic";

/** Sai deste aparelho: revoga a sessão no servidor e apaga o cookie. */
export function POST(request: Request) {
  try {
    requirePrivateMode();
    assertSameOrigin(request);
    revokeRequestSession(request);
    const response = NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
    clearSessionCookie(response);
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
