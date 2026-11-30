import { ACCOUNT_AUTH_BASE_PATH } from "@/lib/billing/routes";
import { readBodyText } from "@/lib/server/errors";
import { assertHostedOrigin, hostedRoute } from "@/lib/server/hosted/services";
import { tooMany } from "@/lib/server/rate-limit";

export const runtime = "nodejs";

export const GET = hostedRoute((request, services) => services.authHandler(request));

export const POST = hostedRoute(async (request, services) => {
  assertHostedOrigin(request, services.config);
  if (new URL(request.url).pathname.replace(/\/+$/, "") === `${ACCOUNT_AUTH_BASE_PATH}/sign-in/magic-link`) {
    const wait = await services.repo.acceptRate("auth:magic-link", 30, 500, services.now());
    if (wait) throw tooMany(wait);
  }
  const body = await readBodyText(request, 16 * 1024);
  return services.authHandler(new Request(request.url, { method: "POST", headers: request.headers, body }));
});
