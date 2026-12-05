import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvCache } from "@/lib/server/env";
import { resetRateLimit } from "@/lib/server/rate-limit";

type PostRoute = { POST: (request: Request) => Promise<Response>; maxDuration?: number };

/** Rotas abertas no site público, com o teto de corpo que cada uma aplica. */
const ROUTES: Array<[string, () => Promise<PostRoute>, number]> = [
  ["generate", () => import("@/app/api/generate/route"), 4 * 1024 * 1024],
  ["review", () => import("@/app/api/review/route"), 4 * 1024 * 1024],
  ["weak-spots", () => import("@/app/api/weak-spots/route"), 4 * 1024 * 1024],
  ["deck-analysis", () => import("@/app/api/deck-analysis/route"), 4 * 1024 * 1024],
  ["route", () => import("@/app/api/route/route"), 4 * 1024 * 1024],
  ["tab-prompt", () => import("@/app/api/tab-prompt/route"), 4 * 1024 * 1024],
  ["refine", () => import("@/app/api/refine/route"), 4 * 1024 * 1024],
  ["extract", () => import("@/app/api/extract/route"), 4 * 1024 * 1024],
  ["tts", () => import("@/app/api/tts/route"), 4 * 1024 * 1024],
  ["models", () => import("@/app/api/models/route"), 4 * 1024 * 1024],
  ["check-key", () => import("@/app/api/check-key/route"), 4 * 1024 * 1024],
  ["apkg", () => import("@/app/api/apkg/route"), 8 * 1024 * 1024],
];

beforeEach(() => {
  vi.stubEnv("ANKI_STUDIO_MODE", undefined);
  vi.stubEnv("VERCEL", undefined);
  resetEnvCache();
  resetRateLimit();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvCache();
});

describe("rotas públicas prontas para a Vercel", () => {
  it.each(ROUTES)("%s recusa corpo acima do teto com 413 em JSON", async (_name, load, maxBytes) => {
    const { POST } = await load();
    const body = `{"x":"${"a".repeat(maxBytes)}"}`;
    const response = await POST(
      new Request("http://localhost/api", {
        method: "POST",
        headers: { "content-type": "application/json", "x-llm-key": "sk" },
        body,
      }),
    );
    expect(response.status).toBe(413);
    expect((await response.json()).error.code).toBe("payload_too_large");
  });

  it.each(ROUTES)("%s declara maxDuration dentro do teto do Hobby com fluid compute (300s)", async (_name, load) => {
    const { maxDuration } = await load();
    expect(maxDuration).toBeGreaterThan(0);
    expect(maxDuration).toBeLessThanOrEqual(300);
  });

  it("health responde ok sem nenhuma variável opcional", async () => {
    const { GET } = await import("@/app/api/health/route");
    const response = GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("config no modo public não oferece recursos do PC na Vercel", async () => {
    vi.stubEnv("VERCEL", "1");
    const { GET } = await import("@/app/api/config/route");
    const body = await GET().json();
    expect(body).toMatchObject({
      serverKeyAvailable: false,
      ankiProxyEnabled: false,
      lanAccess: false,
      sharedData: false,
    });
  });
});
