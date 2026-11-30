import "server-only";
import { ZodError } from "zod";
import { ApiError, errorResponse } from "../errors";
import { type HostedConfig, hostedUnavailable, requireHostedConfig, requireHostedMode } from "./config";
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
    throw hostedUnavailable();
  }
}

/** Mutações com cookie de sessão exigem a origem canônica. */
export function assertHostedOrigin(request: Request, config: HostedConfig) {
  if (request.headers.get("origin") !== config.appOrigin) {
    throw new ApiError(403, "Pedido recusado: origem não permitida.", "bad_origin");
  }
}

export async function requireVerifiedUser(request: Request, services: HostedServices): Promise<SessionUser> {
  const user = await services.getSessionUser(request);
  if (!user?.emailVerified)
    throw new ApiError(401, "Entre na sua conta com um e-mail verificado para continuar.", "auth_required");
  return user;
}

export function hostedRoute(handler: (request: Request, services: HostedServices) => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    let response: Response;
    try {
      response = await handler(request, await hostedServices());
    } catch (error) {
      response = errorResponse(
        error instanceof ZodError ? new ApiError(400, "Dados inválidos.", "invalid_request") : error,
      );
    }
    response.headers.set("cache-control", "private, no-store");
    return response;
  };
}
