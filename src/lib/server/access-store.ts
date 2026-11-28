import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * PIN do Anki Studio no modo private. É provisionado no host pelo operador
 * (node scripts/configurar-pin.mjs) e fica em data/acesso.json, só com o hash
 * (scrypt) do PIN e um segredo aleatório que identifica a "geração" do PIN:
 * trocar o PIN troca o segredo e invalida todas as sessões (session-store.ts).
 *
 * Arquivo ausente = PIN não provisionado. Arquivo ilegível ou inválido = erro
 * (as rotas protegidas respondem 503: nunca abrimos o app por engano).
 */

/** PINs já salvos continuam valendo (4 a 12 números). */
export const PIN_PATTERN = /^\d{4,12}$/;
export const PIN_RULE = "O PIN precisa ter de 4 a 12 números.";
/** PINs novos ou trocados precisam ter de 6 a 12 números. */
export const NEW_PIN_PATTERN = /^\d{6,12}$/;
export const NEW_PIN_RULE = "O novo PIN precisa ter de 6 a 12 números.";

const fileSchema = z.object({
  version: z.literal(1),
  salt: z.string().min(1),
  hash: z.string().min(1),
  secret: z.string().min(16),
  updatedAt: z.string(),
});
type AccessFile = z.infer<typeof fileSchema>;

export class AccessStoreError extends Error {
  constructor() {
    super("Não consegui ler o arquivo de acesso.");
    this.name = "AccessStoreError";
  }
}

export function dataDir(): string {
  return process.env.ANKI_STUDIO_DATA_DIR || path.join(process.cwd(), "data");
}

/** Cria a pasta de dados só para o dono (0700) e corrige permissões frouxas. */
export function ensureDataDir(dir = dataDir()): string {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    if (process.platform !== "win32" && (statSync(/* turbopackIgnore: true */ dir).mode & 0o077) !== 0) {
      chmodSync(dir, 0o700);
    }
  } catch {
    // sem permissão para ajustar: segue com o que existe
  }
  return dir;
}

/** Gravação atômica com permissão 0600. */
export function writePrivateFile(file: string, content: string) {
  ensureDataDir(path.dirname(file));
  const temp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(temp, content, { mode: 0o600 });
  try {
    renameSync(temp, file);
  } catch (error) {
    try {
      unlinkSync(temp);
    } catch {
      // nada a limpar
    }
    throw error;
  }
}

const accessPath = () => path.join(dataDir(), "acesso.json");

export type AccessState = { status: "missing" } | { status: "error" } | { status: "ok"; access: AccessFile };

// Lê o arquivo só quando ele muda (o proxy consulta isto em toda requisição).
let cache: { path: string; mtimeMs: number; size: number; ino: number; value: AccessState } | undefined;

export function accessState(): AccessState {
  const file = accessPath();
  let stats: { mtimeMs: number; size: number; ino: number };
  try {
    stats = statSync(file);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    const value: AccessState = code === "ENOENT" ? { status: "missing" } : { status: "error" };
    cache = { path: file, mtimeMs: -1, size: -1, ino: -1, value };
    return value;
  }
  if (cache?.path === file && cache.mtimeMs === stats.mtimeMs && cache.size === stats.size && cache.ino === stats.ino) {
    return cache.value;
  }
  let value: AccessState;
  try {
    const parsed = fileSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
    value = parsed.success ? { status: "ok", access: parsed.data } : { status: "error" };
  } catch {
    value = { status: "error" };
  }
  cache = { path: file, mtimeMs: stats.mtimeMs, size: stats.size, ino: stats.ino, value };
  return value;
}

function hashPin(pin: string, salt: string): string {
  return scryptSync(pin, Buffer.from(salt, "base64url"), 32).toString("base64url");
}

/** Segredo da geração atual do PIN, ou null quando não há PIN. Lança AccessStoreError se o arquivo estiver ruim. */
export function authSecret(): string | null {
  const state = accessState();
  if (state.status === "error") throw new AccessStoreError();
  return state.status === "ok" ? state.access.secret : null;
}

/** Identificador público da geração do PIN (hash do segredo), usado pelas sessões. */
export function pinGeneration(): string | null {
  const secret = authSecret();
  return secret ? createHash("sha256").update(`anki-studio:geracao:${secret}`).digest("base64url") : null;
}

/** Há um PIN válido? (false também quando o arquivo está ilegível; use accessState para distinguir.) */
export function pinIsSet(): boolean {
  return accessState().status === "ok";
}

export function verifyPin(attempt: string): boolean {
  const state = accessState();
  if (state.status !== "ok" || !PIN_PATTERN.test(attempt)) return false;
  const { access } = state;
  const expected = Buffer.from(access.hash, "base64url");
  const actual = Buffer.from(hashPin(attempt, access.salt), "base64url");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Cria ou troca o PIN (6 a 12 números). Devolve o novo segredo da geração. */
export function savePin(pin: string): string {
  if (!NEW_PIN_PATTERN.test(pin)) throw new Error(NEW_PIN_RULE);
  const salt = randomBytes(16).toString("base64url");
  const data: AccessFile = {
    version: 1,
    salt,
    hash: hashPin(pin, salt),
    secret: randomBytes(32).toString("base64url"),
    updatedAt: new Date().toISOString(),
  };
  writePrivateFile(accessPath(), JSON.stringify(data, null, 2));
  cache = undefined;
  return data.secret;
}

/** Remove o PIN. Só usado pela CLI do host e por testes: não há rota HTTP para isto. */
export function removePin(): void {
  try {
    unlinkSync(accessPath());
  } catch {
    // já não existia
  }
  cache = undefined;
}

/** Usado nos testes. */
export function resetAccessCache() {
  cache = undefined;
}
