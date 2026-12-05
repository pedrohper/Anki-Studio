import { NextResponse } from "next/server";
import { weakSpotsRequestSchema } from "@/lib/schemas/api";
import { withDeadline } from "@/lib/server/deadline";
import { errorResponse, readJson } from "@/lib/server/errors";
import { guardAi, runWithAiAccess } from "@/lib/server/hosted/metering";
import { analyzeWeakSpots } from "@/lib/server/insights";
import { completeJson } from "@/lib/server/llm";
import { withUsage } from "@/lib/server/usage";

export const runtime = "nodejs";
// Uma chamada à IA; na Vercel, withDeadline responde 504 claro antes do corte.
export const maxDuration = 90;

/** A IA agrupa os cards que a pessoa mais erra em temas, com dicas. */
export const POST = withUsage(
  withDeadline(maxDuration, async (request: Request) => {
    try {
      await guardAi(request);
      const input = await readJson(request, weakSpotsRequestSchema);
      return NextResponse.json(
        await runWithAiAccess(request, input.llm, "weakSpots", (llm) => analyzeWeakSpots(input, llm, completeJson)),
      );
    } catch (error) {
      return errorResponse(error);
    }
  }),
);
