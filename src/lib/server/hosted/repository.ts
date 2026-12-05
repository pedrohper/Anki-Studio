import "server-only";
import type { BillingInterval, Currency } from "@/lib/billing/plans";

export type LedgerKind = "grant" | "reserve" | "settle" | "refund" | "expire";
export type SubscriptionStatus = "active" | "trialing" | "past_due" | "canceled" | "paused";

export interface LedgerEntry {
  kind: LedgerKind;
  amount: number;
  reason: string;
  idempotencyKey: string;
  requestId?: string | null;
  subscriptionAmount?: number;
  grantKey?: string | null;
  reviewMaterial?: string | null;
  reviewCards?: string[];
  reviewOf?: string | null;
}

export interface ReviewProof {
  reviewMaterial: string;
  reviewCards: string[];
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

export interface PaidPeriod {
  startsAt: Date;
  endsAt: Date;
}

export interface CheckoutRecord {
  id: string;
  userId: string;
  customerId: string;
  priceId: string;
  interval: BillingInterval;
  currency: Currency;
  url: string | null;
  open: boolean;
}

/** Operações serializadas por conta e confirmadas na mesma transação. */
export interface BillingTx {
  balances(): Promise<{ total: number; subscription: number }>;
  entry(idempotencyKey: string): Promise<LedgerEntry | null>;
  append(entry: LedgerEntry): Promise<void>;
  lastSubscriptionGrant(): Promise<LedgerEntry | null>;
  claimTrial(emailHash: string): Promise<boolean>;
  recentGenerations(materialHash: string, since: Date): Promise<LedgerEntry[]>;
  reviewReservations(generationId: string): Promise<LedgerEntry[]>;
  staleReservations(since: Date): Promise<LedgerEntry[]>;
  latestSubscription(): Promise<SubscriptionRecord | null>;
  subscription(id: string): Promise<SubscriptionRecord | null>;
  saveSubscription(record: SubscriptionRecord): Promise<void>;
  paidPeriod(subscriptionId: string, at: Date): Promise<PaidPeriod | null>;
  savePaidPeriod(subscriptionId: string, period: PaidPeriod): Promise<void>;
  openCheckout(): Promise<CheckoutRecord | null>;
  saveCheckout(record: CheckoutRecord): Promise<void>;
  claimWebhook(eventId: string, eventType: string): Promise<boolean>;
}

export interface BillingRepository {
  withUser<T>(userId: string, work: (tx: BillingTx) => Promise<T>): Promise<T>;
  checkout(id: string): Promise<CheckoutRecord | null>;
  subscription(id: string): Promise<SubscriptionRecord | null>;
  webhookProcessed(eventId: string): Promise<boolean>;
  acceptRate(key: string, minute: number, day: number, now: Date): Promise<number>;
  spend(day: string): Promise<number>;
  addSpend(day: string, microUsd: number): Promise<void>;
}

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export function rateWindow(now: Date, size: number) {
  return new Date(Math.floor(now.getTime() / size) * size);
}

export function rateDecision(
  now: Date,
  limits: { minute: number; day: number },
  previous: { minuteStart: Date; minuteCount: number; dayStart: Date; dayCount: number } | null,
) {
  const minuteStart = rateWindow(now, MINUTE_MS);
  const dayStart = rateWindow(now, DAY_MS);
  const minuteCount = previous?.minuteStart.getTime() === minuteStart.getTime() ? previous.minuteCount : 0;
  const dayCount = previous?.dayStart.getTime() === dayStart.getTime() ? previous.dayCount : 0;
  const wait = Math.max(
    minuteCount >= limits.minute ? minuteStart.getTime() + MINUTE_MS - now.getTime() : 0,
    dayCount >= limits.day ? dayStart.getTime() + DAY_MS - now.getTime() : 0,
  );
  return {
    wait: Math.ceil(wait / 1000),
    next: { minuteStart, dayStart, minuteCount: minuteCount + 1, dayCount: dayCount + 1 },
  };
}
