import "server-only";
import type { BillingInterval, Currency } from "@/lib/billing/plans";

/**
 * O que a cobrança precisa do banco, sem depender do Prisma: a implementação
 * real fica em prisma-repository.ts e os testes usam memory-repository.ts.
 */

export type LedgerKind = "grant" | "reserve" | "settle" | "refund" | "expire";
export type SubscriptionStatus = "active" | "trialing" | "past_due" | "canceled" | "paused";

export interface LedgerEntry {
  kind: LedgerKind;
  /** Positivo entra, negativo sai. */
  amount: number;
  reason: string;
  requestId?: string | null;
  idempotencyKey: string;
}

/** Operações no razão de UMA pessoa, dentro de uma trava (uma por vez por pessoa). */
export interface LedgerTx {
  balance(): Promise<number>;
  hasKey(idempotencyKey: string): Promise<boolean>;
  append(entry: LedgerEntry): Promise<void>;
  /** Última concessão com esse motivo (ex.: "subscription"), para a regra de não acumular. */
  lastGrant(reason: string): Promise<{ amount: number; idempotencyKey: string } | null>;
  /** Quantas entradas desse tipo e motivo desde `since`. */
  count(kind: LedgerKind, reasons: string[], since: Date): Promise<number>;
}

export interface SubscriptionRecord {
  userId: string;
  paddleSubscriptionId: string;
  paddleCustomerId: string;
  paddlePriceId: string | null;
  status: SubscriptionStatus;
  interval: BillingInterval;
  currency: Currency;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  lastEventAt: Date;
}

export interface BillingRepository {
  /**
   * Roda `work` com o razão da pessoa travado (pg_advisory_xact_lock numa
   * transação no Postgres). Se `work` lançar, nada do que ele anotou fica.
   */
  withLedger<T>(userId: string, work: (tx: LedgerTx) => Promise<T>): Promise<T>;
  balance(userId: string): Promise<number>;

  userExists(userId: string): Promise<boolean>;
  /** Assinatura mais recente da pessoa (qualquer status). */
  latestSubscription(userId: string): Promise<SubscriptionRecord | null>;
  subscriptionByPaddleId(paddleSubscriptionId: string): Promise<SubscriptionRecord | null>;
  /** Grava (cria ou atualiza). "stale" quando o evento é mais antigo que o já aplicado. */
  saveSubscription(record: SubscriptionRecord): Promise<"saved" | "stale">;

  webhookProcessed(eventId: string): Promise<boolean>;
  markWebhookProcessed(eventId: string, eventType: string): Promise<void>;

  /** Gasto estimado das chaves do servidor no dia (UTC), em milionésimos de dólar. */
  spend(day: string): Promise<number>;
  addSpend(day: string, microUsd: number): Promise<void>;
}
