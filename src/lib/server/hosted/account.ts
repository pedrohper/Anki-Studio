import "server-only";
import { nextCreditRefill } from "@/lib/billing/credits";
import { currencyForCountry, PLANS } from "@/lib/billing/plans";
import { ANONYMOUS_ACCOUNT, type AccountStatus, accountStatusSchema } from "@/lib/schemas/billing";
import { ensureSubscriptionGrant, ensureTrial, isProStatus } from "./credits";
import type { HostedServices } from "./services";

/**
 * País do visitante, só para sugerir a moeda (não é decisão de segurança):
 * header da borda da Vercel ou da Cloudflare.
 */
export function visitorCountry(request: Request): string | null {
  return request.headers.get("x-vercel-ip-country") ?? request.headers.get("cf-ipcountry");
}

/** Status da conta (GET /api/account). Concede o teste e a recarga do mês, se faltarem. */
export async function accountStatus(request: Request, services: HostedServices): Promise<AccountStatus> {
  const suggestedCurrency = currencyForCountry(visitorCountry(request));
  const user = await services.getSessionUser(request);
  if (!user) return accountStatusSchema.parse({ ...ANONYMOUS_ACCOUNT, hosted: true, suggestedCurrency });

  const { repo } = services;
  const now = services.now();
  await ensureTrial(repo, user);
  const subscription = await repo.latestSubscription(user.id);
  await ensureSubscriptionGrant(repo, subscription, now);

  const pro = isProStatus(subscription?.status);
  const balance = Math.max(0, await repo.balance(user.id));
  const renewsAt =
    pro && subscription?.currentPeriodStart
      ? nextCreditRefill(subscription.currentPeriodStart, now, subscription.currentPeriodEnd).toISOString()
      : null;

  return accountStatusSchema.parse({
    hosted: true,
    signedIn: true,
    user: { id: user.id, email: user.email, name: user.name },
    plan: pro ? "pro" : "free",
    subscription: subscription
      ? {
          status: subscription.status,
          interval: subscription.interval,
          currency: subscription.currency,
          currentPeriodEnd: (subscription.currentPeriodEnd ?? subscription.lastEventAt).toISOString(),
          cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
        }
      : null,
    credits: { balance, monthlyAllowance: pro ? PLANS.pro.monthlyCredits : 0, renewsAt },
    suggestedCurrency,
  });
}
