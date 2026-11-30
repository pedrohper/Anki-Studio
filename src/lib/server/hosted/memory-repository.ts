import "server-only";
import type {
  BillingRepository,
  LedgerEntry,
  LedgerKind,
  LedgerTx,
  SubscriptionRecord,
} from "./repository";

/**
 * Repositório em memória com as mesmas regras do Postgres (chave única de
 * idempotência, trava por pessoa, transação que some se der erro). Usado nos
 * testes; não serve para produção (cada instância teria o seu).
 */

export interface StoredLedgerEntry extends LedgerEntry {
  userId: string;
  createdAt: Date;
}

export interface MemoryBillingRepository extends BillingRepository {
  readonly ledger: StoredLedgerEntry[];
  readonly users: Set<string>;
  readonly subscriptions: Map<string, SubscriptionRecord>;
  readonly webhooks: Set<string>;
}

export function createMemoryBillingRepository(now: () => Date = () => new Date()): MemoryBillingRepository {
  const ledger: StoredLedgerEntry[] = [];
  const users = new Set<string>();
  const subscriptions = new Map<string, SubscriptionRecord>();
  const webhooks = new Set<string>();
  const spendByDay = new Map<string, number>();
  const locks = new Map<string, Promise<unknown>>();

  const sum = (entries: StoredLedgerEntry[], userId: string) =>
    entries.filter((entry) => entry.userId === userId).reduce((total, entry) => total + entry.amount, 0);

  async function withLedger<T>(userId: string, work: (tx: LedgerTx) => Promise<T>): Promise<T> {
    const previous = locks.get(userId) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(async () => {
      const staged: StoredLedgerEntry[] = [];
      const view = () => [...ledger, ...staged];
      const tx: LedgerTx = {
        balance: async () => sum(view(), userId),
        hasKey: async (key) => view().some((entry) => entry.idempotencyKey === key),
        append: async (entry) => {
          if (view().some((existing) => existing.idempotencyKey === entry.idempotencyKey)) {
            throw new Error("chave de idempotência repetida");
          }
          staged.push({ ...entry, userId, createdAt: now() });
        },
        lastGrant: async (reason) => {
          const found = view()
            .filter((entry) => entry.userId === userId && entry.kind === "grant" && entry.reason === reason)
            .at(-1);
          return found ? { amount: found.amount, idempotencyKey: found.idempotencyKey } : null;
        },
        count: async (kind: LedgerKind, reasons: string[], since: Date) =>
          view().filter(
            (entry) =>
              entry.userId === userId &&
              entry.kind === kind &&
              reasons.includes(entry.reason) &&
              entry.createdAt.getTime() >= since.getTime(),
          ).length,
      };
      const result = await work(tx);
      ledger.push(...staged);
      return result;
    });
    locks.set(userId, run);
    return run;
  }

  return {
    ledger,
    users,
    subscriptions,
    webhooks,
    withLedger,
    balance: async (userId) => sum(ledger, userId),
    userExists: async (userId) => users.has(userId),
    latestSubscription: async (userId) =>
      [...subscriptions.values()]
        .filter((record) => record.userId === userId)
        .sort((a, b) => b.lastEventAt.getTime() - a.lastEventAt.getTime())[0] ?? null,
    subscriptionByPaddleId: async (id) => subscriptions.get(id) ?? null,
    saveSubscription: async (record) => {
      const existing = subscriptions.get(record.paddleSubscriptionId);
      if (existing && existing.lastEventAt.getTime() > record.lastEventAt.getTime()) return "stale";
      subscriptions.set(record.paddleSubscriptionId, { ...record });
      return "saved";
    },
    webhookProcessed: async (eventId) => webhooks.has(eventId),
    markWebhookProcessed: async (eventId) => {
      webhooks.add(eventId);
    },
    spend: async (day) => spendByDay.get(day) ?? 0,
    addSpend: async (day, microUsd) => {
      spendByDay.set(day, (spendByDay.get(day) ?? 0) + microUsd);
    },
  };
}
