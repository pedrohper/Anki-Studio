import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../../../prisma/generated/client";
import { type BillingRepository, rateDecision } from "./repository";

const globalForPrisma = globalThis as typeof globalThis & {
  __ankiPrisma?: { url: string; client: PrismaClient };
};

/** Um cliente por processo, inclusive durante o hot reload. */
export function prismaClient(databaseUrl: string): PrismaClient {
  const cached = globalForPrisma.__ankiPrisma;
  if (cached && cached.url === databaseUrl) return cached.client;
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  globalForPrisma.__ankiPrisma = { url: databaseUrl, client };
  return client;
}

export function createPrismaBillingRepository(db: PrismaClient): BillingRepository {
  type Transaction = Parameters<Parameters<typeof db.$transaction>[0]>[0];
  const lock = (tx: Transaction, key: string) =>
    tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;

  return {
    withUser: (userId, work) =>
      db.$transaction(
        async (tx) => {
          await lock(tx, `billing:${userId}`);
          return work({
            balances: async () => {
              const { _sum } = await tx.creditLedger.aggregate({
                where: { userId },
                _sum: { amount: true, subscriptionAmount: true },
              });
              return { total: _sum.amount ?? 0, subscription: _sum.subscriptionAmount ?? 0 };
            },
            entry: (idempotencyKey) => tx.creditLedger.findFirst({ where: { userId, idempotencyKey } }),
            append: async (entry) => {
              await tx.creditLedger.create({ data: { ...entry, userId } });
            },
            lastSubscriptionGrant: () =>
              tx.creditLedger.findFirst({
                where: { userId, kind: "grant", reason: "subscription" },
                orderBy: { sequence: "desc" },
              }),
            claimTrial: async (emailHash) =>
              (await tx.trialClaim.createMany({ data: [{ emailHash }], skipDuplicates: true })).count === 1,
            recentGenerations: (reviewMaterial, since) =>
              tx.creditLedger.findMany({
                where: { userId, kind: "settle", reviewMaterial, createdAt: { gte: since } },
                orderBy: { createdAt: "desc" },
              }),
            reviewReservations: (reviewOf) =>
              tx.creditLedger.findMany({ where: { userId, kind: "reserve", reviewOf } }),
            staleReservations: (before) =>
              tx.$queryRaw`
              SELECT r.* FROM credit_ledger r
              WHERE r."userId" = ${userId} AND r.kind = 'reserve' AND r."createdAt" < ${before}
              AND NOT EXISTS (
                SELECT 1 FROM credit_ledger t WHERE t."requestId" = r."requestId" AND t.kind IN ('settle', 'refund')
              ) ORDER BY r."createdAt" LIMIT 150`,
            latestSubscription: () =>
              tx.subscription.findFirst({ where: { userId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
            subscription: (paddleSubscriptionId) =>
              tx.subscription.findFirst({ where: { userId, paddleSubscriptionId } }),
            saveSubscription: async (record) => {
              await tx.subscription.upsert({
                where: { paddleSubscriptionId: record.paddleSubscriptionId },
                create: record,
                update: record,
              });
            },
            paidPeriod: (paddleSubscriptionId, at) =>
              tx.paidPeriod.findFirst({
                where: { paddleSubscriptionId, startsAt: { lte: at }, endsAt: { gt: at } },
                orderBy: { startsAt: "desc" },
              }),
            savePaidPeriod: async (paddleSubscriptionId, period) => {
              await tx.paidPeriod.createMany({ data: [{ paddleSubscriptionId, ...period }], skipDuplicates: true });
            },
            openCheckout: () => tx.billingCheckout.findFirst({ where: { userId, open: true } }),
            saveCheckout: async (record) => {
              await tx.billingCheckout.upsert({
                where: { id: record.id },
                create: record,
                update: { open: record.open },
              });
            },
            claimWebhook: async (eventId, eventType) =>
              (await tx.processedWebhook.createMany({ data: [{ eventId, eventType }], skipDuplicates: true })).count ===
              1,
          });
        },
        { isolationLevel: "ReadCommitted", timeout: 45_000 },
      ),
    checkout: (id) => db.billingCheckout.findUnique({ where: { id } }),
    subscription: (paddleSubscriptionId) => db.subscription.findUnique({ where: { paddleSubscriptionId } }),
    webhookProcessed: async (eventId) => (await db.processedWebhook.count({ where: { eventId } })) > 0,
    acceptRate: (key, minute, day, now) =>
      db.$transaction(
        async (tx) => {
          await lock(tx, `rate:${key}`);
          const previous = await tx.hostedRate.findUnique({ where: { key } });
          const { wait, next } = rateDecision(now, { minute, day }, previous);
          if (!wait) await tx.hostedRate.upsert({ where: { key }, create: { key, ...next }, update: next });
          return wait;
        },
        { isolationLevel: "ReadCommitted" },
      ),
    spend: async (day) => Number((await db.hostedSpend.findUnique({ where: { day } }))?.microUsd ?? 0),
    addSpend: async (day, microUsd) => {
      const amount = BigInt(microUsd);
      await db.hostedSpend.upsert({
        where: { day },
        create: { day, microUsd: amount },
        update: { microUsd: { increment: amount } },
      });
    },
  };
}
