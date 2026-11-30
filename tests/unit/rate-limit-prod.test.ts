import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { trustedClientId, trustedIpHeader } from "@/lib/server/deployment";
import { resetEnvCache } from "@/lib/server/env";
import { guard } from "@/lib/server/guard";
import {
  enforceDurableRateLimit,
  ipv6Prefix64,
  type RateLimitStore,
  rateLimitClientKey,
  resetRateLimit,
  setRateLimitStore,
} from "@/lib/server/rate-limit";

const withHeaders = (headers: Record<string, string>) => new Request("http://localhost/api", { headers });

beforeEach(() => {
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("ANKI_STUDIO_TRUSTED_IP_HEADER", undefined);
  vi.stubEnv("ANKI_STUDIO_MODE", undefined);
  resetEnvCache();
  resetRateLimit();
  setRateLimitStore(null);
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvCache();
  setRateLimitStore(null);
});

describe("IP do cliente na Vercel", () => {
  it("fora da Vercel, sem header declarado, não confia em nenhum header", () => {
    expect(trustedIpHeader()).toBeNull();
    expect(trustedClientId(withHeaders({ "x-real-ip": "1.2.3.4", "x-forwarded-for": "5.6.7.8" }))).toBeNull();
  });

  it("na Vercel usa x-real-ip, que a borda sobrescreve", () => {
    vi.stubEnv("VERCEL", "1");
    expect(trustedIpHeader()).toBe("x-real-ip");
    expect(trustedClientId(withHeaders({ "x-real-ip": "203.0.113.7" }))).toBe("203.0.113.7");
  });

  it("o header declarado pelo operador continua valendo, inclusive na Vercel", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("ANKI_STUDIO_TRUSTED_IP_HEADER", "cf-connecting-ip");
    expect(trustedClientId(withHeaders({ "x-real-ip": "1.1.1.1", "cf-connecting-ip": "9.9.9.9" }))).toBe("9.9.9.9");
  });

  it("valor que não é IP não vira identidade", () => {
    vi.stubEnv("VERCEL", "1");
    expect(trustedClientId(withHeaders({ "x-real-ip": "um-texto-qualquer" }))).toBeNull();
  });
});

describe("chave do cliente no limite", () => {
  it("agrupa IPv6 por /64 e mantém IPv4", () => {
    expect(ipv6Prefix64("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:1:2::/64");
    expect(ipv6Prefix64("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(ipv6Prefix64("2001:DB8:0001:0002::")).toBe("2001:db8:1:2::/64");
    expect(ipv6Prefix64("::1")).toBe("0:0:0:0::/64");
    expect(ipv6Prefix64("::ffff:198.51.100.4")).toBe("198.51.100.4");
    expect(ipv6Prefix64("198.51.100.4")).toBe("198.51.100.4");
  });

  it("no modo public endereços do mesmo /64 dividem o balde; no private não", () => {
    vi.stubEnv("VERCEL", "1");
    const a = withHeaders({ "x-real-ip": "2001:db8:1:2::a" });
    const b = withHeaders({ "x-real-ip": "2001:db8:1:2::b" });
    expect(rateLimitClientKey(a)).toBe(rateLimitClientKey(b));
    vi.stubEnv("ANKI_STUDIO_MODE", "private");
    expect(rateLimitClientKey(a)).not.toBe(rateLimitClientKey(b));
  });

  it("trocar de IPv6 dentro do /64 não escapa do limite por cliente", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("RATE_LIMIT_PER_MINUTE", "2");
    resetEnvCache();
    await guard(withHeaders({ "x-real-ip": "2001:db8:1:2::1" }), "ai");
    await guard(withHeaders({ "x-real-ip": "2001:db8:1:2::2" }), "ai");
    expect(() => guard(withHeaders({ "x-real-ip": "2001:db8:1:2::3" }), "ai")).toThrow(/Muitas requisições/);
    await expect(guard(withHeaders({ "x-real-ip": "2001:db8:9:9::1" }), "ai")).resolves.toBeUndefined();
  });
});

describe("armazenamento durável opcional", () => {
  const rule = { global: 100, perClient: 10 };

  it("sem armazenamento plugado, não faz nada", async () => {
    await expect(enforceDurableRateLimit("ai", withHeaders({}), rule)).resolves.toBeUndefined();
  });

  it("conta a chave global e a do cliente, e bloqueia com o maior tempo de espera", async () => {
    vi.stubEnv("VERCEL", "1");
    const calls: Array<[string, number, number]> = [];
    const store: RateLimitStore = {
      hit: async (key, limit, windowMs) => {
        calls.push([key, limit, windowMs]);
        return key.includes(":client:")
          ? { allowed: false, retryAfterSeconds: 12.2 }
          : { allowed: true, retryAfterSeconds: 0 };
      },
    };
    setRateLimitStore(store);
    await expect(enforceDurableRateLimit("ai", withHeaders({ "x-real-ip": "203.0.113.9" }), rule)).rejects.toThrow(
      "Tente de novo em 13s",
    );
    expect(calls).toEqual([
      ["ai:global", 100, 60_000],
      ["ai:client:203.0.113.9", 10, 60_000],
    ]);
  });

  it("se o armazenamento cair, segue só com a memória (não derruba o site)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    setRateLimitStore({
      hit: async () => {
        throw new Error("rede fora com token secreto");
      },
    });
    await expect(enforceDurableRateLimit("ai", withHeaders({}), rule)).resolves.toBeUndefined();
    expect(String(warn.mock.calls[0])).not.toContain("token secreto");
    warn.mockRestore();
  });

  it("guard consulta o armazenamento depois do limite em memória", async () => {
    const hit = vi.fn(async () => ({ allowed: false, retryAfterSeconds: 5 }));
    setRateLimitStore({ hit });
    await expect(guard(withHeaders({}), "network")).rejects.toMatchObject({ status: 429, code: "rate_limited" });
    expect(hit).toHaveBeenCalledTimes(1);
  });
});
