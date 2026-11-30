import { afterEach, describe, expect, it, vi } from "vitest";
import { getEnv, parseEnv, resetEnvCache } from "@/lib/server/env";
import { siteUrl } from "@/lib/server/site-url";

/** Ambiente falso: o Next exige NODE_ENV no tipo ProcessEnv. */
const env = (vars: Record<string, string> = {}): NodeJS.ProcessEnv => ({ NODE_ENV: "test", ...vars });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  resetEnvCache();
});

describe("variáveis no site público", () => {
  it("variáveis ausentes usam os padrões", () => {
    const parsed = parseEnv(env());
    expect(parsed).toMatchObject({
      RATE_LIMIT_PER_MINUTE: 20,
      LLM_DEFAULT_PROVIDER: "deepseek",
      DEEPSEEK_BASE_URL: "https://api.deepseek.com",
      ALLOW_SERVER_KEY: false,
    });
  });

  it("variável vazia conta como não definida (não derruba a API)", () => {
    const parsed = parseEnv(env({ OLLAMA_BASE_URL: "", RATE_LIMIT_PER_MINUTE: " ", LLM_DEFAULT_PROVIDER: "" }));
    expect(parsed.OLLAMA_BASE_URL).toBe("http://127.0.0.1:11434/v1");
    expect(parsed.RATE_LIMIT_PER_MINUTE).toBe(20);
    expect(parsed.LLM_DEFAULT_PROVIDER).toBe("deepseek");
  });

  it("valor inválido no modo public volta ao padrão e o log mostra só o nome", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const parsed = parseEnv(
      env({ RATE_LIMIT_PER_MINUTE: "muito", DEEPSEEK_BASE_URL: "nao-e-url", DEEPSEEK_MODEL: "m1" }),
    );
    expect(parsed.RATE_LIMIT_PER_MINUTE).toBe(20);
    expect(parsed.DEEPSEEK_BASE_URL).toBe("https://api.deepseek.com");
    expect(parsed.DEEPSEEK_MODEL).toBe("m1");
    const logged = String(warn.mock.calls[0]);
    expect(logged).toContain("RATE_LIMIT_PER_MINUTE");
    expect(logged).not.toContain("nao-e-url");
  });

  it("flag inválida no modo public fica desligada", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(parseEnv(env({ ALLOW_SERVER_KEY: "sim" })).ALLOW_SERVER_KEY).toBe(false);
  });

  it("no modo private o valor inválido continua sendo erro (como antes)", () => {
    expect(() => parseEnv(env({ ANKI_STUDIO_MODE: "private", RATE_LIMIT_PER_MINUTE: "muito" }))).toThrow();
  });

  it("getEnv no modo public ignora as opções do PC mesmo com valores válidos", () => {
    vi.stubEnv("ANKI_STUDIO_MODE", "public");
    vi.stubEnv("ALLOW_SERVER_KEY", "true");
    vi.stubEnv("OLLAMA_ENABLED", "true");
    resetEnvCache();
    expect(getEnv()).toMatchObject({ ALLOW_SERVER_KEY: false, OLLAMA_ENABLED: false, ANKI_PROXY_ENABLED: false });
  });
});

describe("URL pública do site", () => {
  it("usa NEXT_PUBLIC_SITE_URL quando é válida (só a origem)", () => {
    expect(siteUrl(env({ NEXT_PUBLIC_SITE_URL: "https://anki.exemplo.net/qualquer?x=1" }))).toBe(
      "https://anki.exemplo.net",
    );
  });

  it("valor vazio ou sem esquema não lança e cai no domínio da Vercel", () => {
    expect(siteUrl(env({ NEXT_PUBLIC_SITE_URL: "", VERCEL_PROJECT_PRODUCTION_URL: "anki.vercel.app" }))).toBe(
      "https://anki.vercel.app",
    );
    expect(siteUrl(env({ NEXT_PUBLIC_SITE_URL: "anki.exemplo.net", VERCEL_URL: "anki-abc.vercel.app" }))).toBe(
      "https://anki-abc.vercel.app",
    );
  });

  it("sem nada definido, usa localhost", () => {
    expect(siteUrl(env({ NEXT_PUBLIC_SITE_URL: "javascript:alert(1)" }))).toBe("http://localhost:3000");
    expect(siteUrl(env())).toBe("http://localhost:3000");
  });
});
