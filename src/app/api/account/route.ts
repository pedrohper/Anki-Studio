import { accountStatus } from "@/lib/server/hosted/account";
import { hostedRoute } from "@/lib/server/hosted/services";

export const runtime = "nodejs";

export const GET = hostedRoute(async (request, services) => Response.json(await accountStatus(request, services)));
