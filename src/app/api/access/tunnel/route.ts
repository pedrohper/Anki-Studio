import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, readJson } from "@/lib/server/errors";
import { requireTunnelSession } from "@/lib/server/guard";
import { startTunnel, stopTunnel } from "@/lib/server/tunnel";

export const dynamic = "force-dynamic";

/** Porta local deste servidor (nunca deduzida do Host da requisição). */
const localPort = () => process.env.PORT ?? "3000";

const bodySchema = z.object({ on: z.boolean() });

/** Liga ou desliga o link https de fora de casa (modo private, com sessão). */
export async function POST(request: Request) {
  try {
    requireTunnelSession(request);
    const { on } = await readJson(request, bodySchema, { maxBytes: 1_024 });
    if (!on) return NextResponse.json({ tunnel: await stopTunnel() });
    return NextResponse.json({ tunnel: await startTunnel(localPort()) });
  } catch (error) {
    return errorResponse(error);
  }
}
