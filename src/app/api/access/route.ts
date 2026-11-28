import { NextResponse } from "next/server";
import { pinIsSet } from "@/lib/server/access-store";
import { isTunnelEnabled } from "@/lib/server/deployment";
import { errorResponse } from "@/lib/server/errors";
import { requireSession } from "@/lib/server/guard";
import { tunnelSnapshot } from "@/lib/server/tunnel";
import { readTunnelConfig } from "@/lib/server/tunnel-config";

export const dynamic = "force-dynamic";

/** Estado do PIN e do acesso fora de casa (a tela de Configurações consulta isto). Só no modo private. */
export function GET(request: Request) {
  try {
    requireSession(request);
    const config = readTunnelConfig();
    return NextResponse.json(
      {
        pinSet: pinIsSet(),
        // O PIN é criado no host; pelo site só dá para trocar (com sessão e PIN atual).
        manageable: true,
        tunnelEnabled: isTunnelEnabled(),
        tunnel: tunnelSnapshot(),
        // O token do ngrok nunca sai do PC: o navegador só sabe se ele existe.
        config: {
          provider: config.provider,
          hasNgrokToken: Boolean(config.ngrokToken),
          ngrokDomain: config.ngrokDomain,
        },
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
