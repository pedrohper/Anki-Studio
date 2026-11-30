import { translate } from "@/lib/i18n/core";
import { requestLocale } from "@/lib/i18n/server";
import { apkgRequestSchema } from "@/lib/schemas/api";
import { buildApkg } from "@/lib/server/apkg";
import { ApiError, errorResponse, readJson } from "@/lib/server/errors";
import { guard } from "@/lib/server/guard";
import { sanitizeCardHtml } from "@/lib/server/sanitize";
import { toAnkiTag } from "@/lib/shared/text";

export const runtime = "nodejs";
// Só CPU local (SQLite em wasm + zip), sem rede.
export const maxDuration = 30;

/**
 * Teto do corpo (antes do parse) e da mídia somada depois de decodificada.
 * Na Vercel a própria plataforma recusa corpos acima de 4,5 MB (413
 * FUNCTION_PAYLOAD_TOO_LARGE, sem JSON) antes de a rota rodar; com o base64,
 * isso dá ~3,3 MB de mídia, e a resposta também fica abaixo do teto de 4,5 MB.
 */
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_MEDIA_TOTAL_BYTES = 5 * 1024 * 1024;
/** Política de mídia: só áudio e imagem comuns (nada de HTML, SVG ou executável). */
const MEDIA_EXTENSION = /\.(mp3|ogg|oga|opus|wav|m4a|aac|png|jpe?g|gif|webp)$/i;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

function decodeMedia(media: Array<{ filename: string; dataBase64: string }>) {
  let total = 0;
  const seen = new Set<string>();
  return media.map((item) => {
    if (!MEDIA_EXTENSION.test(item.filename) || item.filename.startsWith(".")) {
      throw new ApiError(400, `Tipo de mídia não permitido: ${item.filename.slice(0, 60)}`, "media_not_allowed");
    }
    if (seen.has(item.filename)) throw new ApiError(400, "Mídia repetida no pacote.", "media_not_allowed");
    seen.add(item.filename);
    if (!BASE64.test(item.dataBase64)) throw new ApiError(400, "Mídia em formato inválido.", "media_not_allowed");
    const data = Buffer.from(item.dataBase64, "base64");
    total += data.byteLength;
    if (total > MAX_MEDIA_TOTAL_BYTES) throw new ApiError(413, "Mídia demais para um pacote.", "payload_too_large");
    return { filename: item.filename, data };
  });
}

/** Monta um .apkg para quem não está com o Anki aberto (ou usa o celular). */
export async function POST(request: Request) {
  try {
    await guard(request, "files");
    const { deckName, cards, media, sourceLabel } = await readJson(request, apkgRequestSchema, {
      maxBytes: MAX_BODY_BYTES,
    });
    const file = await buildApkg(
      deckName,
      cards.map((card) => ({
        type: card.type,
        front: sanitizeCardHtml(card.front),
        back: sanitizeCardHtml(card.back),
        audioFilename: card.audioFilename,
        tags: card.tags.map(toAnkiTag).filter(Boolean),
      })),
      decodeMedia(media),
      sourceLabel,
      translate(requestLocale(request), "Fonte"),
    );
    const safeName =
      deckName
        .replace(/[^\w\- ]+/g, "_")
        .replace(/\s+/g, "_")
        .slice(0, 60) || "baralho";
    return new Response(Buffer.from(file), {
      headers: {
        "content-type": "application/octet-stream",
        "content-disposition": `attachment; filename="${safeName}.apkg"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
