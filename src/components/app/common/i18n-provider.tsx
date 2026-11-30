"use client";

import { createContext, useCallback, useContext } from "react";
import { HTML_LANG, type Locale, type TranslateVars, translate } from "@/lib/i18n/core";

const LocaleContext = createContext<Locale>("pt");

export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

/** Código de idioma para datas e números (toLocaleString). */
export function useLang(): string {
  return HTML_LANG[useLocale()];
}

/** t("Texto em português", { vars }) → texto no idioma da interface. */
export function useT() {
  const locale = useLocale();
  return useCallback((text: string, vars?: TranslateVars) => translate(locale, text, vars), [locale]);
}

export type TFunction = ReturnType<typeof useT>;
