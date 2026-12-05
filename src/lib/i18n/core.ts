import { DE } from "./de";
import { EN } from "./en";
import { ES } from "./es";
import { FR } from "./fr";

/**
 * i18n leve, sem biblioteca: a chave é o próprio texto em português.
 * Cada dicionário traduz a partir dela; texto sem tradução cai no inglês e,
 * por último, no português (o teste `i18n` acusa o que faltar).
 * Variáveis usam chaves: t("Olá, {name}!", { name }).
 *
 * Para adicionar um idioma: crie o dicionário, registre em DICTIONARIES e
 * preencha as tabelas abaixo (nome, lang do HTML, og:locale e nome para a IA).
 */
export const LOCALES = ["en", "pt", "es", "fr", "de"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "anki-studio-lang";

const DICTIONARIES: Record<Exclude<Locale, "pt">, Record<string, string>> = { en: EN, es: ES, fr: FR, de: DE };

/** Nome de cada idioma nele mesmo, para o seletor. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  pt: "Português (Brasil)",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
};

/** Valor do atributo lang do <html> e base das datas/números. */
export const HTML_LANG: Record<Locale, string> = { en: "en", pt: "pt-BR", es: "es", fr: "fr", de: "de" };
export const OG_LOCALE: Record<Locale, string> = { en: "en_US", pt: "pt_BR", es: "es_ES", fr: "fr_FR", de: "de_DE" };

/** Nome do idioma em inglês, usado na instrução para a IA. */
const LLM_LANGUAGE: Record<Locale, string> = {
  en: "English",
  pt: "Brazilian Portuguese",
  es: "Spanish",
  fr: "French",
  de: "German",
};

export type TranslateVars = Record<string, string | number>;

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Cookie salvo vence; sem cookie, usa o primeiro idioma suportado do navegador (padrão: inglês). */
export function resolveLocale(
  cookieValue: string | undefined | null,
  acceptLanguage: string | undefined | null,
): Locale {
  if (isLocale(cookieValue)) return cookieValue;
  // Respeita o peso "q" (RFC 9110): maior primeiro, q=0 exclui; empate mantém a ordem do cabeçalho.
  const ranked = (acceptLanguage?.split(",") ?? [])
    .map((part, index) => {
      const [range = "", ...params] = part.split(";");
      const qParam = params.map((param) => param.trim()).find((param) => param.startsWith("q="));
      const q = qParam ? Number(qParam.slice(2)) : 1;
      return { base: range.trim().toLowerCase().split("-")[0], q: Number.isFinite(q) ? q : 0, index };
    })
    .filter(({ base, q }) => isLocale(base) && q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  const best = ranked[0]?.base;
  return isLocale(best) ? best : DEFAULT_LOCALE;
}

export function interpolate(text: string, vars?: TranslateVars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (Object.hasOwn(vars, name) ? String(vars[name]) : match));
}

const literalLength = (template: string) => template.replace(/\{\w+\}/g, "").length;

/** Mensagens montadas maiores que isto não são de modelo: evita custo de regex em texto do usuário. */
const MAX_TEMPLATE_INPUT = 600;

type Pattern = { regex: RegExp; names: string[]; source: string };

/** Modelos com variáveis, para traduzir mensagens que já chegam montadas (ex.: erros do servidor). */
let patterns: Pattern[] | undefined;
function templatePatterns(): Pattern[] {
  patterns ??= Object.keys(EN)
    .filter((source) => /\{\w+\}/.test(source))
    .map((source) => {
      const names: string[] = [];
      const body = source
        .split(/(\{\w+\})/)
        .map((part) => {
          const name = /^\{(\w+)\}$/.exec(part)?.[1];
          if (name) {
            names.push(name);
            return "([\\s\\S]+?)";
          }
          return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        })
        .join("");
      return { regex: new RegExp(`^${body}$`), names, source };
    })
    // O modelo com mais texto fixo é o mais específico e precisa ser testado antes
    // (ex.: "… baralho {deck} (sem IA)" antes de "… baralho {deck}").
    .sort((a, b) => literalLength(b.source) - literalLength(a.source));
  return patterns;
}

/** Só propriedades próprias: "constructor" ou "toString" nunca viram tradução. */
const own = (dictionary: Record<string, string>, key: string) =>
  Object.hasOwn(dictionary, key) ? dictionary[key] : undefined;

function lookup(locale: Exclude<Locale, "pt">, text: string): string | undefined {
  return own(DICTIONARIES[locale], text) ?? own(EN, text);
}

export function translate(locale: Locale, text: string, vars?: TranslateVars): string {
  if (locale === "pt") return interpolate(text, vars);
  const exact = lookup(locale, text);
  if (exact !== undefined) return interpolate(exact, vars);
  if (!vars && text.length <= MAX_TEMPLATE_INPUT) {
    // Mensagem já montada (ex.: vinda do servidor): tenta casar com um modelo.
    for (const { regex, names, source } of templatePatterns()) {
      const match = regex.exec(text);
      const target = match && lookup(locale, source);
      if (match && target) {
        return interpolate(target, Object.fromEntries(names.map((name, index) => [name, match[index + 1]])));
      }
    }
  }
  return interpolate(text, vars);
}

/** Instrução extra para a IA escrever no idioma da interface. */
export function llmLanguageDirective(locale: Locale): string {
  if (locale === "pt") return "";
  const language = LLM_LANGUAGE[locale];
  return `\n\nLANGUAGE: The person uses the app in ${language}. Write every human-readable text you produce (explanations, summaries, reasons, tips, tab prompts, theme names) in ${language}. Cards themselves follow the card language configured for the tab.`;
}
