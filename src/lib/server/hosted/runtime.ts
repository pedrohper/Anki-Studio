import "server-only";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { betterAuth } from "better-auth/minimal";
import { magicLink } from "better-auth/plugins/magic-link";
import { ACCOUNT_AUTH_BASE_PATH } from "@/lib/billing/routes";
import type { HostedConfig } from "./config";
import { ensureTrial } from "./credits";
import { consoleEmailSender, createResendSender, magicLinkEmail } from "./email";
import { createPaddleClient } from "./paddle";
import { createPrismaBillingRepository, prismaClient } from "./prisma-repository";
import type { HostedServices } from "./services";

/**
 * Dependências reais do modo hosted. Só é importado (dinamicamente) por
 * services.ts quando o modo é hosted e a configuração está completa.
 */
export function createRuntimeServices(config: HostedConfig): HostedServices {
  const db = prismaClient(config.databaseUrl);
  const repo = createPrismaBillingRepository(db);
  const email = config.email.resendApiKey
    ? createResendSender(config.email.resendApiKey, config.email.from)
    : consoleEmailSender;

  const auth = betterAuth({
    appName: "Anki Studio",
    baseURL: config.appOrigin,
    basePath: ACCOUNT_AUTH_BASE_PATH,
    secret: config.authSecret,
    database: prismaAdapter(db, { provider: "postgresql" }),
    trustedOrigins: [config.appOrigin],
    socialProviders: config.google
      ? { google: { clientId: config.google.clientId, clientSecret: config.google.clientSecret } }
      : {},
    session: {
      expiresIn: 60 * 60 * 24 * 30,
    },
    advanced: { cookiePrefix: "anki_studio" },
    logger: {
      log: (level) => {
        console.error(`[hosted-auth] ${level}`);
      },
    },
    databaseHooks: {
      session: {
        create: {
          after: async (session) => {
            const user = await db.user.findUnique({ where: { id: session.userId } });
            if (user?.emailVerified) await repo.withUser(user.id, (tx) => ensureTrial(tx, user));
          },
        },
      },
    },
    plugins: [
      magicLink({
        expiresIn: 10 * 60,
        storeToken: "hashed",
        sendMagicLink: async ({ email: to, url }) => {
          await email.send(magicLinkEmail(to, url));
        },
      }),
    ],
  });

  return {
    config,
    repo,
    paddle: createPaddleClient(config.paddle),
    email,
    authHandler: (request) => auth.handler(request),
    async getSessionUser(request) {
      const session = await auth.api.getSession({ headers: request.headers });
      if (!session) return null;
      const { user } = session;
      return { id: user.id, email: user.email, name: user.name || null, emailVerified: user.emailVerified };
    },
    now: () => new Date(),
  };
}
