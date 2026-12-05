import { portalResponseSchema } from "@/lib/schemas/billing";
import { ApiError } from "@/lib/server/errors";
import { assertHostedOrigin, hostedRoute, requireVerifiedUser } from "@/lib/server/hosted/services";

export const runtime = "nodejs";

export const POST = hostedRoute(async (request, services) => {
  const user = await requireVerifiedUser(request, services);
  assertHostedOrigin(request, services.config);
  const subscription = await services.repo.withUser(user.id, (tx) => tx.latestSubscription());
  if (!subscription) throw new ApiError(404, "Nenhuma assinatura foi encontrada nesta conta.", "no_subscription");
  const url = await services.paddle.createPortalSession(subscription.paddleCustomerId, [
    subscription.paddleSubscriptionId,
  ]);
  return Response.json(portalResponseSchema.parse({ url }));
});
