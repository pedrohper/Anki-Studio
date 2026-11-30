import "server-only";
import { accessState } from "./access-store";
import { deploymentHealth, isAllowedOrigin, isPrivateMode, isTunnelEnabled } from "./deployment";
import { getEnv } from "./env";
import { ApiError } from "./errors";
import { enforceDurableRateLimit, enforceRateLimit } from "./rate-limit";
import { sessionTokenFrom } from "./session-cookie";
import { validateSession } from "./session-store";

/** Quantas vezes o limite por cliente cabe no teto global da categoria. */
const GLOBAL_FACTOR = 10;

/**
 * Limite por grupo de rota (IA, rede, arquivos): global da categoria e por
 * cliente confiável. O limite em memória é conferido na hora (lança o 429 de
 * forma síncrona); a promessa devolvida cobre o armazenamento durável opcional
 * (ver rate-limit.ts), por isso as rotas fazem `await guard(...)`.
 */
export function guard(request: Request, bucket: "ai" | "network" | "files"): Promise<void> {
  const perMinute = getEnv().RATE_LIMIT_PER_MINUTE;
  const perClient = bucket === "ai" ? perMinute : perMinute * 3;
  const rule = { perClient, global: perClient * GLOBAL_FACTOR };
  enforceRateLimit(bucket, request, rule);
  return enforceDurableRateLimit(bucket, request, rule);
}

/** Rotas que só existem no modo private (admin, acesso, Anki, rede, lembrete, store): 404 fora dele. */
export function requirePrivateMode() {
  if (!isPrivateMode() || process.env.VERCEL) {
    throw new ApiError(404, "Recurso indisponível neste servidor.", "not_available");
  }
  const health = deploymentHealth();
  if (!health.ok) throw new ApiError(503, "Servidor sem configuração de acesso válida.", "misconfigured");
}

/**
 * Modo private + PIN provisionado e legível. acesso.json ilegível ou ausente
 * dá 503 (nunca abre o app; o PIN é criado só no host).
 */
export function requireProvisionedAccess() {
  requirePrivateMode();
  const state = accessState();
  if (state.status === "error") {
    throw new ApiError(503, "Não consegui ler a configuração de acesso do servidor.", "access_unavailable");
  }
  if (state.status === "missing") {
    throw new ApiError(
      503,
      "O PIN ainda não foi configurado no servidor. Rode node scripts/configurar-pin.mjs no host.",
      "not_provisioned",
    );
  }
}

/** Mutações de sessão/admin só aceitam a origem canônica (ou o túnel ativo). */
export function assertSameOrigin(request: Request) {
  if (!isAllowedOrigin(request)) {
    throw new ApiError(403, "Pedido recusado: origem não permitida.", "bad_origin");
  }
}

/**
 * Rotas de admin/uso local: modo private, PIN provisionado, sessão válida e,
 * em mutações, origem permitida. O proxy já confere a sessão; aqui é a
 * segunda camada (a rota não confia em ter sido chamada pelo proxy).
 */
export function requireSession(request: Request) {
  requireProvisionedAccess();
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) assertSameOrigin(request);
  if (!validateSession(sessionTokenFrom(request))) {
    throw new ApiError(401, "Digite o PIN do Anki Studio para continuar.", "unauthorized");
  }
}

export function requireTunnelSession(request: Request) {
  requireSession(request);
  if (!isTunnelEnabled()) throw new ApiError(404, "Túnel desabilitado neste servidor.", "not_available");
}
