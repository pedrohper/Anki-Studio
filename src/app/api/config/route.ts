import { NextResponse } from "next/server";
import { PROVIDER_IDS } from "@/lib/llm/providers";
import { pinIsSet } from "@/lib/server/access-store";
import { sharedDataEnabled } from "@/lib/server/data-store";
import { isPrivateMode } from "@/lib/server/deployment";
import { getEnv, providerEnabled, serverKeyAvailable, serverKeyFor } from "@/lib/server/env";

export const dynamic = "force-dynamic";

/**
 * Diz ao navegador o que este servidor oferece (sem expor segredos).
 * No modo public todos os recursos do PC ficam false: só BYOK + IndexedDB.
 */
export function GET() {
  const env = getEnv();
  const local = isPrivateMode() && !process.env.VERCEL;
  return NextResponse.json(
    {
      serverKeyAvailable: local && serverKeyAvailable(env),
      ankiProxyEnabled: local && env.ANKI_PROXY_ENABLED,
      model: env.DEEPSEEK_MODEL,
      providers: PROVIDER_IDS.map((id) => ({
        id,
        serverKey: local && Boolean(serverKeyFor(id, env)),
        enabled: providerEnabled(id, env),
      })),
      passwordProtected: local && pinIsSet(),
      // Só o app do PC (private) tem "rede de casa" para mostrar ao celular.
      lanAccess: local,
      // Rodando no PC (private), os dados ficam no PC e todos os aparelhos veem os mesmos.
      sharedData: local && sharedDataEnabled(),
      defaultGenerator: { provider: env.LLM_DEFAULT_PROVIDER, model: env.LLM_DEFAULT_MODEL },
    },
    { headers: { "cache-control": "no-store" } },
  );
}
