import "server-only";
import { LOCALE_COOKIE, type Locale, resolveLocale } from "./core";

function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key !== name) continue;
    // Cookie malformado (ex.: "%E0") não pode virar erro 500: trata como ausente.
    try {
      return decodeURIComponent(rest.join("="));
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** Idioma de uma requisição de API (cookie do app ou Accept-Language). */
export function requestLocale(request: Request): Locale {
  return resolveLocale(
    readCookie(request.headers.get("cookie"), LOCALE_COOKIE),
    request.headers.get("accept-language"),
  );
}
