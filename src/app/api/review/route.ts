import { NextResponse } from "next/server";
import { reviewRequestSchema } from "@/lib/schemas/api";
import { withDeadline } from "@/lib/server/deadline";
import { errorResponse, readJson } from "@/lib/server/errors";
import { reviewProof } from "@/lib/server/hosted/credits";
import { guardAi, runWithAiAccess } from "@/lib/server/hosted/metering";
import { completeJson } from "@/lib/server/llm";
import { reviewCards } from "@/lib/server/review";
import { withUsage } from "@/lib/server/usage";

export const runtime = "nodejs";
// Lotes de 20 cards, 2 por vez: teto da Vercel Hobby com fluid compute (300s).
export const maxDuration = 300;

/** Um segundo modelo confere os cards gerados e sugere correções. */
export const POST = withUsage(
  withDeadline(maxDuration, async (request: Request) => {
    try {
      await guardAi(request);
      const input = await readJson(request, reviewRequestSchema);
      const result = await runWithAiAccess(
        request,
        input.llm,
        "review",
        (llm) => reviewCards(input, llm, completeJson),
        { review: reviewProof(input.mode, input.material, input.cards) },
      );
      return NextResponse.json(result);
    } catch (error) {
      return errorResponse(error);
    }
  }),
);
