"use client";

import { composeSharedText, SHARE_MAX_CHARS } from "@/lib/shared/share";

export type SharedItem = { text: string; file: File | null };

const SHARE_CACHE = "anki-studio-share";
const SHARE_DATA_PATH = "/__compartilhado/dados";
const SHARE_FILE_PATH = "/__compartilhado/arquivo";
const SHARE_SESSION_KEY = "anki-studio:shared-item";
const SHARE_TTL_MS = 5 * 60 * 1000;
const MAX_TITLE_CHARS = 300;
const MAX_URL_CHARS = 2_000;
const MAX_FILE_BYTES = 40 * 1024 * 1024;
const MAX_FILENAME_CHARS = 255;
const MAX_FILETYPE_CHARS = 100;

interface StoredSharePayload {
  title: string;
  text: string;
  url: string;
  fileName: string | null;
  fileType: string | null;
}

function clampString(value: unknown, max: number): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function parseStoredPayload(raw: unknown): StoredSharePayload | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.createdAt === "number") {
    const age = Date.now() - record.createdAt;
    if (!Number.isFinite(record.createdAt) || age > SHARE_TTL_MS || age < -60_000) {
      return null;
    }
  }
  const fileName = typeof record.fileName === "string" ? record.fileName.trim().slice(0, MAX_FILENAME_CHARS) : "";
  const fileType = typeof record.fileType === "string" ? record.fileType.trim().slice(0, MAX_FILETYPE_CHARS) : "";
  return {
    title: clampString(record.title, MAX_TITLE_CHARS),
    text: clampString(record.text, SHARE_MAX_CHARS),
    url: clampString(record.url, MAX_URL_CHARS),
    fileName: fileName || null,
    fileType: fileType || null,
  };
}

async function consumeCacheShare(): Promise<SharedItem | null> {
  if (!("caches" in window)) return null;
  let cache: Cache;
  try {
    cache = await caches.open(SHARE_CACHE);
  } catch {
    return null;
  }

  try {
    const data = await cache.match(SHARE_DATA_PATH);
    if (!data) return null;
    const payload = parseStoredPayload(await data.json().catch(() => null));
    if (!payload) return null;

    let file: File | null = null;
    if (payload.fileName) {
      const fileResponse = await cache.match(SHARE_FILE_PATH);
      const blob = fileResponse ? await fileResponse.blob() : undefined;
      if (blob && blob.size > 0 && blob.size <= MAX_FILE_BYTES) {
        file = new File([blob], payload.fileName, { type: payload.fileType ?? blob.type });
      }
    }

    return { text: composeSharedText(payload), file };
  } finally {
    await cache.delete(SHARE_DATA_PATH).catch(() => undefined);
    await cache.delete(SHARE_FILE_PATH).catch(() => undefined);
  }
}

function consumeSessionShare(): SharedItem | null {
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(SHARE_SESSION_KEY);
  } catch {
    return null;
  } finally {
    try {
      window.sessionStorage.removeItem(SHARE_SESSION_KEY);
    } catch {
      // armazenamento bloqueado
    }
  }
  if (!raw) return null;
  try {
    const payload = parseStoredPayload(JSON.parse(raw));
    if (!payload) return null;
    return { text: composeSharedText(payload), file: null };
  } catch {
    return null;
  }
}

/**
 * Consome (uma única vez) o que chegou pelo "Compartilhar" do celular e limpa
 * o marcador da URL. Lê apenas do armazenamento efêmero preenchido pelo service
 * worker ou pelo script ponte `/share-receiver.js` — nunca aceita conteúdo do
 * usuário vindo por query string.
 */
export async function takeSharedItem(): Promise<SharedItem | null> {
  if (typeof window === "undefined") return null;
  const url = new URL(window.location.href);
  const params = url.searchParams;
  let item: SharedItem | null = null;

  if (params.get("compartilhado") === "1") {
    item = await consumeCacheShare();
    const sessionItem = consumeSessionShare();
    if (!item) item = sessionItem;
  }

  for (const key of ["compartilhado", "texto", "link", "titulo"]) params.delete(key);
  const clean = url.pathname + (params.toString() ? `?${params}` : "") + url.hash;
  if (clean !== window.location.pathname + window.location.search + window.location.hash) {
    window.history.replaceState(null, "", clean);
  }
  return item && (item.text || item.file) ? item : null;
}
