import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as store } from "@/app/api/store/route";
import { createDefaultTabs } from "@/lib/default-tabs";
import { createReview } from "@/lib/review";
import { studyPlanSchema } from "@/lib/schemas/card";
import type { ReviewDraft } from "@/lib/schemas/review-draft";
import type { FeedbackEvent, HistoryEntry } from "@/lib/schemas/storage";
import { savePin } from "@/lib/server/access-store";
import { AUTH_COOKIE } from "@/lib/server/auth";
import { resetDataStoreCache, runStoreOp } from "@/lib/server/data-store";
import { createSession } from "@/lib/server/session-store";
import { plan } from "../e2e/mocks";

const tabs = createDefaultTabs();
const history = (id: string, front = "Pergunta"): HistoryEntry => ({
  id,
  tabId: "aba",
  tabName: "Aba",
  deckName: "Baralho",
  subject: "Tema",
  type: "basic",
  front,
  back: "Resposta",
  destination: "anki",
  createdAt: "2026-01-01",
});
const feedback = (id: string, tabId: string): FeedbackEvent => ({ id, tabId, kind: "kept", createdAt: "2026-01-01" });

function storeRequest(body: unknown, token: string) {
  return new Request("https://studio.example/api/store", {
    method: "POST",
    headers: { origin: "https://studio.example", cookie: `${AUTH_COOKIE}=${token}` },
    body: JSON.stringify(body),
  });
}

describe("dados guardados no PC", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "anki-store-"));
    vi.stubEnv("ANKI_STUDIO_DATA_DIR", dir);
    vi.stubEnv("ANKI_STUDIO_MODE", "private");
    vi.stubEnv("ANKI_STUDIO_ORIGIN", "https://studio.example");
    vi.stubEnv("SHARED_DATA", "true");
    vi.stubEnv("VERCEL", undefined);
    resetDataStoreCache();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  it.skipIf(process.platform === "win32")("grava os dados compartilhados com permissões privadas", async () => {
    await runStoreOp({ op: "put", store: "history", value: history("1") });
    const file = path.join(dir, "estudio", "history.json");
    expect(statSync(file).mode & 0o777).toBe(0o600);

    await runStoreOp({ op: "put", store: "history", value: history("2") });
    expect(statSync(file).mode & 0o777).toBe(0o600);
  });

  it("grava, lê, apaga e sobrevive a reiniciar o app", async () => {
    await runStoreOp({
      op: "putMany",
      store: "tabs",
      values: tabs.map((tab, index) => ({ ...tab, id: String(index) })),
    });
    await runStoreOp({ op: "put", store: "kv", key: "userName", value: "Pedro" });
    await runStoreOp({ op: "delete", store: "tabs", key: "1" });
    resetDataStoreCache(); // como se o servidor tivesse reiniciado
    expect(await runStoreOp({ op: "getAll", store: "tabs" })).toEqual([{ ...tabs[0], id: "0" }]);
    expect(await runStoreOp({ op: "get", store: "kv", key: "userName" })).toBe("Pedro");
    expect(JSON.parse(readFileSync(path.join(dir, "estudio", "tabs.json"), "utf8"))).toHaveProperty("0");
  });

  it("juntar os dados de um aparelho não sobrescreve o que o PC já tem", async () => {
    await runStoreOp({ op: "put", store: "history", value: history("1", "do PC") });
    const added = await runStoreOp({
      op: "mergeMany",
      store: "history",
      values: [history("1", "do celular"), history("2", "só no celular")],
    });
    expect(added).toBe(1);
    expect(await runStoreOp({ op: "get", store: "history", key: "1" })).toEqual(history("1", "do PC"));
  });

  it("valida e persiste um rascunho por aba no JSON compartilhado", async () => {
    savePin("246864");
    const { token } = createSession();
    const review = createReview(studyPlanSchema.parse(plan), {
      sourceLabel: "Aula",
      mode: "material",
      words: [],
      fallbackDeck: "",
    });
    const first = review.items[0]!;
    const draft: ReviewDraft = {
      id: "estudo-geral",
      version: 1,
      updatedAt: "2026-01-01T00:00:00.000Z",
      review: {
        ...review,
        items: [
          { ...first, card: { ...first.card, front: "", back: "  verso em edição\n" } },
          ...review.items.slice(1),
        ],
      },
    };
    const other = { ...draft, id: "ingles-i1" };
    const call = (body: Record<string, unknown>) => store(storeRequest({ store: "reviewDrafts", ...body }, token));
    const get = async (key: string) => {
      const response = await call({ op: "get", key });
      expect(response.status).toBe(200);
      return (await response.json()).result;
    };

    expect((await call({ op: "put", value: draft })).status).toBe(200);
    expect((await call({ op: "put", value: { ...draft, version: 2 } })).status).toBe(400);
    expect((await call({ op: "putMany", values: [other, { ...draft, review: {} }] })).status).toBe(400);
    expect(await get(other.id)).toBeNull();
    expect((await call({ op: "put", value: other })).status).toBe(200);

    const file = path.join(dir, "estudio", "reviewDrafts.json");
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ [draft.id]: draft, [other.id]: other });
    resetDataStoreCache();
    expect(await get(draft.id)).toEqual(draft);
    expect((await call({ op: "delete", key: draft.id })).status).toBe(200);
    resetDataStoreCache();
    expect(await get(draft.id)).toBeNull();
    expect(await get(other.id)).toEqual(other);
  });

  it("apaga os sinais de revisão de uma aba", async () => {
    await runStoreOp({
      op: "putMany",
      store: "feedback",
      values: [feedback("f1", "x"), feedback("f2", "y")],
    });
    expect(await runStoreOp({ op: "deleteWhere", store: "feedback", field: "tabId", equals: "x" })).toBe(1);
    expect(await runStoreOp({ op: "getAll", store: "feedback" })).toEqual([feedback("f2", "y")]);
  });

  it("gravações ao mesmo tempo não se perdem", async () => {
    await Promise.all(
      Array.from({ length: 30 }, (_, i) => runStoreOp({ op: "put", store: "history", value: history(String(i)) })),
    );
    resetDataStoreCache();
    expect((await runStoreOp({ op: "getAll", store: "history" })) as unknown[]).toHaveLength(30);
  });

  it("não expõe um lote inválido nem uma gravação que falhou no disco", async () => {
    savePin("246864");
    const { token } = createSession();
    const badBatch = storeRequest(
      { op: "putMany", store: "history", values: [history("1"), { id: "incompleto" }] },
      token,
    );
    expect((await store(badBatch)).status).toBe(400);
    expect(await runStoreOp({ op: "getAll", store: "history" })).toEqual([]);

    await runStoreOp({ op: "put", store: "history", value: history("1") });
    const target = path.join(dir, "estudio", "history.json");
    const backup = `${target}.backup`;
    renameSync(target, backup);
    mkdirSync(target);
    await expect(runStoreOp({ op: "put", store: "history", value: history("2") })).rejects.toThrow();
    expect(await runStoreOp({ op: "getAll", store: "history" })).toEqual([history("1")]);
    rmSync(target, { recursive: true });
    renameSync(backup, target);
    await runStoreOp({ op: "put", store: "history", value: history("2") });
    resetDataStoreCache();
    expect(await runStoreOp({ op: "getAll", store: "history" })).toEqual([history("1"), history("2")]);
  });

  it("a rota recusa loja desconhecida no modo privado", async () => {
    savePin("246864");
    const { token } = createSession();
    const call = (body: unknown) => store(storeRequest(body, token));
    expect((await call({ op: "getAll", store: "segredos" })).status).toBe(400);
    expect((await call({ op: "getAll", store: "tabs" })).status).toBe(200);
  });
});
