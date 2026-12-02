import { NextResponse } from "next/server";
import { deckAnalysisRequestSchema } from "@/lib/schemas/api";
import { withDeadline } from "@/lib/server/deadline";
import { errorResponse, readJson } from "@/lib/server/errors";
import { guardAi, runWithAiAccess } from "@/lib/server/hosted/metering";
import { analyzeDeck } from "@/lib/server/insights";
import { completeJson } from "@/lib/server/llm";
import { withUsage } from "@/lib/server/usage";

export const runtime = "nodejs";
// Uma chamada à IA; na Vercel, withDeadline responde 504 claro antes do corte.
export const maxDuration = 60;

/** A IA lê um baralho existente e sugere a configuração da aba (com prompt). */
export const POST = withUsage(
  withDeadline(maxDuration, async (request: Request) => {
    try {
      await guardAi(request);
      const input = await readJson(request, deckAnalysisRequestSchema);
      return NextResponse.json(
        await runWithAiAccess(request, input.llm, "deckAnalysis", (llm) => analyzeDeck(input, llm, completeJson)),
      );
    } catch (error) {
      return errorResponse(error);
    }
  }),
);
