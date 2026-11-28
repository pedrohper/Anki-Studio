import { readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { reviewDraftSchema } from "@/lib/schemas/review-draft";
import { contextEntrySchema, feedbackEventSchema, historyEntrySchema } from "@/lib/schemas/storage";
import { tabSchema } from "@/lib/schemas/tab";
import { dataDir, ensureDataDir } from "./access-store";
import { isPrivateMode } from "./deployment";
import { ApiError } from "./errors";

/**
 * Dados do estúdio guardados no PC (data/estudio/*.json) quando o app roda em
 * casa (modo private). Assim o PC e o celular veem as mesmas abas, histórico e
 * conquistas. No modo public (e na Vercel) isto fica desligado e cada navegador
 * guarda os próprios dados no IndexedDB.
 *
 * Pasta 0700, arquivos 0600, e tetos de tamanho por pedido, por registro e por coleção.
 */

/** Teto do corpo de um pedido à rota /api/store. */
export const MAX_STORE_REQUEST_BYTES = 16 * 1024 * 1024;
/** Teto de cada coleção serializada no disco. */
const MAX_STORE_FILE_BYTES = 32 * 1024 * 1024;
/** Teto de registros por coleção. */
const MAX_RECORDS = 50_000;
/** Teto de um valor do kv serializado. */
const MAX_KV_VALUE_BYTES = 1024 * 1024;

export const STORES = ["tabs", "contexts", "history", "feedback", "reviewDrafts", "kv"] as const;
export const storeNameSchema = z.enum(STORES);
export type StoreName = z.infer<typeof storeNameSchema>;

type Records = Record<string, unknown>;
const recordSchemas = {
  tabs: tabSchema,
  contexts: contextEntrySchema,
  history: historyEntrySchema,
  feedback: feedbackEventSchema,
  reviewDrafts: reviewDraftSchema,
};

export function sharedDataEnabled(): boolean {
  return isPrivateMode() && !process.env.VERCEL && process.env.SHARED_DATA !== "false";
}

const storeDir = () => path.join(dataDir(), "estudio");
const storePath = (store: StoreName) => path.join(storeDir(), `${store}.json`);

// Uma cópia em memória por pasta de dados; o disco é a fonte de verdade ao ligar.
const memory = globalThis as typeof globalThis & {
  __ankiStores?: { dir: string; data: Partial<Record<StoreName, Records>>; queue: Promise<void> };
};
function cache() {
  if (!memory.__ankiStores || memory.__ankiStores.dir !== storeDir()) {
    memory.__ankiStores = { dir: storeDir(), data: {}, queue: Promise.resolve() };
  }
  return memory.__ankiStores;
}

function load(store: StoreName): Records {
  const current = cache();
  if (!current.data[store]) {
    try {
      const saved: unknown = JSON.parse(readFileSync(storePath(store), "utf8"));
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
        throw new Error(`O arquivo da coleção ${store} deve conter um objeto.`);
      }
      current.data[store] = Object.assign(Object.create(null), saved);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      current.data[store] = Object.create(null);
    }
  }
  return current.data[store] as Records;
}

function persist(store: StoreName, records: Records) {
  if (Object.keys(records).length > MAX_RECORDS) {
    throw new ApiError(413, "Essa coleção passou do limite de registros.", "store_full");
  }
  const content = JSON.stringify(records);
  if (Buffer.byteLength(content) > MAX_STORE_FILE_BYTES) {
    throw new ApiError(413, "Essa coleção passou do limite de tamanho.", "store_full");
  }
  ensureDataDir(dataDir());
  ensureDataDir(storeDir());
  const temp = `${storePath(store)}.tmp`;
  writeFileSync(temp, content, { mode: 0o600 });
  renameSync(temp, storePath(store));
}

/** Uma alteração por vez, para duas requisições não se atropelarem ao gravar. */
async function mutate<T>(store: StoreName, change: (records: Records) => T): Promise<T> {
  const current = cache();
  let result!: T;
  const run = current.queue.then(() => {
    const records: Records = Object.assign(Object.create(null), load(store));
    result = change(records);
    persist(store, records);
    current.data[store] = records;
  });
  current.queue = run.catch(() => undefined);
  await run;
  return result;
}

const recordStoreSchema = storeNameSchema.exclude(["kv"]);
const keySchema = z.string().max(200);
const kvKeySchema = keySchema.min(1, "Informe a chave do registro.");
export const storeOpSchema = z
  .discriminatedUnion("op", [
    z.object({ op: z.literal("getAll"), store: storeNameSchema }),
    z.object({ op: z.literal("get"), store: storeNameSchema, key: keySchema }),
    z.object({ op: z.literal("put"), store: storeNameSchema, value: z.unknown(), key: keySchema.optional() }),
    z.object({ op: z.literal("putMany"), store: recordStoreSchema, values: z.array(z.unknown()).max(20_000) }),
    /** Só grava o que ainda não existe (usado ao juntar os dados de um aparelho). */
    z.object({ op: z.literal("mergeMany"), store: recordStoreSchema, values: z.array(z.unknown()).max(20_000) }),
    z.object({ op: z.literal("delete"), store: storeNameSchema, key: keySchema }),
    z.object({
      op: z.literal("deleteWhere"),
      store: storeNameSchema,
      field: z.string().min(1).max(100),
      equals: z.string().max(500),
    }),
  ])
  .superRefine((op, ctx) => {
    if (op.op !== "put" || op.store !== "kv") return;
    if (!op.key) ctx.addIssue({ code: "custom", path: ["key"], message: "Informe a chave do registro." });
    if (op.value === undefined)
      ctx.addIssue({ code: "custom", path: ["value"], message: "Informe o valor do registro." });
    else if (Buffer.byteLength(JSON.stringify(op.value) ?? "") > MAX_KV_VALUE_BYTES)
      ctx.addIssue({ code: "custom", path: ["value"], message: "Valor grande demais." });
  });
export type StoreOp = z.infer<typeof storeOpSchema>;

export async function runStoreOp(op: StoreOp): Promise<unknown> {
  switch (op.op) {
    case "getAll":
      return Object.values(load(op.store));
    case "get":
      return load(op.store)[op.key] ?? null;
    case "put": {
      const value = op.store === "kv" ? null : recordSchemas[op.store].parse(op.value);
      const key = value?.id ?? kvKeySchema.parse(op.key);
      return mutate(op.store, (records) => {
        records[key] = value ?? op.value;
        return true;
      });
    }
    case "putMany":
    case "mergeMany": {
      const values = z.array(recordSchemas[op.store]).parse(op.values);
      return mutate(op.store, (records) => {
        let written = 0;
        for (const value of values) {
          if (op.op === "mergeMany" && Object.hasOwn(records, value.id)) continue;
          records[value.id] = value;
          written++;
        }
        return written;
      });
    }
    case "delete":
      return mutate(op.store, (records) => {
        delete records[op.key];
        return true;
      });
    case "deleteWhere":
      return mutate(op.store, (records) => {
        let removed = 0;
        for (const [key, value] of Object.entries(records)) {
          if ((value as Record<string, unknown> | null)?.[op.field] === op.equals) {
            delete records[key];
            removed++;
          }
        }
        return removed;
      });
  }
}

/** Usado nos testes. */
export function resetDataStoreCache() {
  memory.__ankiStores = undefined;
}
