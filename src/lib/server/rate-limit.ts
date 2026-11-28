import "server-only";
import { trustedClientId } from "./deployment";
import { ApiError } from "./errors";

/**
 * Limites em memória (janela deslizante), com retenção limitada: no máximo
 * MAX_KEYS chaves; as mais antigas saem primeiro. Em serverless cada instância
 * tem seu próprio contador, então isto é proteção contra abuso, não cota exata.
 *
 * Cada categoria tem um limite global (todos os clientes somados) e um limite
 * por cliente, que só existe quando a identidade do cliente vem de um header
 * de fronteira confiável (ANKI_STUDIO_TRUSTED_IP_HEADER, ver deployment.ts).
 */
const MAX_KEYS = 10_000;
const hits = new Map<string, number[]>();

/** Cliente confiável (IP da fronteira) ou "untrusted" quando não dá para saber. */
export function clientIp(request: Request): string {
  return trustedClientId(request) ?? "untrusted";
}

function prune(now: number, windowMs: number) {
  if (hits.size <= MAX_KEYS) return;
  for (const [key, times] of hits) {
    if (times.every((time) => now - time >= windowMs)) hits.delete(key);
  }
  // Ainda cheio: descarta as chaves menos recentes (ordem de inserção do Map).
  for (const key of hits.keys()) {
    if (hits.size <= MAX_KEYS) break;
    hits.delete(key);
  }
}

/** Quanto falta (em segundos) para a chave voltar a ter vaga, ou 0 se já tem. */
function retryAfter(key: string, limit: number, windowMs: number, now: number): number {
  const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
  if (recent.length < limit) return 0;
  return Math.max(1, Math.ceil((windowMs - (now - (recent[recent.length - limit] ?? now))) / 1000));
}

function record(key: string, limit: number, windowMs: number, now: number) {
  const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
  recent.push(now);
  hits.delete(key);
  hits.set(key, recent.slice(-limit));
  prune(now, windowMs);
}

function tooMany(seconds: number): ApiError {
  return new ApiError(429, `Muitas requisições. Tente de novo em ${seconds}s.`, "rate_limited");
}

export function checkRateLimit(key: string, limit: number, windowMs = 60_000, now = Date.now()): void {
  const wait = retryAfter(key, limit, windowMs, now);
  if (wait > 0) throw tooMany(wait);
  record(key, limit, windowMs, now);
}

export interface RateLimitRule {
  /** Teto somando todos os clientes. */
  global: number;
  /** Teto por cliente confiável (ignorado quando o cliente não é identificável). */
  perClient: number;
  windowMs?: number;
}

/**
 * Confere o global e o do cliente antes de contar qualquer um, para uma
 * requisição recusada não gastar a vaga do outro balde.
 */
export function enforceRateLimit(category: string, request: Request, rule: RateLimitRule, now = Date.now()): void {
  const windowMs = rule.windowMs ?? 60_000;
  const client = trustedClientId(request);
  const keys: Array<[string, number]> = [[`${category}:global`, rule.global]];
  if (client) keys.push([`${category}:client:${client}`, rule.perClient]);
  const wait = Math.max(...keys.map(([key, limit]) => retryAfter(key, limit, windowMs, now)));
  if (wait > 0) throw tooMany(wait);
  for (const [key, limit] of keys) record(key, limit, windowMs, now);
}

export function resetRateLimit() {
  hits.clear();
}
