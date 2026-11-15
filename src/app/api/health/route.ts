import { NextResponse } from "next/server";
import pkg from "../../../../package.json";

export const dynamic = "force-dynamic";

/** Healthcheck público para monitoramento (PM2, Docker, reverse proxy e uptime). */
export function GET() {
  return NextResponse.json(
    {
      status: "ok",
      version: pkg.version,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    },
    {
      headers: { "Cache-Control": "no-store" },
    },
  );
}
