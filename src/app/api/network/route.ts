import { networkInterfaces } from "node:os";
import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/server/errors";
import { requireSession } from "@/lib/server/guard";
import { pickLanAddresses } from "@/lib/server/network";

export const dynamic = "force-dynamic";

/**
 * Endereços da rede local (Wi-Fi) para abrir o app no celular. Só no modo
 * private, com sessão. A porta é a do servidor (nunca deduzida do Host).
 */
export function GET(request: Request) {
  try {
    requireSession(request);
    const port = process.env.PORT ?? "3000";
    return NextResponse.json(
      { addresses: pickLanAddresses(networkInterfaces(), port) },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
