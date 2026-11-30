import { NextResponse } from "next/server";
import { routeRequestSchema } from "@/lib/schemas/api";
import { withDeadline } from "@/lib/server/deadline";
import { errorResponse, readJson } from "@/lib/server/errors";
import { guardAi, runWithAiAccess } from "@/lib/server/hosted/metering";
import { routeMaterial } from "@/lib/server/insights";
import { completeJson } from "@/lib/server/llm";
import { withUsage } from "@/lib/server/usage";

export const runtime = "nodejs";
// Uma chamada à IA; na Vercel, withDeadline responde 504 claro antes do corte.
export const maxDuration = 60;

/** Material solto na tela Início: a IA escolhe em qual aba ele entra. */
export const POST = withUsage(
  withDeadline(maxDuration, async (request: Request) => {
    try {
      await guardAi(request);
      const input = await readJson(request, routeRequestSchema);
      return NextResponse.json(
        await runWithAiAccess(request, input.llm, "route", (llm) => routeMaterial(input, llm, completeJson)),
      );
    } catch (error) {
      return errorResponse(error);
    }
  }),
);
