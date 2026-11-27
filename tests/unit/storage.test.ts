import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exportBackup, exportTab, importBackup, tabFromExport } from "@/lib/client/backup";
import * as db from "@/lib/client/db";
import { createDefaultTabs } from "@/lib/default-tabs";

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
