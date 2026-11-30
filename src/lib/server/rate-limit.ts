import "server-only";
import { isIP } from "node:net";
import { isOpenSiteMode, trustedClientId } from "./deployment";
import { ApiError } from "./errors";

/**
 * Limites em memória (janela deslizante), com retenção limitada: no máximo
 * MAX_KEYS chaves; as mais antigas saem primeiro. Em serverless cada instância
 * tem seu próprio contador, então isto é proteção contra abuso, não cota exata.
 *
 * Cada categoria tem um limite global (todos os clientes somados) e um limite
 * por cliente, que só existe quando a identidade do cliente vem de um header
 * de fronteira confiável (ANKI_STUDIO_TRUSTED_IP_HEADER, ou x-real-ip na
 * Vercel; ver deployment.ts).
 *
 * Opcionalmente, um armazenamento durável (ex.: Redis via REST) pode ser
 * plugado com setRateLimitStore: ele soma os pedidos de todas as instâncias.
 * O limite em memória continua valendo como primeira linha.
 */
const MAX_KEYS = 10_000;
const hits = new Map<string, number[]>();

/** Cliente confiável (IP da fronteira) ou "untrusted" quando não dá para saber. */
export function clientIp(request: Request): string {
  return trustedClientId(request) ?? "untrusted";
}

/**
 * Primeiros 64 bits de um IPv6 (ex.: "2001:db8:1:2::/64"). Uma conexão
 * doméstica costuma receber um /64 inteiro, então contar por endereço deixaria
 * a pessoa trocar de IP a cada pedido. IPv4 (inclusive o mapeado em IPv6) fica igual.
 */
export function ipv6Prefix64(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  const dotted = ip.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted?.[1]) return dotted[1];
  const [head = "", tail] = ip.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups =
    tail === undefined ? left : [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right];
  const prefix = groups.slice(0, 4).map((group) => Number.parseInt(group || "0", 16).toString(16));
  return `${prefix.join(":")}::/64`;
}

/**
 * Chave do cliente no limite por cliente. No site aberto (public ou hosted) o
 * IPv6 é agrupado por /64; no private a chave segue sendo o IP exato, como antes.
 */
export function rateLimitClientKey(request: Request): string | null {
  const ip = trustedClientId(request);
  if (!ip) return null;
  return isOpenSiteMode() ? ipv6Prefix64(ip) : ip;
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

/** Chaves (e limites) que um pedido da categoria consome: global e, se houver, do cliente. */
function limitKeys(category: string, request: Request, rule: RateLimitRule): Array<[string, number]> {
  const client = rateLimitClientKey(request);
  const keys: Array<[string, number]> = [[`${category}:global`, rule.global]];
  if (client) keys.push([`${category}:client:${client}`, rule.perClient]);
  return keys;
}

/**
 * Confere o global e o do cliente antes de contar qualquer um, para uma
 * requisição recusada não gastar a vaga do outro balde.
 */
export function enforceRateLimit(category: string, request: Request, rule: RateLimitRule, now = Date.now()): void {
  const windowMs = rule.windowMs ?? 60_000;
  const keys = limitKeys(category, request, rule);
  const wait = Math.max(...keys.map(([key, limit]) => retryAfter(key, limit, windowMs, now)));
  if (wait > 0) throw tooMany(wait);
  for (const [key, limit] of keys) record(key, limit, windowMs, now);
}

export interface KeyedLimit {
  key: string;
  limit: number;
  windowMs: number;
}

/**
 * Limites com chave própria (ex.: por conta no modo hosted, por minuto e por
 * dia). Confere todos antes de contar, como enforceRateLimit, e depois consulta
 * o armazenamento durável, se houver.
 */
export async function enforceKeyedLimits(limits: KeyedLimit[], now = Date.now()): Promise<void> {
  const wait = Math.max(0, ...limits.map(({ key, limit, windowMs }) => retryAfter(key, limit, windowMs, now)));
  if (wait > 0) throw tooMany(wait);
  for (const { key, limit, windowMs } of limits) record(key, limit, windowMs, now);
  const store = durableStore;
  if (!store) return;
  let results: RateLimitHit[];
  try {
    results = await Promise.all(limits.map(({ key, limit, windowMs }) => store.hit(key, limit, windowMs)));
  } catch (error) {
    console.warn(
      "[rate-limit] armazenamento durável indisponível:",
      error instanceof Error ? error.name : typeof error,
    );
    return;
  }
  const blocked = results.filter((result) => !result.allowed);
  if (blocked.length) throw tooMany(Math.max(1, ...blocked.map((result) => Math.ceil(result.retryAfterSeconds))));
}

// ---------- armazenamento durável (opcional) ----------

export interface RateLimitHit {
  /** O pedido ainda cabe no limite da janela? */
  allowed: boolean;
  /** Segundos até abrir vaga (usado só quando allowed = false). */
  retryAfterSeconds: number;
}

/**
 * Contador compartilhado entre instâncias (Upstash/Vercel KV, Redis…). `hit`
 * conta o pedido na chave e diz se ele ainda cabe em `limit` por `windowMs`.
 * A implementação cuida do prefixo das chaves e da expiração.
 */
export interface RateLimitStore {
  hit(key: string, limit: number, windowMs: number): Promise<RateLimitHit>;
}

let durableStore: RateLimitStore | null = null;

/** Liga (ou desliga, com null) o armazenamento durável. Sem ele, só vale a memória. */
export function setRateLimitStore(store: RateLimitStore | null) {
  durableStore = store;
}

/**
 * Segunda linha, depois do limite em memória: consulta o armazenamento
 * durável, se houver. Se ele falhar (rede, credencial), segue só com a
 * memória: o site não pode cair porque o contador externo caiu.
 */
export async function enforceDurableRateLimit(category: string, request: Request, rule: RateLimitRule): Promise<void> {
  const store = durableStore;
  if (!store) return;
  const windowMs = rule.windowMs ?? 60_000;
  let results: RateLimitHit[];
  try {
    results = await Promise.all(
      limitKeys(category, request, rule).map(([key, limit]) => store.hit(key, limit, windowMs)),
    );
  } catch (error) {
    console.warn(
      "[rate-limit] armazenamento durável indisponível:",
      error instanceof Error ? error.name : typeof error,
    );
    return;
  }
  const blocked = results.filter((result) => !result.allowed);
  if (blocked.length) throw tooMany(Math.max(1, ...blocked.map((result) => Math.ceil(result.retryAfterSeconds))));
}

export function resetRateLimit() {
  hits.clear();
}
