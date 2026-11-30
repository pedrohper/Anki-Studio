import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deadlineBudgetMs,
  deadlineExpired,
  deadlineSignal,
  hasPlatformDeadline,
  withDeadline,
} from "@/lib/server/deadline";
import { errorResponse } from "@/lib/server/errors";
import { buildChatParams, createWithFallbacks, toApiError } from "@/lib/server/llm";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("prazo da requisição (Vercel)", () => {
  it("deixa folga de 10% (mínimo 3s) antes do maxDuration", () => {
    expect(deadlineBudgetMs(300)).toBe(270_000);
    expect(deadlineBudgetMs(60)).toBe(54_000);
    expect(deadlineBudgetMs(10)).toBe(7_000);
    expect(deadlineBudgetMs(1)).toBe(1_000);
  });

  it("só existe na Vercel: no PC de casa a rota roda sem prazo", async () => {
    vi.stubEnv("VERCEL", undefined);
    expect(hasPlatformDeadline()).toBe(false);
    const seen: Array<AbortSignal | undefined> = [];
    const handler = withDeadline(300, async () => {
      seen.push(deadlineSignal());
      return new Response("ok");
    });
    await handler(new Request("http://localhost/api"));
    expect(seen).toEqual([undefined]);
    expect(deadlineExpired()).toBe(false);
  });

  it("na Vercel a rota recebe um sinal que ainda não venceu", async () => {
    vi.stubEnv("VERCEL", "1");
    let signal: AbortSignal | undefined;
    await withDeadline(300, async () => {
      signal = deadlineSignal();
      return new Response("ok");
    })(new Request("http://localhost/api"));
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal?.aborted).toBe(false);
  });

  it("vencido o prazo, o erro da IA vira 504 llm_timeout em JSON", async () => {
    vi.stubEnv("VERCEL", "1");
    const handler = withDeadline(1, async () => {
      const signal = deadlineSignal();
      await new Promise((resolve) => signal?.addEventListener("abort", resolve, { once: true }));
      return errorResponse(toApiError(new Error("Request was aborted."), "deepseek"));
    });
    const response = await handler(new Request("http://localhost/api"));
    expect(response.status).toBe(504);
    expect((await response.json()).error.code).toBe("llm_timeout");
  });

  it("sem prazo vencido, um erro desconhecido continua 502", () => {
    expect(toApiError(new Error("x"), "deepseek")).toMatchObject({ status: 502, code: "llm_error" });
  });

  it("repassa o sinal do prazo para o SDK em todas as tentativas", async () => {
    const controller = new AbortController();
    const options: unknown[] = [];
    const client = {
      chat: {
        completions: {
          create: vi.fn(async (_params: unknown, opts?: unknown) => {
            options.push(opts);
            return { choices: [{ message: { content: "{}" } }] };
          }),
        },
      },
    };
    const params = buildChatParams({ provider: "mistral", model: "m" }, "s", "u", 0.3, 500);
    // biome-ignore lint/suspicious/noExplicitAny: cliente falso só com o método usado
    await createWithFallbacks(client as any, params, { signal: controller.signal });
    expect(options).toEqual([{ signal: controller.signal }]);
  });
});
