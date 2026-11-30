import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as account } from "@/app/api/account/route";
import { POST as checkout } from "@/app/api/billing/checkout/route";
import { POST as portal } from "@/app/api/billing/portal/route";
import { POST as webhook } from "@/app/api/billing/webhook/route";
import { POST as generate } from "@/app/api/generate/route";
import { POST as review } from "@/app/api/review/route";
import { deadlineError, deadlineSignal } from "@/lib/server/deadline";
import { resetEnvCache } from "@/lib/server/env";
import { createMemoryBillingRepository } from "@/lib/server/hosted/memory-repository";
import { signPaddlePayload, WEBHOOK_TOLERANCE_SECONDS } from "@/lib/server/hosted/paddle";
import { type HostedServices, setHostedServicesForTests } from "@/lib/server/hosted/services";
import { completeJson } from "@/lib/server/llm";
import { resetRateLimit } from "@/lib/server/rate-limit";
import { makeInput } from "../support/factories";

vi.mock("@/lib/server/llm", async (original) => ({
  ...(await original<typeof import("@/lib/server/llm")>()),
  completeJson: vi.fn(),
}));

const origin = "https://anki.example.test";
const secret = "fixture-webhook";
const input = makeInput();
const price = "pri_year_brl";
const validUser = { id: "u1", email: "tester@example.test", name: null, emailVerified: true };

let now: Date;
let repo: ReturnType<typeof createMemoryBillingRepository>;
let getSessionUser: ReturnType<typeof vi.fn<HostedServices["getSessionUser"]>>;
let createTransaction: ReturnType<typeof vi.fn<HostedServices["paddle"]["createTransaction"]>>;

beforeEach(() => {
  vi.stubEnv("ANKI_STUDIO_MODE", "hosted");
  vi.stubEnv("VERCEL", undefined);
  resetEnvCache();
  resetRateLimit();
  now = new Date("2026-11-30T12:00:00Z");
  repo = createMemoryBillingRepository(() => now);
  getSessionUser = vi.fn<HostedServices["getSessionUser"]>().mockResolvedValue(validUser);
  createTransaction = vi
    .fn<HostedServices["paddle"]["createTransaction"]>()
    .mockResolvedValue({ id: "txn_1", url: null });
  setHostedServicesForTests({
    config: {
      databaseUrl: "postgres://db/test",
      appOrigin: origin,
      authSecret: "fixture-auth",
      google: null,
      email: { from: "", resendApiKey: null },
      paddle: {
        apiKey: "fixture-paddle",
        webhookSecret: secret,
        environment: "sandbox",
        prices: { month_USD: "pri_month_usd", year_USD: "pri_year_usd", month_BRL: "pri_month_brl", year_BRL: price },
      },
      dailySpendLimitUsd: 1,
      perUserPerMinute: 10,
      perUserPerDay: 150,
      models: [{ provider: "deepseek", model: "deepseek-flash" }],
      premiumModels: new Set(),
      serverKeys: { deepseek: "server-key" },
    },
    repo,
    now: () => now,
    email: { send: vi.fn() },
    authHandler: vi.fn(),
    getSessionUser,
    paddle: {
      findOrCreateCustomer: vi.fn().mockResolvedValue("ctm_1"),
      createTransaction,
      cancelTransaction: vi.fn(),
      createPortalSession: vi.fn().mockResolvedValue("https://portal.example.test/"),
    },
  });
  vi.mocked(completeJson).mockImplementation(async ({ schema }) =>
    schema.parse({
      cards: [{ type: "basic", front: "O que é uma derivada?", back: "Uma taxa de variação." }],
    }),
  );
});

afterEach(() => {
  setHostedServicesForTests(null);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  resetEnvCache();
  resetRateLimit();
});

function post(path: string, payload: unknown, headers: Record<string, string> = {}) {
  return new Request(origin + path, {
    method: "POST",
    headers: { "content-type": "application/json", origin, ...headers },
    body: JSON.stringify(payload),
  });
}

function deliver(
  type: string,
  id: string,
  data: unknown,
  { age = 0, key = secret, occurredAt = now.toISOString() } = {},
) {
  const raw = JSON.stringify({ event_id: id, event_type: type, occurred_at: occurredAt, data }, null, 2);
  const signature = signPaddlePayload(raw, key, Math.floor(+now / 1_000) - age);
  return webhook(
    new Request(`${origin}/api/billing/webhook`, {
      method: "POST",
      headers: { "Paddle-Signature": signature },
      body: raw,
    }),
  );
}

const billingPeriod = { starts_at: "2026-11-30T11:59:00Z", ends_at: "2027-11-30T11:59:00Z" };
const lifecycle = {
  id: "sub_1",
  status: "active",
  customer_id: "ctm_1",
  currency_code: "BRL",
  custom_data: { ankiStudioCheckout: true },
  current_billing_period: billingPeriod,
};
const transaction = {
  id: "txn_1",
  status: "completed",
  subscription_id: "sub_1",
  customer_id: "ctm_1",
  origin: "api",
  currency_code: "BRL",
  billing_period: billingPeriod,
  items: [{ price: { id: price } }],
  custom_data: { ankiStudioCheckout: true },
};
const requestCheckout = () =>
  checkout(post("/api/billing/checkout", { plan: "pro", interval: "year", currency: "BRL" }));

describe("webhook e cobrança", () => {
  it("valida assinatura e janela, ignora replays e só concede crédito após pagamento", async () => {
    expect((await requestCheckout()).status).toBe(200);
    expect(createTransaction).toHaveBeenCalledWith({ priceId: price, customerId: "ctm_1", currency: "BRL" });
    expect((await requestCheckout()).status).toBe(200);
    expect(createTransaction).toHaveBeenCalledTimes(1);
    const created = { ...lifecycle, transaction_id: "txn_1" };
    expect((await deliver("subscription.created", "evt_1", created)).status).toBe(200);
    expect(repo.ledger).toHaveLength(0);
    expect((await deliver("transaction.completed", "evt_2", transaction, { key: "different" })).status).toBe(401);
    expect(
      (await deliver("transaction.completed", "evt_2", transaction, { age: WEBHOOK_TOLERANCE_SECONDS + 1 })).status,
    ).toBe(401);
    const responses = await Promise.all([
      deliver("transaction.completed", "evt_2", transaction),
      deliver("transaction.completed", "evt_2", transaction),
      deliver("transaction.completed", "evt_3", transaction),
    ]);
    expect(responses.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(repo.ledger.filter(({ reason }) => reason === "subscription")).toHaveLength(1);
    expect(repo.webhooks.size).toBe(3);
    expect((await requestCheckout()).status).toBe(409);
    expect(await (await portal(post("/api/billing/portal", {}))).json()).toEqual({
      url: "https://portal.example.test/",
    });
    expect(await (await account(new Request(`${origin}/api/account`))).json()).toMatchObject({
      hosted: true,
      signedIn: true,
      plan: "pro",
      credits: { balance: 150, monthlyAllowance: 120, renewsAt: "2026-12-30T11:59:00.000Z" },
    });
  });

  it("processa pagamento antes da criação e preserva cancelamento diante de evento atrasado", async () => {
    expect((await requestCheckout()).status).toBe(200);
    expect((await deliver("transaction.completed", "evt_pay", transaction)).status).toBe(200);
    expect((await deliver("subscription.canceled", "evt_cancel", { ...lifecycle, status: "canceled" })).status).toBe(
      200,
    );
    expect(
      (
        await deliver(
          "subscription.created",
          "evt_create",
          { ...lifecycle, transaction_id: "txn_1" },
          { occurredAt: billingPeriod.starts_at },
        )
      ).status,
    ).toBe(200);
    expect((await repo.subscription("sub_1"))?.status).toBe("canceled");
    expect(await (await account(new Request(`${origin}/api/account`))).json()).toMatchObject({
      plan: "free",
      credits: { balance: 30 },
    });
  });

  it("ignora transação avulsa e checkout criado fora do servidor", async () => {
    const unbound = { ...transaction, id: "txn_attacker", custom_data: null };
    expect((await deliver("transaction.completed", "evt_unbound", unbound)).status).toBe(200);
    expect(
      (await deliver("subscription.created", "evt_created", { ...lifecycle, transaction_id: "txn_attacker" })).status,
    ).toBe(200);
    expect(repo.ledger).toHaveLength(0);
    expect(await repo.subscription("sub_1")).toBeNull();
  });
});

describe("acesso à IA e aos handlers", () => {
  it("responde 401 sem sessão, 402 sem saldo e 403 para outra origem", async () => {
    getSessionUser.mockResolvedValueOnce(null);
    const anonymous = await generate(post("/api/generate", input));
    expect(anonymous.status).toBe(401);
    expect(await anonymous.json()).toMatchObject({ error: { code: "auth_required" } });
    const wrongOrigin = await generate(post("/api/generate", input, { origin: "https://other.example.test" }));
    expect(wrongOrigin.status).toBe(403);
    getSessionUser.mockResolvedValueOnce({ ...validUser, email: "test@mailinator.com" });
    const insufficient = await generate(post("/api/generate", input));
    expect(insufficient.status).toBe(402);
    expect(await insufficient.json()).toMatchObject({ error: { code: "insufficient_credits" } });
    expect(completeJson).not.toHaveBeenCalled();
  });

  it("cobra uma geração e só inclui a revisão do conteúdo gerado", async () => {
    const generated = await generate(post("/api/generate", input));
    expect(generated.status).toBe(200);
    const { cards } = await generated.json();
    expect(vi.mocked(completeJson).mock.calls[0]?.[0].llm.apiKey).toBe("server-key");
    const body = { tab: input.tab, material: input.material, cards };
    const altered = {
      ...body,
      cards: cards.map((card: { back: string }) => ({ ...card, back: "Conteúdo diferente" })),
    };
    expect((await review(post("/api/review", altered))).status).toBe(200);
    expect((await review(post("/api/review", body))).status).toBe(200);
    expect((await review(post("/api/review", body))).status).toBe(200);
    expect(repo.ledger.filter(({ kind }) => kind === "reserve").map(({ amount }) => amount || 0)).toEqual([
      -1, -1, 0, -1,
    ]);
  });

  it("devolve crédito quando a chamada falha e mantém o BYOK quando o teto pausa o hosted", async () => {
    vi.mocked(completeJson).mockRejectedValueOnce(new Error("simulação de falha"));
    expect((await generate(post("/api/generate", input))).status).toBe(500);
    expect(repo.ledger.at(-1)).toMatchObject({ kind: "refund", amount: 1 });
    await repo.addSpend(now.toISOString().slice(0, 10), 1_000_000);
    expect((await generate(post("/api/generate", input))).status).toBe(503);
    getSessionUser.mockClear();
    vi.mocked(completeJson).mockImplementationOnce(async ({ schema }) => {
      expect(deadlineSignal()).toBeUndefined();
      return schema.parse({ cards: [] });
    });
    expect((await generate(post("/api/generate", input, { "x-llm-key": "visitor-key" }))).status).toBe(200);
    expect(getSessionUser).not.toHaveBeenCalled();
    expect(vi.mocked(completeJson).mock.lastCall?.[0].llm.apiKey).toBe("visitor-key");
  });

  it("devolve a reserva após timeout e aplica a cota por conta sem afetar BYOK", async () => {
    vi.mocked(completeJson).mockRejectedValueOnce(deadlineError());
    expect((await generate(post("/api/generate", input))).status).toBe(504);
    expect(repo.ledger.at(-1)).toMatchObject({ kind: "refund", amount: 1 });
    await Promise.all(Array.from({ length: 9 }, () => repo.acceptRate("ai:u1", 10, 150, now)));
    const blocked = await generate(post("/api/generate", input));
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toMatchObject({ error: { code: "rate_limited" } });
    expect((await generate(post("/api/generate", input, { "x-llm-key": "visitor" }))).status).toBe(200);
  });

  it("mantém o contrato nos modos public e private e fecha o hosted sem configuração", async () => {
    const url = new Request(`${origin}/api/account`);
    for (const mode of ["public", "private"]) {
      vi.stubEnv("ANKI_STUDIO_MODE", mode);
      resetEnvCache();
      expect((await account(url)).status).toBe(404);
      expect((await requestCheckout()).status).toBe(404);
      expect((await generate(post("/api/generate", input, { "x-llm-key": "visitor" }))).status).toBe(200);
      expect(await (await generate(post("/api/generate", input))).json()).toMatchObject({
        error: { code: "missing_key" },
      });
    }
    vi.stubEnv("ANKI_STUDIO_MODE", "hosted");
    vi.stubEnv("DATABASE_URL", "");
    setHostedServicesForTests(null);
    expect((await account(url)).status).toBe(503);
    expect((await generate(post("/api/generate", input, { "x-llm-key": "visitor" }))).status).toBe(200);
  });
});
