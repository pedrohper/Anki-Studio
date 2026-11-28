import { trustedClientId } from "./deployment";
import { ApiError } from "./errors";
import { checkRateLimit } from "./rate-limit";

/**
 * Proteção contra quem tenta adivinhar o PIN.
 *
 * - Teto global de trabalho: no máximo GLOBAL_PER_MINUTE verificações de PIN
 *   por minuto no servidor todo (o scrypt custa CPU). Passou, 429 por segundos,
 *   sem bloqueio longo: um atacante não consegue trancar o dono fora por horas.
 * - Por cliente confiável (só com ANKI_STUDIO_TRUSTED_IP_HEADER): 5 tentativas
 *   por minuto e, depois de 10 erros seguidos, bloqueio daquele cliente por
 *   15 min, dobrando a cada novo bloqueio (até 24 h). Acertar zera o cliente.
 */
const GLOBAL_PER_MINUTE = 30;
const CLIENT_PER_MINUTE = 5;
const MAX_FAILURES = 10;
const BASE_LOCK_MS = 15 * 60_000;
const MAX_LOCK_MS = 24 * 60 * 60_000;
const MAX_CLIENTS = 2_000;

type ClientState = { failures: number; lockedUntil: number; locks: number };

// globalThis: as rotas do Next podem carregar este módulo mais de uma vez.
const store = globalThis as typeof globalThis & { __ankiPinGuard?: Map<string, ClientState> };
const clients = () => {
  store.__ankiPinGuard ??= new Map();
  return store.__ankiPinGuard;
};

function lockedMessage(until: number, now: number) {
  const minutes = Math.max(1, Math.ceil((until - now) / 60_000));
  return new ApiError(429, `Muitas tentativas erradas. Tente de novo em ${minutes} min.`, "pin_locked");
}

export function assertPinAttemptAllowed(request: Request, now = Date.now()) {
  const client = trustedClientId(request);
  if (client) {
    const state = clients().get(client);
    if (state && state.lockedUntil > now) throw lockedMessage(state.lockedUntil, now);
    checkRateLimit(`pin:client:${client}`, CLIENT_PER_MINUTE, 60_000, now);
  }
  checkRateLimit("pin:global", GLOBAL_PER_MINUTE, 60_000, now);
}

function parseArgs(requestOrNow?: Request | number, maybeNow?: number) {
  if (typeof requestOrNow === "number") return { client: null, now: requestOrNow };
  return { client: requestOrNow ? trustedClientId(requestOrNow) : null, now: maybeNow ?? Date.now() };
}

/** Conta um erro do cliente (sem cliente confiável, só o teto global vale). */
export function registerPinFailure(requestOrNow?: Request | number, maybeNow?: number) {
  const { client, now } = parseArgs(requestOrNow, maybeNow);
  if (!client) return;
  const map = clients();
  const state = map.get(client) ?? { failures: 0, lockedUntil: 0, locks: 0 };
  state.failures += 1;
  if (state.failures >= MAX_FAILURES) {
    state.lockedUntil = now + Math.min(BASE_LOCK_MS * 2 ** state.locks, MAX_LOCK_MS);
    state.locks += 1;
    state.failures = 0;
  }
  map.delete(client);
  map.set(client, state);
  for (const key of map.keys()) {
    if (map.size <= MAX_CLIENTS) break;
    const entry = map.get(key);
    if (entry && entry.lockedUntil > now) continue;
    map.delete(key);
  }
  for (const key of map.keys()) {
    if (map.size <= MAX_CLIENTS) break;
    map.delete(key);
  }
}

export function registerPinSuccess(request?: Request) {
  const client = request ? trustedClientId(request) : null;
  if (client) clients().delete(client);
}

export function resetPinGuard() {
  store.__ankiPinGuard = undefined;
}
