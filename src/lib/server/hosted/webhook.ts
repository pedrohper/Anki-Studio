import "server-only";
import { z } from "zod";
import { ApiError } from "../errors";
import { syncSubscriptionCredits } from "./credits";
import { billingUnavailable, type PaddleEvent, paddleSubscriptionSchema, paddleTransactionSchema } from "./paddle";
import type { CheckoutRecord, SubscriptionRecord } from "./repository";
import type { HostedServices } from "./services";

const LIFECYCLE_EVENTS = new Set([
  "subscription.created",
  "subscription.updated",
  "subscription.canceled",
  "subscription.past_due",
  "subscription.activated",
  "subscription.trialing",
  "subscription.paused",
  "subscription.resumed",
]);

const awaitingCheckout = () =>
  new ApiError(503, "A assinatura ainda está sendo sincronizada. Tente de novo em instantes.", "billing_pending");

function fromCheckout(checkout: CheckoutRecord, subscriptionId: string): SubscriptionRecord {
  return {
    userId: checkout.userId,
    paddleSubscriptionId: subscriptionId,
    paddleCustomerId: checkout.customerId,
    paddlePriceId: checkout.priceId,
    interval: checkout.interval,
    currency: checkout.currency,
    status: "active",
    currentPeriodStart: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    lastEventAt: new Date(0),
  };
}

/** Confirma evento, assinatura e créditos juntos. A ordem de entrega da Paddle pode variar. */
export async function applyPaddleEvent(event: PaddleEvent, { repo, now }: HostedServices): Promise<void> {
  const id = event.event_id;
  const type = event.event_type;
  if (await repo.webhookProcessed(id)) return;

  if (LIFECYCLE_EVENTS.has(type)) {
    const data = paddleSubscriptionSchema.parse(event.data);
    const existing = await repo.subscription(data.id);
    const checkout = data.transaction_id ? await repo.checkout(data.transaction_id) : null;
    const owner = existing ?? (checkout && fromCheckout(checkout, data.id));
    if (!owner) {
      if (data.custom_data?.ankiStudioCheckout && type !== "subscription.created") throw awaitingCheckout();
      return;
    }
    if (owner.paddleCustomerId !== data.customer_id) throw billingUnavailable();
    await repo.withUser(owner.userId, async (tx) => {
      if (!(await tx.claimWebhook(id, type))) return;
      const current = (await tx.subscription(data.id)) ?? owner;
      if (event.occurred_at <= current.lastEventAt) return;
      const period = data.current_billing_period;
      const record: SubscriptionRecord = {
        ...current,
        status: data.status,
        currentPeriodStart: period?.starts_at ?? current.currentPeriodStart,
        currentPeriodEnd: period?.ends_at ?? current.currentPeriodEnd,
        cancelAtPeriodEnd: data.scheduled_change?.action === "cancel",
        lastEventAt: event.occurred_at,
      };
      await tx.saveSubscription(record);
      await syncSubscriptionCredits(tx, await tx.latestSubscription(), now());
    });
    return;
  }

  if (type === "transaction.canceled") {
    const { id: checkoutId } = z.object({ id: z.string(), status: z.literal("canceled") }).parse(event.data);
    const checkout = await repo.checkout(checkoutId);
    if (checkout) {
      await repo.withUser(checkout.userId, async (tx) => {
        if (await tx.claimWebhook(id, type)) await tx.saveCheckout({ ...checkout, open: false });
      });
    }
    return;
  }

  if (type !== "transaction.completed") return;
  const data = paddleTransactionSchema.parse(event.data);
  const subId = data.subscription_id;
  const period = data.billing_period;
  if (!subId || !period) return;
  const checkout = await repo.checkout(data.id);
  if (!checkout && data.origin !== "subscription_recurring") return;
  const owner = (await repo.subscription(subId)) ?? (checkout && fromCheckout(checkout, subId));
  if (!owner) {
    if (data.custom_data?.ankiStudioCheckout) throw awaitingCheckout();
    return;
  }
  if (
    owner.paddleCustomerId !== data.customer_id ||
    owner.currency !== data.currency_code ||
    !data.items.some(({ price }) => price?.id === owner.paddlePriceId)
  ) {
    console.error("[paddle] pagamento não corresponde ao cliente, à moeda ou ao preço do checkout");
    throw billingUnavailable();
  }

  await repo.withUser(owner.userId, async (tx) => {
    if (!(await tx.claimWebhook(id, type))) return;
    const current = (await tx.subscription(subId)) ?? owner;
    if (
      current.lastEventAt.getTime() === 0 &&
      (!current.currentPeriodStart || period.starts_at > current.currentPeriodStart)
    ) {
      await tx.saveSubscription({ ...current, currentPeriodStart: period.starts_at, currentPeriodEnd: period.ends_at });
    }
    await tx.savePaidPeriod(subId, { startsAt: period.starts_at, endsAt: period.ends_at });
    if (checkout?.open) await tx.saveCheckout({ ...checkout, open: false });
    await syncSubscriptionCredits(tx, await tx.latestSubscription(), now());
  });
}
