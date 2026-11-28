import { NextResponse } from "next/server";
import { z } from "zod";
import { NEW_PIN_PATTERN, NEW_PIN_RULE, savePin, verifyPin } from "@/lib/server/access-store";
import { ApiError, errorResponse, readJson } from "@/lib/server/errors";
import { requirePrivateMode, requireSession } from "@/lib/server/guard";
import { assertPinAttemptAllowed, registerPinFailure, registerPinSuccess } from "@/lib/server/pin-guard";
import { setSessionCookie } from "@/lib/server/session-cookie";
import { revokeAllSessions } from "@/lib/server/session-store";

export const dynamic = "force-dynamic";

/** Trocar o PIN pede o PIN atual (com a mesma proteção do login). */
function checkCurrentPin(request: Request, currentPin: string | undefined) {
  assertPinAttemptAllowed(request);
  if (!currentPin || !verifyPin(currentPin.trim())) {
    registerPinFailure(request);
    throw new ApiError(401, "PIN atual incorreto.", "wrong_pin");
  }
  registerPinSuccess(request);
}

const saveSchema = z.object({
  pin: z.string().trim().regex(NEW_PIN_PATTERN, NEW_PIN_RULE),
  currentPin: z.string().max(40).optional(),
});

/**
 * Troca o PIN (não cria: o primeiro PIN é provisionado no host). Derruba todas
 * as sessões e deixa só este aparelho conectado, com uma sessão nova.
 */
export async function POST(request: Request) {
  try {
    requireSession(request);
    const body = await readJson(request, saveSchema, { maxBytes: 1_024 });
    checkCurrentPin(request, body.currentPin);
    savePin(body.pin);
    revokeAllSessions();
    const response = NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
    setSessionCookie(response, request);
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}

/** Remover o PIN (o último) não existe por HTTP: só no host, pela CLI. */
export function DELETE() {
  try {
    requirePrivateMode();
    throw new ApiError(
      403,
      "O PIN só pode ser removido no servidor (node scripts/configurar-pin.mjs --remover).",
      "host_only",
    );
  } catch (error) {
    return errorResponse(error);
  }
}
