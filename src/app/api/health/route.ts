import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Healthcheck público para monitoramento (PM2, Docker, reverse proxy e uptime). */
export function GET() {
  return NextResponse.json(
    { status: "ok" },
    {
      headers: { "Cache-Control": "no-store" },
    },
  );
}
