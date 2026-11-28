import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyPin } from "@/lib/server/access-store";
import { ApiError, errorResponse, readJson } from "@/lib/server/errors";
import { assertSameOrigin, requireProvisionedAccess } from "@/lib/server/guard";
import { assertPinAttemptAllowed, registerPinFailure, registerPinSuccess } from "@/lib/server/pin-guard";
import { setSessionCookie } from "@/lib/server/session-cookie";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ pin: z.string().max(40) });

/** Entra com o PIN provisionado no host e abre uma sessão só deste aparelho. */
export async function POST(request: Request) {
  try {
    requireProvisionedAccess();
    assertSameOrigin(request);
    assertPinAttemptAllowed(request);

    const parsed = await readJson(request, bodySchema, { maxBytes: 1_024 }).catch((error: unknown) => {
      if (error instanceof ApiError && error.status === 413) throw error;
      return null;
    });
    if (!parsed || !verifyPin(parsed.pin.trim())) {
      registerPinFailure(request);
      throw new ApiError(401, "PIN incorreto.", "wrong_pin");
    }
    registerPinSuccess(request);

    const response = NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
    setSessionCookie(response, request);
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
