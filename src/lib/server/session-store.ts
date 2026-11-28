import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { dataDir, pinGeneration, writePrivateFile } from "./access-store";

/**
 * Sessões individuais do modo private. O cookie leva um token aleatório
 * (256 bits) que não significa nada sozinho; no disco (data/sessoes.json, 0600)
 * fica só o SHA-256 dele, com criação, expiração e a geração do PIN.
 *
 * - Expira no servidor: prazo absoluto e prazo sem uso.
 * - Logout revoga a sessão do aparelho; trocar o PIN revoga todas.
 * - Uma sessão de uma geração antiga do PIN nunca vale (mesmo se sobrar no arquivo).
 */

export const SESSION_TTL_MS = 30 * 24 * 60 * 60_000; // 30 dias
export const SESSION_IDLE_MS = 14 * 24 * 60 * 60_000; // 14 dias sem uso
const TOUCH_EVERY_MS = 60 * 60_000; // grava "último uso" no máximo 1x por hora
const MAX_SESSIONS = 50;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const sessionSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  generation: z.string().min(1),
  createdAt: z.number().int(),
  expiresAt: z.number().int(),
  lastSeenAt: z.number().int(),
});
type Session = z.infer<typeof sessionSchema>;
const fileSchema = z.object({ version: z.literal(1), sessions: z.array(sessionSchema).max(1_000) });

export class SessionStoreError extends Error {
  constructor() {
    super("Não consegui ler o arquivo de sessões.");
    this.name = "SessionStoreError";
  }
}

const sessionsPath = () => path.join(dataDir(), "sessoes.json");
const hashToken = (token: string) => createHash("sha256").update(token).digest("base64url");

let cache: { path: string; mtimeMs: number; size: number; ino: number; sessions: Session[] } | undefined;

function readSessions(): Session[] {
  const file = sessionsPath();
  let stats: { mtimeMs: number; size: number; ino: number };
  try {
    stats = statSync(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw new SessionStoreError();
  }
  if (cache?.path === file && cache.mtimeMs === stats.mtimeMs && cache.size === stats.size && cache.ino === stats.ino) {
    return cache.sessions;
  }
  try {
    const parsed = fileSchema.parse(JSON.parse(readFileSync(file, "utf8")));
    cache = { path: file, mtimeMs: stats.mtimeMs, size: stats.size, ino: stats.ino, sessions: parsed.sessions };
    return parsed.sessions;
  } catch {
    throw new SessionStoreError();
  }
}

function writeSessions(sessions: Session[]) {
  writePrivateFile(sessionsPath(), JSON.stringify({ version: 1, sessions }));
  cache = undefined;
}

const alive = (session: Session, generation: string | null, now: number) =>
  session.generation === generation && session.expiresAt > now && now - session.lastSeenAt < SESSION_IDLE_MS;

/** Abre uma sessão nova para este aparelho. Devolve o token (vai só para o cookie). */
export function createSession(now = Date.now()): { token: string; expiresAt: number } {
  const generation = pinGeneration();
  if (!generation) throw new Error("Não há PIN configurado.");
  const token = randomBytes(32).toString("base64url");
  const session: Session = {
    id: hashToken(token),
    generation,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
    lastSeenAt: now,
  };
  let current: Session[];
  try {
    current = readSessions();
  } catch {
    // Arquivo de sessões corrompido: recomeça do zero (derruba as sessões antigas).
    current = [];
  }
  const kept = current
    .filter((item) => alive(item, generation, now))
    .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
    .slice(0, MAX_SESSIONS - 1);
  writeSessions([session, ...kept]);
  return { token, expiresAt: session.expiresAt };
}

function findIndex(sessions: Session[], token: string): number {
  const id = Buffer.from(hashToken(token));
  return sessions.findIndex((session) => {
    const other = Buffer.from(session.id);
    return other.length === id.length && timingSafeEqual(other, id);
  });
}

/** A sessão existe, é da geração atual do PIN e não expirou? */
export function validateSession(token: string | undefined, now = Date.now()): boolean {
  if (!token || !TOKEN_PATTERN.test(token)) return false;
  const generation = pinGeneration();
  if (!generation) return false;
  const sessions = readSessions();
  const index = findIndex(sessions, token);
  const session = sessions[index];
  if (!session || !alive(session, generation, now)) return false;
  if (now - session.lastSeenAt >= TOUCH_EVERY_MS) {
    const next = sessions.slice();
    next[index] = { ...session, lastSeenAt: now };
    try {
      writeSessions(next);
    } catch {
      // não conseguir gravar o "último uso" não derruba a sessão
    }
  }
  return true;
}

/** Logout: apaga a sessão deste aparelho. */
export function revokeSession(token: string | undefined): void {
  if (!token || !TOKEN_PATTERN.test(token)) return;
  let sessions: Session[];
  try {
    sessions = readSessions();
  } catch {
    sessions = [];
    writeSessions(sessions);
    return;
  }
  const index = findIndex(sessions, token);
  if (index === -1) return;
  writeSessions(sessions.filter((_, i) => i !== index));
}

/** Troca de PIN: derruba todos os aparelhos. */
export function revokeAllSessions(): void {
  writeSessions([]);
}

/** Usado nos testes. */
export function resetSessionStoreCache() {
  cache = undefined;
}
