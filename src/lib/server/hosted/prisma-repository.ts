import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../../../prisma/generated/client";
import type { BillingRepository, LedgerTx, SubscriptionRecord } from "./repository";

/**
 * Repositório real (Postgres/Neon via Prisma). Só é carregado no modo hosted
 * por import dinâmico (services.ts): o build e os modos public/private não
 * precisam de DATABASE_URL.
 */

type Db = InstanceType<typeof PrismaClient>;

const globalForPrisma = globalThis as unknown as { __ankiPrisma?: { url: string; client: Db } };

/** Um cliente por processo (o hot reload do Next não abre conexões novas a cada edição). */
export function prismaClient(databaseUrl: string): Db {
  const cached = globalForPrisma.__ankiPrisma;
  if (cached && cached.url === databaseUrl) return cached.client;
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  globalForPrisma.__ankiPrisma = { url: databaseUrl, client };
  return client;
}

function toRecord(row: {
  userId: string;
  paddleSubscriptionId: string;
  paddleCustomerId: string;
  paddlePriceId: string | null;
  status: SubscriptionRecord["status"];
  interval: SubscriptionRecord["interval"];
  currency: SubscriptionRecord["currency"];
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  lastEventAt: Date;
}): SubscriptionRecord {
  return {
    userId: row.userId,
    paddleSubscriptionId: row.paddleSubscriptionId,
    paddleCustomerId: row.paddleCustomerId,
    paddlePriceId: row.paddlePriceId,
    status: row.status,
    interval: row.interval,
    currency: row.currency,
    currentPeriodStart: row.currentPeriodStart,
    currentPeriodEnd: row.currentPeriodEnd,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    lastEventAt: row.lastEventAt,
  };
}

export function createPrismaBillingRepository(db: Db): BillingRepository {
  const balance = async (userId: string) =>
    (await db.creditLedger.aggregate({ where: { userId }, _sum: { amount: true } }))._sum.amount ?? 0;

  return {
    withLedger: (userId, work) =>
      db.$transaction(
        async (tx) => {
          // Uma operação de crédito por pessoa por vez (reserva concorrente não deixa o saldo negativo).
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
          const ledgerTx: LedgerTx = {
            balance: async () =>
              (await tx.creditLedger.aggregate({ where: { userId }, _sum: { amount: true } }))._sum.amount ?? 0,
            hasKey: async (idempotencyKey) =>
              (await tx.creditLedger.count({ where: { idempotencyKey } })) > 0,
            append: async (entry) => {
              await tx.creditLedger.create({
                data: {
                  userId,
                  kind: entry.kind,
                  amount: entry.amount,
                  reason: entry.reason,
                  requestId: entry.requestId ?? null,
                  idempotencyKey: entry.idempotencyKey,
                },
              });
            },
            lastGrant: async (reason) =>
              tx.creditLedger.findFirst({
                where: { userId, kind: "grant", reason },
                orderBy: { createdAt: "desc" },
                select: { amount: true, idempotencyKey: true },
              }),
            count: (kind, reasons, since) =>
              tx.creditLedger.count({ where: { userId, kind, reason: { in: reasons }, createdAt: { gte: since } } }),
          };
          return work(ledgerTx);
        },
        { timeout: 15_000 },
      ),
    balance,
    userExists: async (userId) => (await db.user.count({ where: { id: userId } })) > 0,
    latestSubscription: async (userId) => {
      const row = await db.subscription.findFirst({ where: { userId }, orderBy: { lastEventAt: "desc" } });
      return row ? toRecord(row) : null;
    },
    subscriptionByPaddleId: async (paddleSubscriptionId) => {
      const row = await db.subscription.findUnique({ where: { paddleSubscriptionId } });
      return row ? toRecord(row) : null;
    },
    saveSubscription: async (record) =>
      db.$transaction(async (tx) => {
        const existing = await tx.subscription.findUnique({
          where: { paddleSubscriptionId: record.paddleSubscriptionId },
          select: { lastEventAt: true },
        });
        if (existing && existing.lastEventAt.getTime() > record.lastEventAt.getTime()) return "stale" as const;
        await tx.subscription.upsert({
          where: { paddleSubscriptionId: record.paddleSubscriptionId },
          create: record,
          update: record,
        });
        return "saved" as const;
      }),
    webhookProcessed: async (eventId) => (await db.processedWebhook.count({ where: { eventId } })) > 0,
    markWebhookProcessed: async (eventId, eventType) => {
      await db.processedWebhook.upsert({ where: { eventId }, create: { eventId, eventType }, update: {} });
    },
    spend: async (day) => Number((await db.hostedSpend.findUnique({ where: { day } }))?.microUsd ?? 0),
    addSpend: async (day, microUsd) => {
      const amount = BigInt(Math.max(0, Math.round(microUsd)));
      await db.hostedSpend.upsert({
        where: { day },
        create: { day, microUsd: amount },
        update: { microUsd: { increment: amount } },
      });
    },
  };
}
