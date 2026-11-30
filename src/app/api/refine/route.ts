import { NextResponse } from "next/server";
import { refineRequestSchema, refineResponseSchema } from "@/lib/schemas/api";
import { withDeadline } from "@/lib/server/deadline";
import { errorResponse, readJson } from "@/lib/server/errors";
import { guardAi, runWithAiAccess } from "@/lib/server/hosted/metering";
import { completeJson } from "@/lib/server/llm";
import { buildRefineUserMessage, REFINE_SYSTEM } from "@/lib/server/prompts/refine";
import { withUsage } from "@/lib/server/usage";

export const runtime = "nodejs";
// Uma chamada à IA; na Vercel, withDeadline responde 504 claro antes do corte.
export const maxDuration = 60;

/** Propõe uma nova versão do prompt da aba com base nos cards editados e descartados. */
export const POST = withUsage(
  withDeadline(maxDuration, async (request: Request) => {
    try {
      await guardAi(request);
      const body = await readJson(request, refineRequestSchema);
      const result = await runWithAiAccess(request, body.llm, "refine", (llm) =>
        completeJson({
          llm,
          system: REFINE_SYSTEM,
          user: buildRefineUserMessage(body),
          schema: refineResponseSchema,
          temperature: 0.3,
          maxTokens: 3_000,
        }),
      );
      if (result.shouldChange && result.proposedPrompt.trim().length < 50) {
        return NextResponse.json({ shouldChange: false, proposedPrompt: "", changes: [] });
      }
      return NextResponse.json(result);
    } catch (error) {
      return errorResponse(error);
    }
  }),
);
