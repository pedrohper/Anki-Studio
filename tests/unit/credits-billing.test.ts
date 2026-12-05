import { describe, expect, it } from "vitest";
import {
  ensureTrial,
  recoverReservations,
  refundCredits,
  reserveCredits,
  settleCredits,
  syncSubscriptionCredits,
} from "@/lib/server/hosted/credits";
import { createMemoryBillingRepository } from "@/lib/server/hosted/memory-repository";
import type { SubscriptionRecord } from "@/lib/server/hosted/repository";

const user = { id: "first", email: " Pessoa@Example.test ", emailVerified: true, name: null };
const subscription: SubscriptionRecord = {
  userId: user.id,
  paddleSubscriptionId: "sub_1",
  paddleCustomerId: "ctm_1",
  paddlePriceId: "pri_1",
  status: "active",
  interval: "year",
  currency: "USD",
  cancelAtPeriodEnd: false,
  lastEventAt: new Date("2026-01-31T00:00:00Z"),
  currentPeriodStart: new Date("2026-01-31T00:00:00Z"),
  currentPeriodEnd: new Date("2027-01-31T00:00:00Z"),
};

describe("razão de créditos", () => {
  it("concede o teste uma vez por e-mail normalizado e verificado", async () => {
    const repo = createMemoryBillingRepository();
    await Promise.all([
      repo.withUser("unverified", (tx) => ensureTrial(tx, { ...user, emailVerified: false })),
      repo.withUser("disposable", (tx) => ensureTrial(tx, { ...user, email: "temp@mailinator.com" })),
      repo.withUser(user.id, (tx) => ensureTrial(tx, user)),
      repo.withUser("second", (tx) => ensureTrial(tx, { ...user, email: "pessoa@example.test" })),
    ]);
    expect(repo.ledger).toMatchObject([{ kind: "grant", amount: 30, userId: user.id }]);
  });

  it("serializa reservas, fecha uma vez e não devolve uma reserva liquidada", async () => {
    const repo = createMemoryBillingRepository();
    const transaction = repo.withUser.bind(repo, user.id);
    await transaction((tx) => ensureTrial(tx, user));
    const reserve = (requestId: string) =>
      transaction((tx) => reserveCredits(tx, { requestId, amount: 20, reason: "generate" }));
    expect(await Promise.all([reserve("a"), reserve("b")])).toEqual(["reserved", "insufficient"]);
    expect(await reserve("a")).toBe("duplicate");
    expect(await transaction((tx) => refundCredits(tx, "a"))).toBe(true);
    expect(await transaction((tx) => refundCredits(tx, "a"))).toBe(false);
    expect(await reserve("b")).toBe("reserved");
    expect(await transaction((tx) => settleCredits(tx, "b"))).toBe(true);
    expect(await transaction((tx) => settleCredits(tx, "b"))).toBe(false);
    expect(await transaction((tx) => refundCredits(tx, "b"))).toBe(false);
    expect(await transaction((tx) => tx.balances())).toEqual({ total: 10, subscription: 0 });
  });

  it("vira o mês anual sem acumular e não devolve créditos vencidos", async () => {
    let now = new Date("2026-02-01T00:00:00Z");
    const repo = createMemoryBillingRepository(() => now);
    const transaction = repo.withUser.bind(repo, user.id);
    await transaction(async (tx) => {
      await tx.saveSubscription(subscription);
      await tx.savePaidPeriod(subscription.paddleSubscriptionId, {
        startsAt: subscription.currentPeriodStart!,
        endsAt: subscription.currentPeriodEnd!,
      });
      await ensureTrial(tx, user);
      await syncSubscriptionCredits(tx, subscription, now);
      await reserveCredits(tx, { requestId: "expired", amount: 2, reason: "generate" });
    });
    now = new Date("2026-02-28T00:00:00Z");
    await Promise.all([1, 2].map(() => transaction((tx) => syncSubscriptionCredits(tx, subscription, now))));
    await transaction((tx) => recoverReservations(tx, now));
    expect(repo.ledger.filter(({ reason }) => reason === "subscription")).toHaveLength(2);
    expect(repo.ledger.find(({ kind }) => kind === "refund")?.amount).toBe(0);
    expect(await transaction((tx) => tx.balances())).toEqual({ total: 150, subscription: 120 });
    await transaction((tx) => syncSubscriptionCredits(tx, { ...subscription, status: "canceled" }, now));
    expect(await transaction((tx) => tx.balances())).toEqual({ total: 30, subscription: 0 });
  });
});
