import { checkoutRequestSchema, checkoutResponseSchema } from "@/lib/schemas/billing";
import { ApiError, readJson } from "@/lib/server/errors";
import { isProStatus } from "@/lib/server/hosted/credits";
import { assertHostedOrigin, hostedRoute, requireVerifiedUser } from "@/lib/server/hosted/services";

export const runtime = "nodejs";

export const POST = hostedRoute(async (request, services) => {
  const { config, repo, paddle } = services;
  const user = await requireVerifiedUser(request, services);
  assertHostedOrigin(request, config);
  const { currency, interval } = await readJson(request, checkoutRequestSchema, { maxBytes: 4096 });
  const priceId = config.paddle.prices[`${interval}_${currency}`];
  const result = await repo.withUser(user.id, async (tx) => {
    const subscription = await tx.latestSubscription();
    if (isProStatus(subscription?.status) || subscription?.status === "paused") {
      throw new ApiError(409, "Já existe uma assinatura ou um pagamento em processamento.", "already_subscribed");
    }
    const open = await tx.openCheckout();
    if (open?.priceId === priceId) return { transactionId: open.id, url: open.url };
    if (open) {
      await paddle.cancelTransaction(open.id);
      await tx.saveCheckout({ ...open, open: false });
    }
    const customerId =
      subscription?.paddleCustomerId ?? open?.customerId ?? (await paddle.findOrCreateCustomer(user.email));
    const transaction = await paddle.createTransaction({ priceId, customerId, currency });
    await tx.saveCheckout({ ...transaction, userId: user.id, customerId, priceId, interval, currency, open: true });
    return { transactionId: transaction.id, url: transaction.url };
  });
  return Response.json(checkoutResponseSchema.parse(result));
});
