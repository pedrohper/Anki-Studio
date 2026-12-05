import "server-only";
import { z } from "zod";
import type { BillingInterval, Currency } from "@/lib/billing/plans";
import { type ProviderId, providerIdSchema } from "@/lib/llm/providers";
import { isHostedMode, isLoopbackHost } from "../deployment";
import { ApiError } from "../errors";

/**
 * Configuração do modo hosted (plano Pro). Só é lida nas rotas de conta,
 * cobrança e na IA com créditos: o resto do site (BYOK) não depende dela.
 * Falha fechada: variável obrigatória ausente ou inválida = 503 nessas rotas,
 * com só o NOME da variável no log.
 */

export type PriceKey = `${BillingInterval}_${Currency}`;

export interface HostedModel {
  provider: ProviderId;
  model: string;
}

export interface HostedConfig {
  databaseUrl: string;
  /** Origem pública do app (de BETTER_AUTH_URL): login, CSRF e links do e-mail. */
  appOrigin: string;
  authSecret: string;
  google: { clientId: string; clientSecret: string } | null;
  email: { from: string; resendApiKey: string | null };
  paddle: {
    apiKey: string;
    webhookSecret: string;
    environment: "sandbox" | "production";
    prices: Record<PriceKey, string>;
  };
  dailySpendLimitUsd: number;
  perUserPerMinute: number;
  perUserPerDay: number;
  /** Modelos que as chaves do servidor podem usar; o primeiro é o padrão. */
  models: HostedModel[];
  /** "provedor/modelo" que custam o dobro. */
  premiumModels: Set<string>;
  serverKeys: Partial<Record<ProviderId, string>>;
}

const required = z.string().trim().min(1);

const modelListSchema = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const list: HostedModel[] = [];
    for (const item of value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)) {
      const slash = item.indexOf("/");
      const provider = providerIdSchema.safeParse(item.slice(0, slash));
      const model = item.slice(slash + 1).trim();
      if (slash <= 0 || !provider.success || provider.data === "ollama" || !model) {
        ctx.addIssue({ code: "custom", message: "use provedor/modelo separados por vírgula" });
        return z.NEVER;
      }
      list.push({ provider: provider.data, model });
    }
    return list;
  });

const hostedEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
  BETTER_AUTH_SECRET: z.string().trim().min(32),
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }),
  GOOGLE_CLIENT_ID: z.string().trim().optional(),
  GOOGLE_CLIENT_SECRET: z.string().trim().optional(),
  EMAIL_FROM: required,
  RESEND_API_KEY: z.string().trim().optional(),
  PADDLE_API_KEY: required,
  PADDLE_WEBHOOK_SECRET: required,
  PADDLE_ENV: z.enum(["sandbox", "production"]),
  PADDLE_PRICE_PRO_MONTH_USD: required,
  PADDLE_PRICE_PRO_YEAR_USD: required,
  PADDLE_PRICE_PRO_MONTH_BRL: required,
  PADDLE_PRICE_PRO_YEAR_BRL: required,
  HOSTED_DAILY_SPEND_LIMIT_USD: z.coerce.number().positive(),
  HOSTED_USER_PER_MINUTE: z.coerce.number().int().min(1).default(10),
  HOSTED_USER_PER_DAY: z.coerce.number().int().min(1).default(150),
  HOSTED_MODELS: modelListSchema.optional(),
  HOSTED_PREMIUM_MODELS: modelListSchema.optional(),
  DEEPSEEK_MODEL: z.string().trim().min(1).default("deepseek-flash"),
  DEEPSEEK_API_KEY: z.string().trim().optional(),
  OPENAI_API_KEY: z.string().trim().optional(),
  GEMINI_API_KEY: z.string().trim().optional(),
  OPENROUTER_API_KEY: z.string().trim().optional(),
  GROQ_API_KEY: z.string().trim().optional(),
  MISTRAL_API_KEY: z.string().trim().optional(),
});

const KEY_VARIABLE: Record<Exclude<ProviderId, "ollama">, string> = {
  deepseek: "DEEPSEEK_API_KEY",
  openai: "OPENAI_API_KEY",
  gemini: "GEMINI_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
  groq: "GROQ_API_KEY",
  mistral: "MISTRAL_API_KEY",
};

const PLACEHOLDERS = new Set(["", "sua_chave_api_aqui"]);

export type HostedConfigResult = { ok: true; config: HostedConfig } | { ok: false; missing: string[] };

function withoutEmpty(source: NodeJS.ProcessEnv): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined && value.trim() !== "") result[key] = value;
  }
  return result;
}

/** Lê e valida as variáveis do hosted. Nunca devolve valores no erro, só nomes. */
export function parseHostedConfig(source: NodeJS.ProcessEnv = process.env): HostedConfigResult {
  const parsed = hostedEnvSchema.safeParse(withoutEmpty(source));
  if (!parsed.success) {
    return { ok: false, missing: [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))].sort() };
  }
  const env = parsed.data;
  const missing: string[] = [];

  const production = source.NODE_ENV === "production";
  if ((production || env.GOOGLE_CLIENT_SECRET) && !env.GOOGLE_CLIENT_ID) missing.push("GOOGLE_CLIENT_ID");
  if ((production || env.GOOGLE_CLIENT_ID) && !env.GOOGLE_CLIENT_SECRET) missing.push("GOOGLE_CLIENT_SECRET");
  const origin = new URL(env.BETTER_AUTH_URL);
  if (
    origin.username ||
    origin.password ||
    origin.href !== `${origin.origin}/` ||
    (origin.protocol !== "https:" && !isLoopbackHost(origin.hostname))
  )
    missing.push("BETTER_AUTH_URL");
  // Em produção o link de login precisa sair por e-mail de verdade.
  if (production && !env.RESEND_API_KEY) missing.push("RESEND_API_KEY");

  const serverKeys: Partial<Record<ProviderId, string>> = {};
  for (const [provider, variable] of Object.entries(KEY_VARIABLE) as Array<[ProviderId, string]>) {
    const value = env[variable as keyof typeof env];
    if (typeof value === "string" && !PLACEHOLDERS.has(value.trim())) serverKeys[provider] = value.trim();
  }
  const models = env.HOSTED_MODELS?.length
    ? env.HOSTED_MODELS
    : [{ provider: "deepseek" as const, model: env.DEEPSEEK_MODEL }];
  for (const { provider } of models) {
    if (!serverKeys[provider]) missing.push(KEY_VARIABLE[provider as Exclude<ProviderId, "ollama">]);
  }
  const prices = {
    month_USD: env.PADDLE_PRICE_PRO_MONTH_USD,
    year_USD: env.PADDLE_PRICE_PRO_YEAR_USD,
    month_BRL: env.PADDLE_PRICE_PRO_MONTH_BRL,
    year_BRL: env.PADDLE_PRICE_PRO_YEAR_BRL,
  };
  for (const [key, price] of Object.entries(prices)) {
    if (Object.values(prices).filter((entry) => entry === price).length !== 1) {
      missing.push(`PADDLE_PRICE_PRO_${key.toUpperCase()}`);
    }
  }
  if (missing.length) return { ok: false, missing: [...new Set(missing)].sort() };

  return {
    ok: true,
    config: {
      databaseUrl: env.DATABASE_URL,
      appOrigin: origin.origin,
      authSecret: env.BETTER_AUTH_SECRET,
      google:
        env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
          ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
          : null,
      email: { from: env.EMAIL_FROM, resendApiKey: env.RESEND_API_KEY ?? null },
      paddle: {
        apiKey: env.PADDLE_API_KEY,
        webhookSecret: env.PADDLE_WEBHOOK_SECRET,
        environment: env.PADDLE_ENV,
        prices,
      },
      dailySpendLimitUsd: env.HOSTED_DAILY_SPEND_LIMIT_USD,
      perUserPerMinute: env.HOSTED_USER_PER_MINUTE,
      perUserPerDay: env.HOSTED_USER_PER_DAY,
      models,
      premiumModels: new Set((env.HOSTED_PREMIUM_MODELS ?? []).map(({ provider, model }) => `${provider}/${model}`)),
      serverKeys,
    },
  };
}

/** Rotas do plano pago só existem no modo hosted (404 fora dele, como diz o contrato). */
export function requireHostedMode(): void {
  if (!isHostedMode()) throw new ApiError(404, "Recurso indisponível neste servidor.", "not_available");
}

export function hostedUnavailable(): ApiError {
  return new ApiError(503, "O plano Pro está indisponível no momento. Tente de novo mais tarde.", "hosted_unavailable");
}

let warned = "";

/** Configuração válida ou 503 (com o log dos nomes das variáveis, uma vez por conjunto). */
export function requireHostedConfig(source: NodeJS.ProcessEnv = process.env): HostedConfig {
  const result = parseHostedConfig(source);
  if (result.ok) return result.config;
  const names = result.missing.join(", ");
  if (names !== warned) {
    warned = names;
    console.error(`[hosted] variáveis ausentes ou inválidas: ${names}`);
  }
  throw hostedUnavailable();
}
