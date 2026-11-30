import { HTML_LANG, isLocale, LOCALE_COOKIE, type Locale, type TranslateVars, translate } from "./core";

/**
 * Idioma atual fora de componentes React (handlers, erros da API, toasts).
 * O servidor já grava o idioma no <html data-locale>, então lê de lá.
 */
export function currentLocale(): Locale {
  if (typeof document === "undefined") return "pt";
  const value = document.documentElement.dataset.locale;
  return isLocale(value) ? value : "pt";
}

/** Código de idioma para datas e números fora do React. */
export function uiLang(): string {
  return HTML_LANG[currentLocale()];
}

/** Tradução para código fora do React. Dentro de componentes, prefira useT(). */
export function tc(text: string, vars?: TranslateVars): string {
  return translate(currentLocale(), text, vars);
}

/**
 * Salva o idioma por 1 ano (o servidor lê no próximo carregamento) e já
 * atualiza o <html>, que o tc() e os leitores de tela usam.
 */
export function applyLocale(locale: Locale) {
  // biome-ignore lint/suspicious/noDocumentCookie: cookie simples de preferência, lido no servidor
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
  document.documentElement.lang = HTML_LANG[locale];
  document.documentElement.dataset.locale = locale;
}
