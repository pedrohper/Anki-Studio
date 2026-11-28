import { NextResponse } from "next/server";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { requireSession } from "@/lib/server/guard";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { buildReminderMessage, readAnkiSnapshot, sendReminder } from "@/lib/server/reminder";

export const dynamic = "force-dynamic";

/** Manda agora o lembrete de hoje (para testar). */
export async function POST(request: Request) {
  try {
    requireSession(request);
    enforceRateLimit("reminder-test", request, { global: 6, perClient: 3 });
    const message = buildReminderMessage(await readAnkiSnapshot()) ?? {
      title: "Tudo em dia! ✅",
      body: "Nada pendente no Anki hoje. Este é só um teste do lembrete.",
    };
    const result = await sendReminder(message);
    if (result.sent === 0)
      throw new ApiError(400, "Nenhum aparelho recebeu. Ative o lembrete neste aparelho primeiro.");
    return NextResponse.json({ ...result, message });
  } catch (error) {
    return errorResponse(error);
  }
}
