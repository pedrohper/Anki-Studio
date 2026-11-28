import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { openDB } from "idb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exportBackup, exportTab, importBackup, tabFromExport } from "@/lib/client/backup";
import * as db from "@/lib/client/db";
import { createDefaultTabs } from "@/lib/default-tabs";
import { createReview } from "@/lib/review";
import { studyPlanSchema } from "@/lib/schemas/card";
import type { ReviewDraft } from "@/lib/schemas/review-draft";
import type { FeedbackEvent, HistoryEntry } from "@/lib/schemas/storage";
import { plan } from "../e2e/mocks";

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  db.resetDbConnection();
});
afterEach(() => vi.unstubAllGlobals());

it("tenta novamente após falhas na configuração e na migração, sem gravar localmente", async () => {
  const tabs = createDefaultTabs();
  const localDb = await db.getDb();
  await localDb.put("tabs", tabs[0]!);
  db.resetDbConnection(false);
  vi.stubGlobal("window", {});
  let configs = 0;
  let merges = 0;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === "/api/config") {
      if (++configs === 1) return new Response(null, { status: 503 });
      return Response.json({ sharedData: true, serverKeyAvailable: false, ankiProxyEnabled: false, model: "" });
    }
    const op = JSON.parse(String(init.body));
    if (op.op === "mergeMany" && ++merges === 1) return new Response(null, { status: 503 });
    if (op.op === "getAll") return Response.json({ result: tabs });
    return Response.json({ result: null });
  });

  await expect(db.saveTab(tabs[1]!)).rejects.toThrow("503");
  await expect(db.listTabs()).rejects.toThrow("503");
  expect(await localDb.getAll("tabs")).toEqual([tabs[0]]);
  expect(await localDb.get("kv", "migratedToPc")).toBeUndefined();
  expect(await db.listTabs()).toEqual(tabs);
  expect(await localDb.get("kv", "migratedToPc")).toBe(true);
  expect(merges).toBe(2);
});

describe("armazenamento no navegador", () => {
  it("migra o IndexedDB da versão 1 para a 2 preservando dados e índices", async () => {
    const [tab] = createDefaultTabs();
    const createdAt = "2026-01-01T00:00:00.000Z";
    const context = {
      id: "c1",
      tabId: tab!.id,
      title: "Anotações",
      content: "Material",
      fingerprint: "fp",
      createdAt,
    };
    const history: HistoryEntry = {
      id: "h1",
      tabId: tab!.id,
      tabName: tab!.name,
      deckName: "Baralho",
      subject: "Cálculo",
      type: "basic",
      front: "Pergunta",
      back: "Resposta",
      destination: "anki",
      createdAt,
    };
    const feedback: FeedbackEvent = { id: "f1", tabId: tab!.id, kind: "kept", createdAt };
    const previous = await openDB("anki-studio", 1, {
      upgrade(connection) {
        connection.createObjectStore("tabs", { keyPath: "id" });
        const contexts = connection.createObjectStore("contexts", { keyPath: "id" });
        contexts.createIndex("byTab", "tabId");
        contexts.createIndex("byFingerprint", "fingerprint");
        connection.createObjectStore("history", { keyPath: "id" }).createIndex("byCreatedAt", "createdAt");
        connection.createObjectStore("feedback", { keyPath: "id" }).createIndex("byTab", "tabId");
        connection.createObjectStore("kv");
      },
    });
    try {
      await Promise.all([
        previous.put("tabs", tab),
        previous.put("contexts", context),
        previous.put("history", history),
        previous.put("feedback", feedback),
        previous.put("kv", ["gradiente"], "knownWords"),
      ]);
    } finally {
      previous.close();
    }

    const upgraded = await db.getDb();
    expect(upgraded.version).toBe(2);
    expect(upgraded.objectStoreNames.contains("reviewDrafts")).toBe(true);
    expect(await upgraded.get("tabs", tab!.id)).toEqual(tab);
    expect(await upgraded.getFromIndex("contexts", "byTab", tab!.id)).toEqual(context);
    expect(await upgraded.getFromIndex("contexts", "byFingerprint", context.fingerprint)).toEqual(context);
    expect(await upgraded.getFromIndex("history", "byCreatedAt", createdAt)).toEqual(history);
    expect(await upgraded.getFromIndex("feedback", "byTab", tab!.id)).toEqual(feedback);
    expect(await db.getKnownWords()).toEqual(["gradiente"]);
    expect(await db.getReviewDraft(tab!.id)).toBeUndefined();
  });

  it("grava, atualiza e apaga rascunhos por aba, com leitura após reabrir a conexão", async () => {
    const review = createReview(studyPlanSchema.parse(plan), {
      sourceLabel: "Aula",
      mode: "material",
      words: [],
      fallbackDeck: "",
    });
    const draft: ReviewDraft = { id: "estudo-geral", version: 1, updatedAt: "2026-01-01T00:00:00.000Z", review };
    const other = { ...draft, id: "ingles-i1" };
    const first = review.items[0]!;
    const updated: ReviewDraft = {
      ...draft,
      updatedAt: "2026-01-01T00:00:01.000Z",
      review: { ...review, items: [{ ...first, card: { ...first.card, front: "" } }, ...review.items.slice(1)] },
    };
    expect(await db.getReviewDraft(draft.id)).toBeUndefined();
    await db.saveReviewDraft(draft);
    await db.saveReviewDraft(other);
    await db.saveReviewDraft(updated);
    (await db.getDb()).close();
    db.resetDbConnection();

    expect(await db.getReviewDraft(draft.id)).toEqual(updated);
    expect(await db.getReviewDraft(other.id)).toEqual(other);
    await db.deleteReviewDraft(draft.id);
    expect(await db.getReviewDraft(draft.id)).toBeUndefined();
    expect(await db.getReviewDraft(other.id)).toEqual(other);
  });

  it("cria as abas-modelo no primeiro acesso, uma vez só", async () => {
    const first = await db.listTabs();
    expect(first.map((tab) => tab.id)).toEqual(["estudo-geral", "ingles-i1"]);
    await db.deleteTab("ingles-i1");
    expect((await db.listTabs()).map((tab) => tab.id)).toEqual(["estudo-geral"]);
  });

  it("não salva o mesmo material duas vezes na biblioteca", async () => {
    const entry = { id: "1", tabId: "t", title: "A", content: "x", fingerprint: "fp", createdAt: "2026-01-01" };
    expect(await db.addContext(entry)).toBe(true);
    expect(await db.addContext({ ...entry, id: "2" })).toBe(false);
    expect(await db.listContexts("t")).toHaveLength(1);
  });

  it("junta vocabulário sem repetir", async () => {
    expect(await db.addKnownWords(["Run", "walk"])).toBe(2);
    expect(await db.addKnownWords(["run", "jump"])).toBe(1);
    expect(await db.getKnownWords()).toEqual(["jump", "run", "walk"]);
  });

  it("backup completo vai e volta", async () => {
    await db.listTabs();
    await db.addKnownWords(["alpha"]);
    await db.addHistory([
      {
        id: "h1",
        tabId: "estudo-geral",
        tabName: "Estudo geral",
        deckName: "D",
        subject: "S",
        type: "basic",
        front: "F",
        back: "B",
        destination: "anki",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    const backup = await exportBackup();

    globalThis.indexedDB = new IDBFactory();
    db.resetDbConnection();
    const summary = await importBackup(JSON.parse(JSON.stringify(backup)));
    expect(summary).toMatchObject({ tabs: 2, history: 1, knownWords: 1 });
    expect(await db.listHistory()).toHaveLength(1);
  });

  it("recusa backup inválido", async () => {
    await expect(importBackup({ kind: "outra-coisa" })).rejects.toThrow();
  });
});

describe("compartilhar aba", () => {
  it("exporta sem ids e importa como aba nova", async () => {
    const [tab] = await db.listTabs();
    if (!tab) throw new Error("sem aba");
    const shared = exportTab(tab);
    expect(shared.tab).not.toHaveProperty("id");
    const imported = tabFromExport(JSON.parse(JSON.stringify(shared)));
    expect(imported.id).not.toBe(tab.id);
    expect(imported.systemPrompt).toBe(tab.systemPrompt);
    expect(imported.promptVersions[0]?.origin).toBe("imported");
  });

  it("recusa arquivo de aba adulterado", () => {
    expect(() => tabFromExport({ kind: "anki-studio/tab", version: 1, tab: { name: "" } })).toThrow();
  });
});
