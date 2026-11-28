import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, readJson } from "@/lib/server/errors";
import { requireSession } from "@/lib/server/guard";
import { addDevice, removeDevice, subscriptionSchema } from "@/lib/server/reminder";

export const dynamic = "force-dynamic";

const addSchema = z.object({ subscription: subscriptionSchema, label: z.string().max(80).default("") });

/** Este aparelho passa a receber o lembrete (só serviços de push verificados). */
export async function POST(request: Request) {
  try {
    requireSession(request);
    const { subscription, label } = await readJson(request, addSchema, { maxBytes: 8_192 });
    addDevice(subscription, label);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Este aparelho para de receber. */
export async function DELETE(request: Request) {
  try {
    requireSession(request);
    const { endpoint } = await readJson(request, z.object({ endpoint: z.string().max(2_000) }), { maxBytes: 4_096 });
    removeDevice(endpoint);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
