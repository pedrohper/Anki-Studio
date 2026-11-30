import "server-only";
import { createHash } from "node:crypto";
import {
  creditMonthStart,
  expiringLeftover,
  isDisposableEmail,
  PRO_MONTHLY_CREDITS,
  TRIAL_CREDITS,
} from "@/lib/billing/credits";
import type { BillingRepository, SubscriptionRecord, SubscriptionStatus } from "./repository";
import type { SessionUser } from "./services";

/**
 * Regras do razão de créditos (saldo = soma das entradas). Toda operação usa
 * uma chave de idempotência única, então repetir (webhook reenviado, dois
 * pedidos de status ao mesmo tempo) nunca concede ou cobra duas vezes.
 */

/** Status que dão direito ao plano Pro (past_due ainda é Pro enquanto a Paddle tenta cobrar). */
export const PRO_STATUSES: readonly SubscriptionStatus[] = ["active", "trialing", "past_due"];
/** Status que recebem a recarga mensal (past_due só volta a receber quando o pagamento entra). */
const GRANT_STATUSES: readonly SubscriptionStatus[] = ["active", "trialing"];

export const SUBSCRIPTION_REASON = "subscription";
const GENERATION_REASONS = ["generate", "generatePremium"];
/** Janela em que a revisão conta como parte da geração (grátis). */
const REVIEW_WINDOW_MS = 60 * 60 * 1000;
/** Revisões grátis por geração (a segunda cobre uma nova tentativa). */
const REVIEWS_PER_GENERATION = 2;

export const isProStatus = (status: SubscriptionStatus | undefined) =>
  Boolean(status && PRO_STATUSES.includes(status));

const emailKey = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

/** Teste grátis: uma vez por e-mail verificado (e-mail descartável não ganha). */
export async function ensureTrial(repo: BillingRepository, user: SessionUser): Promise<boolean> {
  if (!user.emailVerified || TRIAL_CREDITS <= 0 || isDisposableEmail(user.email)) return false;
  const idempotencyKey = `trial:${emailKey(user.email)}`;
  return repo.withLedger(user.id, async (tx) => {
    if (await tx.hasKey(idempotencyKey)) return false;
    await tx.append({ kind: "grant", amount: TRIAL_CREDITS, reason: "trial", idempotencyKey });
    return true;
  });
}

/**
 * Recarga de um "mês de créditos" da assinatura. Antes de conceder, expira a
 * sobra da recarga anterior (sem acumular); créditos do teste não expiram.
 */
export async function grantCreditMonth(
  repo: BillingRepository,
  { userId, paddleSubscriptionId, monthStart }: { userId: string; paddleSubscriptionId: string; monthStart: Date },
): Promise<boolean> {
  const idempotencyKey = `grant:${paddleSubscriptionId}:${monthStart.toISOString()}`;
  return repo.withLedger(userId, async (tx) => {
    if (await tx.hasKey(idempotencyKey)) return false;
    const previous = await tx.lastGrant(SUBSCRIPTION_REASON);
    const expiring = expiringLeftover(await tx.balance(), previous?.amount ?? null);
    if (expiring > 0) {
      await tx.append({ kind: "expire", amount: -expiring, reason: "expire", idempotencyKey: `expire:${idempotencyKey}` });
    }
    await tx.append({ kind: "grant", amount: PRO_MONTHLY_CREDITS, reason: SUBSCRIPTION_REASON, idempotencyKey });
    return true;
  });
}

/**
 * Garante a recarga do mês corrente de uma assinatura ativa. No plano anual a
 * Paddle só cobra uma vez por ano, então a recarga mensal acontece aqui, na
 * primeira vez que a conta é consultada ou usada no mês.
 */
export async function ensureSubscriptionGrant(
  repo: BillingRepository,
  subscription: SubscriptionRecord | null,
  now: Date,
): Promise<boolean> {
  if (!subscription || !GRANT_STATUSES.includes(subscription.status)) return false;
  const { currentPeriodStart: start, currentPeriodEnd: end } = subscription;
  if (!start || now.getTime() < start.getTime()) return false;
  if (end && now.getTime() >= end.getTime()) return false;
  return grantCreditMonth(repo, {
    userId: subscription.userId,
    paddleSubscriptionId: subscription.paddleSubscriptionId,
    monthStart: creditMonthStart(start, now),
  });
}

export type ReserveResult = "reserved" | "insufficient" | "duplicate";

/** Reserva antes de chamar a IA (só se o saldo cobre tudo). */
export async function reserveCredits(
  repo: BillingRepository,
  { userId, requestId, amount, reason }: { userId: string; requestId: string; amount: number; reason: string },
): Promise<ReserveResult> {
  const idempotencyKey = `reserve:${requestId}`;
  return repo.withLedger(userId, async (tx) => {
    if (await tx.hasKey(idempotencyKey)) return "duplicate";
    if ((await tx.balance()) < amount) return "insufficient";
    await tx.append({ kind: "reserve", amount: -amount, reason, requestId, idempotencyKey });
    return "reserved";
  });
}

/** A IA respondeu: fecha a reserva (preço fixo por ação, então o ajuste é 0). */
export async function settleCredits(
  repo: BillingRepository,
  { userId, requestId, reason }: { userId: string; requestId: string; reason: string },
): Promise<boolean> {
  return repo.withLedger(userId, async (tx) => {
    if (!(await tx.hasKey(`reserve:${requestId}`))) return false;
    if ((await tx.hasKey(`settle:${requestId}`)) || (await tx.hasKey(`refund:${requestId}`))) return false;
    await tx.append({ kind: "settle", amount: 0, reason, requestId, idempotencyKey: `settle:${requestId}` });
    return true;
  });
}

/** A chamada falhou (erro, prazo, saída inválida): devolve a reserva. */
export async function refundCredits(
  repo: BillingRepository,
  { userId, requestId, amount, reason }: { userId: string; requestId: string; amount: number; reason: string },
): Promise<boolean> {
  return repo.withLedger(userId, async (tx) => {
    if (!(await tx.hasKey(`reserve:${requestId}`))) return false;
    if ((await tx.hasKey(`settle:${requestId}`)) || (await tx.hasKey(`refund:${requestId}`))) return false;
    await tx.append({ kind: "refund", amount, reason, requestId, idempotencyKey: `refund:${requestId}` });
    return true;
  });
}

/**
 * A revisão segue uma geração recente? Se sim, anota a revisão (valor 0) e
 * ela sai grátis. Cada geração cobre até duas revisões na última hora.
 */
export async function claimFreeReview(
  repo: BillingRepository,
  { userId, requestId, now }: { userId: string; requestId: string; now: Date },
): Promise<boolean> {
  const since = new Date(now.getTime() - REVIEW_WINDOW_MS);
  return repo.withLedger(userId, async (tx) => {
    const generations = await tx.count("settle", GENERATION_REASONS, since);
    const reviews = await tx.count("settle", ["review"], since);
    if (reviews >= generations * REVIEWS_PER_GENERATION) return false;
    await tx.append({ kind: "settle", amount: 0, reason: "review", requestId, idempotencyKey: `settle:${requestId}` });
    return true;
  });
}
