"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { applyLocale } from "@/lib/i18n/client";
import { HTML_LANG, type Locale, type TranslateVars, translate } from "@/lib/i18n/core";

type LocaleState = { locale: Locale; setLocale: (locale: Locale) => void };

const LocaleContext = createContext<LocaleState>({ locale: "pt", setLocale: () => undefined });

/**
 * O idioma inicial vem do servidor (cookie ou navegador). Trocar nas
 * Configurações atualiza a tela na hora, sem recarregar: material colado,
 * rascunhos e gerações em andamento continuam onde estão.
 */
export function I18nProvider({ locale: initial, children }: { locale: Locale; children: React.ReactNode }) {
  const [locale, setState] = useState(initial);
  const setLocale = useCallback((next: Locale) => {
    applyLocale(next);
    setState(next);
  }, []);
  const value = useMemo(() => ({ locale, setLocale }), [locale, setLocale]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext).locale;
}

/** Troca o idioma da interface (e salva a preferência). */
export function useSetLocale() {
  return useContext(LocaleContext).setLocale;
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
