import { NextResponse } from "next/server";
import { MAX_STORE_REQUEST_BYTES, runStoreOp, sharedDataEnabled, storeOpSchema } from "@/lib/server/data-store";
import { ApiError, errorResponse, readJson } from "@/lib/server/errors";
import { requireSession } from "@/lib/server/guard";

export const dynamic = "force-dynamic";

/**
 * Leitura e gravação dos dados do estúdio guardados no PC (modo private, com sessão).
 * No modo public responde 404: os dados ficam no IndexedDB do navegador.
 */
export async function POST(request: Request) {
  try {
    requireSession(request);
    if (!sharedDataEnabled()) throw new ApiError(404, "Os dados ficam no navegador neste site.", "not_available");
    const op = await readJson(request, storeOpSchema, { maxBytes: MAX_STORE_REQUEST_BYTES });
    return NextResponse.json({ result: await runStoreOp(op) }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
