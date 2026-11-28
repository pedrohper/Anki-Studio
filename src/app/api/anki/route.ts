import { NextResponse } from "next/server";
import { ankiProxyRequestSchema } from "@/lib/schemas/api";
import { getEnv } from "@/lib/server/env";
import { ApiError, errorResponse, readJson } from "@/lib/server/errors";
import { requireSession } from "@/lib/server/guard";

export const runtime = "nodejs";

/**
 * Só no modo private, com sessão e ANKI_PROXY_ENABLED: repassa ao AnkiConnect
 * da mesma máquina apenas as ações que o app usa. Nada de "multi" (grupos),
 * ações de configuração, exportação, nem mídia por caminho/URL.
 */
const ALLOWED_ACTIONS = new Set([
  "version",
  "deckNames",
  "getDeckStats",
  "getNumCardsReviewedByDay",
  "modelNames",
  "modelFieldNames",
  "createDeck",
  "canAddNotes",
  "canAddNotesWithErrorDetail",
  "addNotes",
  "storeMediaFile",
  "findNotes",
  "notesInfo",
  "findCards",
  "cardsInfo",
  "sync",
  "guiDeckBrowser",
  "guiDeckOverview",
]);

const MAX_BODY_BYTES = 12 * 1024 * 1024;
const MAX_DEPTH = 8;
/** Chaves que fariam o AnkiConnect ler arquivo local ou baixar URL. */
const FORBIDDEN_KEYS = new Set(["path", "url", "skipHash", "__proto__", "constructor", "prototype"]);
const MEDIA_FILENAME = /^[\w.-]{1,120}$/;

function rejectUnsafe(value: unknown, depth = 0): void {
  if (depth > MAX_DEPTH) throw new ApiError(400, "Pedido ao Anki complexo demais.", "anki_forbidden");
  if (Array.isArray(value)) {
    if (value.length > 2_000) throw new ApiError(400, "Pedido ao Anki grande demais.", "anki_forbidden");
    for (const item of value) rejectUnsafe(item, depth + 1);
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(key)) throw new ApiError(400, "Parâmetro não permitido para o Anki.", "anki_forbidden");
      rejectUnsafe(item, depth + 1);
    }
  }
}

function validateParams(action: string, params: Record<string, unknown> | undefined) {
  rejectUnsafe(params);
  if (action === "storeMediaFile") {
    const filename = params?.filename;
    if (typeof filename !== "string" || !MEDIA_FILENAME.test(filename) || filename.startsWith(".")) {
      throw new ApiError(400, "Nome de arquivo de mídia inválido.", "anki_forbidden");
    }
    if (typeof params?.data !== "string") {
      throw new ApiError(400, "A mídia precisa ir como dados (base64).", "anki_forbidden");
    }
  }
}

export async function POST(request: Request) {
  try {
    requireSession(request);
    const env = getEnv();
    if (!env.ANKI_PROXY_ENABLED) throw new ApiError(404, "Proxy do Anki desligado neste servidor.", "proxy_disabled");
    const body = await readJson(request, ankiProxyRequestSchema, { maxBytes: MAX_BODY_BYTES });
    if (!ALLOWED_ACTIONS.has(body.action)) {
      throw new ApiError(403, "Essa ação do Anki não é permitida por aqui.", "anki_forbidden");
    }
    validateParams(body.action, body.params);
    const response = await fetch(env.ANKI_CONNECT_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    }).catch(() => {
      throw new ApiError(503, "Anki fechado ou AnkiConnect não instalado.", "anki_offline");
    });
    const data: unknown = await response.json().catch(() => {
      throw new ApiError(502, "O Anki respondeu algo inesperado.", "anki_bad_response");
    });
    return NextResponse.json(data, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
