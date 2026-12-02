import { z } from "zod";
import { BILLING_INTERVALS, CURRENCIES, PLAN_IDS } from "@/lib/billing/plans";

/**
 * Contrato entre a interface e a API do plano pago (modo `hosted`).
 * Rotas:
 *   GET  /api/account            → accountStatusSchema (200; signedIn=false sem sessão)
 *   POST /api/billing/checkout   → corpo checkoutRequestSchema, resposta checkoutResponseSchema
 *   POST /api/billing/portal     → portalResponseSchema (gerenciar/cancelar assinatura)
 *   POST /api/billing/webhook    → webhook da Paddle (assinatura verificada no servidor)
 *   /api/account/auth/[...all]   → Better Auth (login por e-mail mágico e Google). Não é
 *                                  /api/auth/* porque esse caminho é o login por PIN do modo
 *                                  private. Constante: ACCOUNT_AUTH_BASE_PATH (billing/routes.ts).
 * Fora do modo `hosted`, todas respondem 404 e a interface esconde o plano pago.
 * Configuração obrigatória ausente ou inválida: 503 "hosted_unavailable".
 *
 * Rotas de IA no modo `hosted`, quando a pessoa não manda a própria chave:
 *   401 code "auth_required"        → abrir o login
 *   402 code "insufficient_credits" → abrir o diálogo de assinatura
 *   429 code "rate_limited"         → limite por conta (por minuto/dia)
 *   503 code "hosted_paused"        → teto diário de gasto atingido (a própria chave continua funcionando)
 *   503 code "hosted_unavailable"   → plano Pro sem configuração no servidor
 * Checkout: 401 "auth_required", 409 "already_subscribed". Portal: 401 "auth_required", 404 "no_subscription".
 * Paddle fora do ar: 502 "billing_unavailable". Mutações de outra origem: 403 "bad_origin".
 * Com a própria chave (header x-llm-key), nada muda e nenhum crédito é gasto.
 */

export const planIdSchema = z.enum(PLAN_IDS);
export const billingIntervalSchema = z.enum(BILLING_INTERVALS);
export const currencySchema = z.enum(CURRENCIES);

export const accountStatusSchema = z.object({
  /** O servidor está no modo hosted (há plano pago). */
  hosted: z.boolean(),
  signedIn: z.boolean(),
  user: z.object({ id: z.string(), email: z.string(), name: z.string().nullable() }).nullable(),
  plan: planIdSchema,
  subscription: z
    .object({
      status: z.enum(["active", "trialing", "past_due", "canceled", "paused"]),
      interval: billingIntervalSchema,
      currency: currencySchema,
      /** ISO 8601. Quando os créditos renovam (ou a assinatura termina, se cancelada). */
      currentPeriodEnd: z.string(),
      cancelAtPeriodEnd: z.boolean(),
    })
    .nullable(),
  credits: z.object({
    balance: z.number().int().nonnegative(),
    monthlyAllowance: z.number().int().nonnegative(),
    /** ISO 8601 da próxima recarga, ou null sem assinatura. */
    renewsAt: z.string().nullable(),
  }),
  /** Moeda sugerida pelo país do visitante (BRL no Brasil). */
  suggestedCurrency: currencySchema,
});
export type AccountStatus = z.infer<typeof accountStatusSchema>;

export const checkoutRequestSchema = z.object({
  plan: z.literal("pro"),
  interval: billingIntervalSchema,
  currency: currencySchema,
});
export type CheckoutRequest = z.infer<typeof checkoutRequestSchema>;

/** A interface abre o checkout da Paddle (Paddle.js) com o transactionId, ou redireciona para a url. */
export const checkoutResponseSchema = z.object({
  transactionId: z.string(),
  url: z.string().url().nullable(),
});
export type CheckoutResponse = z.infer<typeof checkoutResponseSchema>;

export const portalResponseSchema = z.object({ url: z.string().url() });
export type PortalResponse = z.infer<typeof portalResponseSchema>;

/** Status de quem não está no modo hosted ou não entrou: usado pela interface como padrão. */
export const ANONYMOUS_ACCOUNT: AccountStatus = {
  hosted: false,
  signedIn: false,
  user: null,
  plan: "free",
  subscription: null,
  credits: { balance: 0, monthlyAllowance: 0, renewsAt: null },
  suggestedCurrency: "USD",
};
