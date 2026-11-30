import "server-only";
import {
  type BillingRepository,
  type BillingTx,
  type CheckoutRecord,
  type LedgerEntry,
  type PaidPeriod,
  rateDecision,
  type SubscriptionRecord,
} from "./repository";

interface StoredEntry extends LedgerEntry {
  userId: string;
  createdAt: Date;
}

export interface MemoryBillingRepository extends BillingRepository {
  readonly ledger: StoredEntry[];
  readonly webhooks: Set<string>;
}

export function createMemoryBillingRepository(now = () => new Date()): MemoryBillingRepository {
  const ledger: StoredEntry[] = [];
  const subscriptions = new Map<string, SubscriptionRecord>();
  const periods = new Map<string, PaidPeriod[]>();
  const checkouts = new Map<string, CheckoutRecord>();
  const webhooks = new Set<string>();
  const trials = new Set<string>();
  const rates = new Map<string, ReturnType<typeof rateDecision>["next"]>();
  const spendByDay = new Map<string, number>();
  let pending: Promise<unknown> = Promise.resolve();

  return {
    ledger,
    webhooks,
    withUser(userId, work) {
      const run = pending.then(async () => {
        const entries: StoredEntry[] = [];
        const stagedSubs = new Map(subscriptions);
        const stagedPeriods = new Map(periods);
        const stagedCheckouts = new Map(checkouts);
        const stagedEvents = new Set<string>();
        const stagedTrials = new Set<string>();
        const own = () => [...ledger, ...entries].filter((entry) => entry.userId === userId);
        const entry = async (key: string) => own().find(({ idempotencyKey }) => idempotencyKey === key) ?? null;
        const tx: BillingTx = {
          balances: async () => ({
            total: own().reduce((sum, row) => sum + row.amount, 0),
            subscription: own().reduce((sum, row) => sum + (row.subscriptionAmount ?? 0), 0),
          }),
          entry,
          append: async (value) => {
            if (await entry(value.idempotencyKey)) throw new Error("chave de idempotência repetida");
            entries.push({ ...value, userId, createdAt: now() });
          },
          lastSubscriptionGrant: async () =>
            own().findLast((row) => row.kind === "grant" && row.reason === "subscription") ?? null,
          claimTrial: async (hash) => {
            if (trials.has(hash) || stagedTrials.has(hash)) return false;
            stagedTrials.add(hash);
            return true;
          },
          recentGenerations: async (hash, since) =>
            own()
              .filter((row) => row.kind === "settle" && row.reviewMaterial === hash && row.createdAt >= since)
              .reverse(),
          reviewReservations: async (generationId) =>
            own().filter((row) => row.kind === "reserve" && row.reviewOf === generationId),
          staleReservations: async (before) =>
            own().filter(
              (row) =>
                row.kind === "reserve" &&
                row.createdAt < before &&
                !own().some((other) => other.requestId === row.requestId && ["settle", "refund"].includes(other.kind)),
            ),
          latestSubscription: async () =>
            [...stagedSubs.values()].findLast((record) => record.userId === userId) ?? null,
          subscription: async (id) => {
            const record = stagedSubs.get(id);
            return record?.userId === userId ? record : null;
          },
          saveSubscription: async (record) => {
            stagedSubs.set(record.paddleSubscriptionId, record);
          },
          paidPeriod: async (id, at) =>
            (stagedPeriods.get(id) ?? [])
              .filter((period) => period.startsAt <= at && period.endsAt > at)
              .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())[0] ?? null,
          savePaidPeriod: async (id, period) => {
            const list = stagedPeriods.get(id) ?? [];
            if (!list.some(({ startsAt }) => +startsAt === +period.startsAt)) stagedPeriods.set(id, [...list, period]);
          },
          openCheckout: async () =>
            [...stagedCheckouts.values()].find((record) => record.userId === userId && record.open) ?? null,
          saveCheckout: async (record) => {
            stagedCheckouts.set(record.id, record);
          },
          claimWebhook: async (id) => {
            if (webhooks.has(id) || stagedEvents.has(id)) return false;
            stagedEvents.add(id);
            return true;
          },
        };
        const result = await work(tx);
        ledger.push(...entries);
        for (const [id, record] of stagedSubs) subscriptions.set(id, record);
        for (const [id, records] of stagedPeriods) periods.set(id, records);
        for (const [id, record] of stagedCheckouts) checkouts.set(id, record);
        for (const id of stagedEvents) webhooks.add(id);
        for (const hash of stagedTrials) trials.add(hash);
        return result;
      });
      pending = run.catch(() => undefined);
      return run;
    },
    checkout: async (id) => checkouts.get(id) ?? null,
    subscription: async (id) => subscriptions.get(id) ?? null,
    webhookProcessed: async (id) => webhooks.has(id),
    acceptRate: async (key, minute, day, at) => {
      const { wait, next } = rateDecision(at, { minute, day }, rates.get(key) ?? null);
      if (!wait) rates.set(key, next);
      return wait;
    },
    spend: async (day) => spendByDay.get(day) ?? 0,
    addSpend: async (day, microUsd) => {
      spendByDay.set(day, (spendByDay.get(day) ?? 0) + microUsd);
    },
  };
}
