import "server-only";
import { isLoopbackHost } from "../deployment";
import { ApiError } from "../errors";
import { type HostedConfig, requireHostedConfig, requireHostedMode } from "./config";
import type { EmailSender } from "./email";
import type { PaddleClient } from "./paddle";
import type { BillingRepository } from "./repository";

/**
 * Dependências do modo hosted num lugar só. As reais (Prisma, Better Auth,
 * Paddle, Resend) entram por import dinâmico, então o modo public/private e o
 * build nunca carregam nem exigem nada disso. Os testes trocam tudo com
 * setHostedServicesForTests (repositório em memória, sessão falsa, Paddle falsa).
 */

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  emailVerified: boolean;
}

export interface HostedServices {
  config: HostedConfig;
  repo: BillingRepository;
  paddle: PaddleClient;
  email: EmailSender;
  getSessionUser(request: Request): Promise<SessionUser | null>;
  /** Handler do Better Auth (rotas em ACCOUNT_AUTH_BASE_PATH). */
  authHandler(request: Request): Promise<Response>;
  now(): Date;
}

let override: HostedServices | null = null;
let runtime: Promise<HostedServices> | null = null;

export function setHostedServicesForTests(services: HostedServices | null) {
  override = services;
}

/** 404 fora do hosted; 503 sem configuração; senão as dependências prontas. */
export async function hostedServices(): Promise<HostedServices> {
  requireHostedMode();
  if (override) return override;
  const config = requireHostedConfig();
  if (!runtime) {
    runtime = import("./runtime").then((module) => module.createRuntimeServices(config));
    runtime.catch(() => {
      runtime = null;
    });
  }
  try {
    return await runtime;
  } catch (error) {
    console.error("[hosted] falha ao iniciar:", error instanceof Error ? error.name : typeof error);
    throw new ApiError(503, "O plano Pro está indisponível no momento. Tente de novo mais tarde.", "hosted_unavailable");
  }
}

/**
 * Mutações com cookie de sessão só da origem do app (BETTER_AUTH_URL). Fora
 * de produção também valem páginas abertas em localhost.
 */
export function assertHostedOrigin(request: Request, config: HostedConfig) {
  const origin = request.headers.get("origin");
  if (origin && origin === config.appOrigin) return;
  if (origin && process.env.NODE_ENV !== "production") {
    try {
      const url = new URL(origin);
      if ((url.protocol === "http:" || url.protocol === "https:") && isLoopbackHost(url.hostname)) return;
    } catch {
      // cai no 403
    }
  }
  throw new ApiError(403, "Pedido recusado: origem não permitida.", "bad_origin");
}

export function authRequired(): ApiError {
  return new ApiError(401, "Entre na sua conta para usar a IA sem chave própria.", "auth_required");
}
