import { NextResponse } from "next/server";
import { promptRequestSchema, promptResponseSchema } from "@/lib/schemas/api";
import { withDeadline } from "@/lib/server/deadline";
import { errorResponse, readJson } from "@/lib/server/errors";
import { guard } from "@/lib/server/guard";
import { completeJson, resolveLlm } from "@/lib/server/llm";
import { buildTabPromptUserMessage, TAB_PROMPT_WRITER_SYSTEM } from "@/lib/server/prompts/tab-prompt";
import { withUsage } from "@/lib/server/usage";

export const runtime = "nodejs";
// Uma chamada à IA; na Vercel, withDeadline responde 504 claro antes do corte.
export const maxDuration = 60;

/** A IA escreve o system prompt de uma aba a partir do objetivo descrito. */
export const POST = withUsage(
  withDeadline(maxDuration, async (request: Request) => {
    try {
      await guard(request, "ai");
      const { settings, llm: ref } = await readJson(request, promptRequestSchema);
      const llm = resolveLlm(request, ref);
      const result = await completeJson({
        llm,
        system: TAB_PROMPT_WRITER_SYSTEM,
        user: buildTabPromptUserMessage(settings),
        schema: promptResponseSchema,
        temperature: 0.5,
        maxTokens: 2_500,
      });
      return NextResponse.json(result);
    } catch (error) {
      return errorResponse(error);
    }
  }),
);
