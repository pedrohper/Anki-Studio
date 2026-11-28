import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, errorResponse, readJson } from "@/lib/server/errors";
import { requireTunnelSession } from "@/lib/server/guard";
import { startTunnel, tunnelSnapshot } from "@/lib/server/tunnel";
import { normalizeDomain, tunnelProviderSchema, writeTunnelConfig } from "@/lib/server/tunnel-config";

export const dynamic = "force-dynamic";

/** Porta local deste servidor (nunca deduzida do Host da requisição). */
const localPort = () => process.env.PORT ?? "3000";

const bodySchema = z.object({
  provider: tunnelProviderSchema,
  /** Só manda quando for trocar; vazio mantém o token salvo. */
  ngrokToken: z.string().trim().max(200).optional(),
  ngrokDomain: z.string().max(200).optional(),
});

/** Escolhe Cloudflare (link muda) ou ngrok (link fixo). Se estiver ligado, religa com a escolha nova. */
export async function POST(request: Request) {
  try {
    requireTunnelSession(request);
    const body = await readJson(request, bodySchema, { maxBytes: 4_096 });
    const domain = body.ngrokDomain === undefined ? undefined : normalizeDomain(body.ngrokDomain);
    if (domain && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
      throw new ApiError(400, "Domínio inválido. Ex.: meu-anki.ngrok-free.app", "bad_domain");
    }
    writeTunnelConfig({
      provider: body.provider,
      ...(body.ngrokToken ? { ngrokToken: body.ngrokToken } : {}),
      ...(domain !== undefined ? { ngrokDomain: domain } : {}),
    });
    const current = tunnelSnapshot();
    const tunnel = current.status === "off" ? current : await startTunnel(localPort());
    return NextResponse.json({ tunnel });
  } catch (error) {
    return errorResponse(error);
  }
}
