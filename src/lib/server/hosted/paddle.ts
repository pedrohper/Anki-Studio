import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { ApiError } from "../errors";

/**
 * Paddle Billing por fetch (sem SDK): três chamadas e a verificação do
 * webhook. Docs: https://developer.paddle.com/api-reference/overview
 */

export const PADDLE_API_URL = {
  sandbox: "https://sandbox-api.paddle.com",
  production: "https://api.paddle.com",
} as const;

export interface PaddleClient {
  /** Cliente da Paddle com esse e-mail (cria se não existir). */
  findOrCreateCustomer(email: string): Promise<string>;
  createTransaction(input: { priceId: string; customerId: string | null; userId: string }): Promise<{
    id: string;
    url: string | null;
  }>;
  /** Link do portal do cliente (gerenciar pagamento ou cancelar). */
  createPortalSession(customerId: string, subscriptionIds: string[]): Promise<string>;
}

const unavailable = () =>
  new ApiError(502, "Não consegui falar com a Paddle. Tente de novo em instantes.", "billing_unavailable");

const customerListSchema = z.object({ data: z.array(z.object({ id: z.string() })) });
const customerSchema = z.object({ data: z.object({ id: z.string() }) });
const transactionSchema = z.object({
  data: z.object({
    id: z.string(),
    checkout: z.object({ url: z.string().url().nullable().optional() }).nullable().optional(),
  }),
});
const portalSchema = z.object({ data: z.object({ urls: z.object({ general: z.object({ overview: z.string().url() }) }) }) });

export function createPaddleClient(
  { apiKey, environment }: { apiKey: string; environment: "sandbox" | "production" },
  fetchImpl: typeof fetch = fetch,
): PaddleClient {
  const base = PADDLE_API_URL[environment];

  async function call<T extends z.ZodType>(method: string, path: string, schema: T, body?: unknown): Promise<z.output<T>> {
    let response: Response;
    try {
      response = await fetchImpl(`${base}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${apiKey}`,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw unavailable();
    }
    if (!response.ok) {
      // Só o status e o código da Paddle: o detalhe pode trazer e-mail da pessoa.
      const code = await response
        .json()
        .then((json: unknown) => z.object({ error: z.object({ code: z.string() }) }).safeParse(json).data?.error.code)
        .catch(() => undefined);
      console.error(`[paddle] ${method} ${path.split("?")[0]} respondeu ${response.status}${code ? ` (${code})` : ""}`);
      throw unavailable();
    }
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw unavailable();
    return parsed.data;
  }

  return {
    async findOrCreateCustomer(email) {
      const found = await call("GET", `/customers?email=${encodeURIComponent(email)}`, customerListSchema);
      if (found.data[0]) return found.data[0].id;
      return (await call("POST", "/customers", customerSchema, { email })).data.id;
    },
    async createTransaction({ priceId, customerId, userId }) {
      const { data } = await call("POST", "/transactions", transactionSchema, {
        items: [{ price_id: priceId, quantity: 1 }],
        ...(customerId ? { customer_id: customerId } : {}),
        // Volta no webhook (a assinatura herda o custom_data da transação).
        custom_data: { userId },
      });
      return { id: data.id, url: data.checkout?.url ?? null };
    },
    async createPortalSession(customerId, subscriptionIds) {
      const { data } = await call(
        "POST",
        `/customers/${encodeURIComponent(customerId)}/portal-sessions`,
        portalSchema,
        { subscription_ids: subscriptionIds },
      );
      return data.urls.general.overview;
    },
  };
}

// ---------- webhook ----------

/** Tolerância do carimbo de tempo do Paddle-Signature (contra reenvio de um pedido antigo capturado). */
export const WEBHOOK_TOLERANCE_SECONDS = 300;

export type SignatureCheck = { ok: true } | { ok: false; reason: "missing" | "malformed" | "expired" | "mismatch" };

/**
 * Confere o header `Paddle-Signature: ts=<unix>;h1=<hex>` (pode haver mais de
 * um h1 durante a troca do segredo). Assinatura = HMAC-SHA256 de "ts:corpo cru".
 */
export function verifyPaddleSignature(
  rawBody: string,
  header: string | null,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = WEBHOOK_TOLERANCE_SECONDS,
): SignatureCheck {
  if (!header) return { ok: false, reason: "missing" };
  let timestamp: string | undefined;
  const signatures: string[] = [];
  for (const part of header.split(";")) {
    const [key, value] = part.split("=", 2).map((piece) => piece?.trim());
    if (key === "ts" && value) timestamp = value;
    if (key === "h1" && value) signatures.push(value.toLowerCase());
  }
  if (!timestamp || !/^\d+$/.test(timestamp) || signatures.length === 0) return { ok: false, reason: "malformed" };
  if (Math.abs(nowSeconds - Number(timestamp)) > toleranceSeconds) return { ok: false, reason: "expired" };

  const expected = Buffer.from(createHmac("sha256", secret).update(`${timestamp}:${rawBody}`).digest("hex"), "utf8");
  const matches = signatures.some((signature) => {
    const given = Buffer.from(signature, "utf8");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
  return matches ? { ok: true } : { ok: false, reason: "mismatch" };
}

/** Monta um header válido (usado nos testes e para simular eventos localmente). */
export function signPaddlePayload(rawBody: string, secret: string, timestampSeconds: number): string {
  const h1 = createHmac("sha256", secret).update(`${timestampSeconds}:${rawBody}`).digest("hex");
  return `ts=${timestampSeconds};h1=${h1}`;
}

const customDataSchema = z
  .record(z.string(), z.unknown())
  .nullable()
  .optional()
  .transform((value) => {
    const userId = value?.userId;
    return typeof userId === "string" && userId.length > 0 && userId.length <= 200 ? userId : null;
  });

const periodSchema = z.object({ starts_at: z.string(), ends_at: z.string() }).nullable().optional();
const billingCycleSchema = z.object({ interval: z.string(), frequency: z.number() }).nullable().optional();

export const paddleEventSchema = z.object({
  event_id: z.string().min(1).max(200),
  event_type: z.string().min(1).max(100),
  occurred_at: z.string(),
  data: z.unknown(),
});
export type PaddleEvent = z.infer<typeof paddleEventSchema>;

export const paddleSubscriptionSchema = z.object({
  id: z.string(),
  status: z.enum(["active", "trialing", "past_due", "canceled", "paused"]),
  customer_id: z.string(),
  currency_code: z.string(),
  custom_data: customDataSchema,
  billing_cycle: billingCycleSchema,
  current_billing_period: periodSchema,
  scheduled_change: z.object({ action: z.string() }).nullable().optional(),
  items: z
    .array(z.object({ price: z.object({ id: z.string(), billing_cycle: billingCycleSchema }).optional() }))
    .default([]),
});
export type PaddleSubscription = z.infer<typeof paddleSubscriptionSchema>;

export const paddleTransactionSchema = z.object({
  id: z.string(),
  status: z.string(),
  subscription_id: z.string().nullable().optional(),
  customer_id: z.string().nullable().optional(),
  custom_data: customDataSchema,
  billing_period: periodSchema,
});
export type PaddleTransaction = z.infer<typeof paddleTransactionSchema>;
