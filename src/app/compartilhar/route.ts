import { NextResponse } from "next/server";
import { readCspNonce } from "@/lib/server/security-headers";
import { SHARE_MAX_CHARS } from "@/lib/shared/share";

const MAX_TITLE_CHARS = 300;
const MAX_URL_CHARS = 2_000;
/** Limite de corpo no fallback de texto (20k chars UTF-8 + metadados multipart). */
const MAX_SHARE_BODY_BYTES = 256 * 1024;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  Pragma: "no-cache",
  "Referrer-Policy": "no-referrer",
} as const;

function redirectHome() {
  return new NextResponse(null, {
    status: 303,
    headers: {
      Location: "/",
      ...NO_STORE_HEADERS,
    },
  });
}

function field(value: FormDataEntryValue | string | null): string {
  return typeof value === "string" ? value : "";
}

/** Escapa JSON para incorporação segura em `<script type="application/json">`. */
function serializeJsonForHtml(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

async function readBoundedFormData(
  request: Request,
): Promise<{ ok: true; form: FormData | null } | { ok: false; status: 413 }> {
  const rawLength = request.headers.get("content-length");
  if (rawLength !== null) {
    const contentLength = Number(rawLength);
    if (!Number.isFinite(contentLength) || contentLength < 0 || contentLength > MAX_SHARE_BODY_BYTES) {
      return { ok: false, status: 413 };
    }
  }

  const contentType = request.headers.get("content-type") ?? "";
  const mediaType = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (mediaType !== "multipart/form-data" && mediaType !== "application/x-www-form-urlencoded") {
    return { ok: true, form: null };
  }

  if (!request.body) return { ok: true, form: null };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_SHARE_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, status: 413 };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const form = await new Response(bytes, { headers: { "content-type": contentType } }).formData().catch(() => null);
  return { ok: true, form };
}

/**
 * Destino do "Compartilhar" do celular (Web Share Target).
 * Normalmente o service worker (`public/sw.js`) intercepta o POST e guarda até
 * PDFs no Cache Storage. Esta rota é o fallback quando o SW ainda não está
 * ativo: devolve uma página ponte `no-store` com script externo da mesma origem
 * (`/share-receiver.js`) que grava o texto num cache efêmero de uso único e
 * substitui o histórico, sem colocar conteúdo do usuário na URL ou em logs.
 */
export async function POST(request: Request) {
  const parsed = await readBoundedFormData(request);
  if (!parsed.ok) {
    return new NextResponse("Conteúdo grande demais para o compartilhamento direto.", {
      status: parsed.status,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        ...NO_STORE_HEADERS,
      },
    });
  }

  const payload = {
    title: field(parsed.form?.get("title") ?? null).slice(0, MAX_TITLE_CHARS),
    text: field(parsed.form?.get("text") ?? null).slice(0, SHARE_MAX_CHARS),
    url: field(parsed.form?.get("url") ?? null).slice(0, MAX_URL_CHARS),
  };

  if (!payload.title && !payload.text && !payload.url) {
    return redirectHome();
  }

  const nonce = readCspNonce(request.headers);
  const nonceAttr = nonce ? ` nonce="${nonce}"` : "";
  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<title>Recebendo compartilhamento · Anki Studio</title>
</head>
<body>
<script id="anki-share-payload" type="application/json">${serializeJsonForHtml(payload)}</script>
<script src="/share-receiver.js"${nonceAttr} defer></script>
<noscript><p>Ative o JavaScript para abrir o item compartilhado. <a href="/">Voltar ao Anki Studio</a></p></noscript>
</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex, nofollow",
      ...NO_STORE_HEADERS,
    },
  });
}

/**
 * GET não aceita nem propaga conteúdo do usuário na URL para evitar vazamento
 * no histórico do navegador, cabeçalho Referer ou logs de acesso.
 */
export function GET(_request?: Request) {
  return redirectHome();
}
