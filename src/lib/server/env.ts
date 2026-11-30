import "server-only";
import { z } from "zod";
import { type ProviderId, providerIdSchema } from "@/lib/llm/providers";
import { isPrivateMode } from "./deployment";

const booleanFlag = z
  .enum(["true", "false", "1", "0", ""])
  .optional()
  .transform((value) => value === "true" || value === "1");

const optionalKey = z.string().trim().optional();

const envSchema = z.object({
  // Chaves de servidor por provedor (só são usadas com ALLOW_SERVER_KEY=true).
  DEEPSEEK_API_KEY: optionalKey,
  OPENAI_API_KEY: optionalKey,
  GEMINI_API_KEY: optionalKey,
  OPENROUTER_API_KEY: optionalKey,
  GROQ_API_KEY: optionalKey,
  MISTRAL_API_KEY: optionalKey,
  DEEPSEEK_BASE_URL: z.url().default("https://api.deepseek.com"),
  DEEPSEEK_MODEL: z.string().trim().min(1).default("deepseek-flash"),
  /** Provedor e modelo padrão sugeridos a quem ainda não escolheu. */
  LLM_DEFAULT_PROVIDER: providerIdSchema.default("deepseek"),
  LLM_DEFAULT_MODEL: z.string().trim().default(""),
  /** Só no modo private: permite usar as chaves do .env sem header. */
  ALLOW_SERVER_KEY: booleanFlag,
  /** Só no modo private: libera o Ollama do próprio PC. */
  OLLAMA_ENABLED: booleanFlag,
  OLLAMA_BASE_URL: z.url().default("http://127.0.0.1:11434/v1"),
  /** Só no modo private: a API repassa chamadas (permitidas) ao AnkiConnect. */
  ANKI_PROXY_ENABLED: booleanFlag,
  ANKI_CONNECT_URL: z.url().default("http://127.0.0.1:8765"),
  /** Voz do Edge usada quando o pedido não diz qual. */
  TTS_VOICE: z.string().trim().default("en-US-AvaMultilingualNeural"),
  /** Requisições por minuto por IP nas rotas que custam dinheiro ou rede. */
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(20),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/** Variável vazia conta como não definida (ex.: "OLLAMA_BASE_URL=" copiado do exemplo). */
function withoutEmpty(source: NodeJS.ProcessEnv): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined && value.trim() !== "") result[key] = value;
  }
  return result;
}

/**
 * Lê e valida as variáveis. No modo private um valor inválido continua
 * derrubando a rota (o operador precisa ver o erro). No site público (Vercel)
 * falha segura: o valor inválido é trocado pelo padrão e só o NOME da variável
 * vai para o log; todos os padrões são conservadores (nada de chave do servidor,
 * Ollama ou proxy do Anki).
 */
export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const input = withoutEmpty(source);
  const result = envSchema.safeParse(input);
  if (result.success) return result.data;
  if (isPrivateMode(source)) throw result.error;
  const invalid = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
  console.warn(`[env] valor inválido ignorado, usando o padrão: ${invalid.join(", ")}`);
  for (const key of invalid) delete input[key];
  return envSchema.parse(input);
}

/**
 * Fora do modo private (public ou valor inválido) as flags de uso local são
 * ignoradas: nada de chaves do servidor, Ollama ou proxy do Anki.
 */
export function getEnv(): Env {
  if (!cached) {
    const parsed = parseEnv(process.env);
    cached = isPrivateMode()
      ? parsed
      : { ...parsed, ALLOW_SERVER_KEY: false, OLLAMA_ENABLED: false, ANKI_PROXY_ENABLED: false };
  }
  return cached;
}

/** Usado nos testes para reler as variáveis. */
export function resetEnvCache() {
  cached = undefined;
}

const PLACEHOLDERS = new Set(["", "sua_chave_api_aqui"]);

/** Chave do servidor para o provedor, se estiver liberada (uso local). */
export function serverKeyFor(provider: ProviderId, env = getEnv()): string | undefined {
  if (!env.ALLOW_SERVER_KEY) return undefined;
  const byProvider: Record<ProviderId, string | undefined> = {
    deepseek: env.DEEPSEEK_API_KEY,
    openai: env.OPENAI_API_KEY,
    gemini: env.GEMINI_API_KEY,
    openrouter: env.OPENROUTER_API_KEY,
    groq: env.GROQ_API_KEY,
    mistral: env.MISTRAL_API_KEY,
    ollama: env.OLLAMA_ENABLED ? "ollama" : undefined,
  };
  const key = byProvider[provider]?.trim();
  return key && !PLACEHOLDERS.has(key) ? key : undefined;
}

export function providerEnabled(provider: ProviderId, env = getEnv()): boolean {
  return provider === "ollama" ? env.OLLAMA_ENABLED : true;
}

/** Mantido por compatibilidade: existe alguma chave de servidor liberada? */
export function serverKeyAvailable(env = getEnv()): boolean {
  return providerIdSchema.options.some((provider) => provider !== "ollama" && Boolean(serverKeyFor(provider, env)));
}
