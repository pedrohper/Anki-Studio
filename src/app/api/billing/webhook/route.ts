import { ApiError, readBodyBytes } from "@/lib/server/errors";
import { paddleEventSchema, verifyPaddleSignature } from "@/lib/server/hosted/paddle";
import { hostedRoute } from "@/lib/server/hosted/services";
import { applyPaddleEvent } from "@/lib/server/hosted/webhook";

export const runtime = "nodejs";

export const POST = hostedRoute(async (request, services) => {
  const raw = await readBodyBytes(request, 1024 * 1024);
  const signature = verifyPaddleSignature(
    raw,
    request.headers.get("paddle-signature"),
    services.config.paddle.webhookSecret,
    Math.floor(services.now().getTime() / 1000),
  );
  if (!signature.ok) throw new ApiError(401, "Assinatura do webhook inválida.", "invalid_signature");
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    throw new ApiError(400, "O corpo da requisição precisa ser um JSON válido.", "invalid_json");
  }
  await applyPaddleEvent(paddleEventSchema.parse(body), services);
  return Response.json({ ok: true });
});
