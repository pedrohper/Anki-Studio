import "server-only";
import { currencyForCountry, PLANS } from "@/lib/billing/plans";
import { type AccountStatus, ANONYMOUS_ACCOUNT, accountStatusSchema } from "@/lib/schemas/billing";
import { ensureTrial, isProStatus, recoverReservations, renewsAt, syncSubscriptionCredits } from "./credits";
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
  const { subscription, balance, period } = await repo.withUser(user.id, async (tx) => {
    await ensureTrial(tx, user);
    const subscription = await tx.latestSubscription();
    const period = await syncSubscriptionCredits(tx, subscription, now);
    await recoverReservations(tx, now);
    return { subscription, period, balance: (await tx.balances()).total };
  });
  const pro = isProStatus(subscription?.status);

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
    credits: {
      balance,
      monthlyAllowance: pro ? PLANS.pro.monthlyCredits : 0,
      renewsAt: renewsAt(subscription, period, now)?.toISOString() ?? null,
    },
    suggestedCurrency,
  });
}
