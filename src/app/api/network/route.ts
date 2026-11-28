import { NextResponse } from "next/server";
import { canonicalOriginConfig } from "@/lib/server/deployment";
import { errorResponse } from "@/lib/server/errors";
import { requireSession } from "@/lib/server/guard";

export const dynamic = "force-dynamic";

/** Endereço canônico HTTPS que pode ser compartilhado com outros aparelhos. */
export function GET(request: Request) {
  try {
    requireSession(request);
    const config = canonicalOriginConfig();
    const origin = config.ok && config.origin?.startsWith("https:") ? new URL(config.origin) : null;
    const addresses = origin ? [{ ip: origin.hostname, url: origin.origin, label: "HTTPS" }] : [];
    return NextResponse.json({ addresses }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
