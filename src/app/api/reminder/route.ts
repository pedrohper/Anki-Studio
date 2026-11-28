import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, readJson } from "@/lib/server/errors";
import { requireSession } from "@/lib/server/guard";
import { readReminder, updateReminder, vapidPublicKey } from "@/lib/server/reminder";

export const dynamic = "force-dynamic";

/** Lembrete diário: só no modo private, com sessão. Horário, se está ligado, quantos aparelhos recebem e a chave pública para se inscrever. */
export function GET(request: Request) {
  try {
    requireSession(request);
    const current = readReminder();
    return NextResponse.json({
      enabled: current.enabled,
      time: current.time,
      publicKey: vapidPublicKey(),
      endpoints: current.devices.map((device) => device.subscription.endpoint),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

const settingsSchema = z.object({
  enabled: z.boolean().optional(),
  time: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "Horário inválido.")
    .optional(),
});

export async function POST(request: Request) {
  try {
    requireSession(request);
    const body = await readJson(request, settingsSchema, { maxBytes: 1_024 });
    // Mudou o horário para mais tarde hoje? Deixa mandar de novo hoje.
    const current = updateReminder({ ...body, ...(body.time ? { lastSentDay: "" } : {}) });
    return NextResponse.json({ enabled: current.enabled, time: current.time });
  } catch (error) {
    return errorResponse(error);
  }
}
