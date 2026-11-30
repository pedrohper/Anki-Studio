import "server-only";
import { createHash } from "node:crypto";
import {
  addMonthsUtc,
  creditMonthStart,
  isDisposableEmail,
  nextCreditRefill,
  PRO_MONTHLY_CREDITS,
  TRIAL_CREDITS,
} from "@/lib/billing/credits";
import type {
  BillingTx,
  LedgerEntry,
  PaidPeriod,
  ReviewProof,
  SubscriptionRecord,
  SubscriptionStatus,
} from "./repository";
import type { SessionUser } from "./services";

export const isProStatus = (status?: SubscriptionStatus) =>
  status === "active" || status === "trialing" || status === "past_due";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");

/** A revisão pode enviar só os cards pendentes, com o mesmo material e conteúdo. */
export function reviewProof(
  mode: string,
  material: string,
  cards: { id: string; type: string; front: string; back: string }[],
): ReviewProof {
  return {
    reviewMaterial: hash(JSON.stringify([mode, material])),
    reviewCards: cards.map(({ id, type, front, back }) => hash(JSON.stringify([id, type, front, back]))),
  };
}

export async function ensureTrial(tx: BillingTx, user: SessionUser): Promise<void> {
  if (!user.emailVerified || isDisposableEmail(user.email)) return;
  const emailHash = hash(user.email.trim().toLowerCase());
  if (await tx.claimTrial(emailHash)) {
    await tx.append({ kind: "grant", amount: TRIAL_CREDITS, reason: "trial", idempotencyKey: `trial:${emailHash}` });
  }
}

export function renewsAt(subscription: SubscriptionRecord | null, period: PaidPeriod | null, now: Date): Date | null {
  if (!period || subscription?.status !== "active") return null;
  const next = subscription.interval === "year" ? nextCreditRefill(period.startsAt, now, period.endsAt) : period.endsAt;
  return subscription.cancelAtPeriodEnd && next >= period.endsAt ? null : next;
}

/** Expira a mensalidade vencida e carrega apenas o mês pago em curso. */
export async function syncSubscriptionCredits(
  tx: BillingTx,
  subscription: SubscriptionRecord | null,
  now: Date,
): Promise<PaidPeriod | null> {
  const period =
    subscription && isProStatus(subscription.status)
      ? await tx.paidPeriod(subscription.paddleSubscriptionId, now)
      : null;
  const monthStart =
    period && subscription?.interval === "year"
      ? creditMonthStart(period.startsAt, new Date(Math.min(+now, +addMonthsUtc(period.startsAt, 12) - 1)))
      : period?.startsAt;
  const key =
    monthStart && subscription ? `grant:${subscription.paddleSubscriptionId}:${monthStart.toISOString()}` : null;
  const previous = await tx.lastSubscriptionGrant();
  if (previous && previous.idempotencyKey !== key) {
    const idempotencyKey = `expire:${previous.idempotencyKey}`;
    if (!(await tx.entry(idempotencyKey))) {
      const { subscription: balance } = await tx.balances();
      await tx.append({
        kind: "expire",
        amount: -balance,
        subscriptionAmount: -balance,
        reason: "expire",
        idempotencyKey,
      });
    }
  }
  if (!key || subscription?.status !== "active" || (await tx.entry(key))) return period;
  await tx.append({
    kind: "grant",
    amount: PRO_MONTHLY_CREDITS,
    subscriptionAmount: PRO_MONTHLY_CREDITS,
    reason: "subscription",
    idempotencyKey: key,
  });
  return period;
}

/** Cada geração paga cobre uma revisão bem-sucedida do mesmo material e cards. */
export async function findFreeReview(tx: BillingTx, proof: ReviewProof, now: Date): Promise<string | null> {
  const candidates = await tx.recentGenerations(proof.reviewMaterial, new Date(now.getTime() - 60 * 60 * 1000));
  for (const generation of candidates) {
    if (!generation.requestId || !proof.reviewCards.every((card) => generation.reviewCards?.includes(card))) continue;
    const reservations = await tx.reviewReservations(generation.requestId);
    const refunds = await Promise.all(reservations.map((entry) => tx.entry(`refund:${entry.requestId}`)));
    if (refunds.every(Boolean)) return generation.requestId;
  }
  return null;
}

export async function reserveCredits(
  tx: BillingTx,
  {
    requestId,
    amount,
    reason,
    reviewOf,
  }: { requestId: string; amount: number; reason: string; reviewOf?: string | null },
): Promise<"reserved" | "insufficient" | "duplicate"> {
  const idempotencyKey = `reserve:${requestId}`;
  if (await tx.entry(idempotencyKey)) return "duplicate";
  const { total, subscription } = await tx.balances();
  if (total < (reviewOf ? 0 : Math.max(amount, 1))) return "insufficient";
  const fromSubscription = Math.min(amount, subscription);
  const grantKey = fromSubscription ? (await tx.lastSubscriptionGrant())?.idempotencyKey : null;
  await tx.append({
    kind: "reserve",
    amount: -amount,
    subscriptionAmount: -fromSubscription,
    reason,
    requestId,
    idempotencyKey,
    grantKey,
    reviewOf,
  });
  return "reserved";
}

async function pendingReservation(tx: BillingTx, requestId: string): Promise<LedgerEntry | null> {
  const [reserve, settle, refund] = await Promise.all(
    ["reserve", "settle", "refund"].map((kind) => tx.entry(`${kind}:${requestId}`)),
  );
  return reserve && !settle && !refund ? reserve : null;
}

export async function settleCredits(tx: BillingTx, requestId: string, proof?: ReviewProof): Promise<boolean> {
  const reserve = await pendingReservation(tx, requestId);
  if (!reserve) return false;
  await tx.append({
    kind: "settle",
    amount: 0,
    reason: reserve.reason,
    requestId,
    idempotencyKey: `settle:${requestId}`,
    ...proof,
  });
  return true;
}

export async function refundCredits(tx: BillingTx, requestId: string): Promise<boolean> {
  const reserve = await pendingReservation(tx, requestId);
  if (!reserve) return false;
  const fromSubscription = -(reserve.subscriptionAmount ?? 0);
  const valid = reserve.grantKey && !(await tx.entry(`expire:${reserve.grantKey}`));
  const subscriptionAmount = valid ? fromSubscription : 0;
  await tx.append({
    kind: "refund",
    amount: -reserve.amount - fromSubscription + subscriptionAmount,
    subscriptionAmount,
    reason: "refund",
    requestId,
    idempotencyKey: `refund:${requestId}`,
  });
  return true;
}

/** Uma execução interrompida pelo host pode perder o finally. O próximo uso devolve a reserva. */
export async function recoverReservations(tx: BillingTx, now: Date): Promise<void> {
  const stale = await tx.staleReservations(new Date(now.getTime() - 10 * 60 * 1000));
  for (const entry of stale) {
    if (entry.requestId) await refundCredits(tx, entry.requestId);
  }
}
