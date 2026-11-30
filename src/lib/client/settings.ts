"use client";

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { DEFAULT_GENERATOR, modelRefSchema, type ProviderId, providerIdSchema } from "@/lib/llm/providers";
import { type KeyedTtsProviderId, ttsProviderIdSchema } from "@/lib/tts/voices";

/**
 * Preferências do visitante. A opção "lembrar neste dispositivo" vem ligada
 * para quem chega agora (computador pessoal é o caso comum, e perder a chave a
 * cada sessão fazia a pessoa desistir no dia seguinte). Quem desmarca (ex.:
 * computador compartilhado) guarda as chaves de IA, voz (TTS) e AnkiConnect só
 * na `sessionStorage`, que some ao fechar a aba. Quem já tinha configurações
 * salvas mantém a escolha que estava gravada.
 */

export const DEFAULT_REMEMBER_KEY = true;

const settingsSchema = z.object({
  /** Legado (só DeepSeek). Migrado para providerKeys. */
  apiKey: z.string().default(""),
  /** Chave de cada provedor de IA. */
  providerKeys: z.partialRecord(providerIdSchema, z.string()).default({}),
  /** Chave de cada provedor de voz (Google, OpenAI, ElevenLabs). */
  ttsKeys: z.partialRecord(ttsProviderIdSchema.exclude(["edge"]), z.string()).default({}),
  /** Modelo padrão que gera os cards. */
  generator: modelRefSchema.default(DEFAULT_GENERATOR),
  /** Modelo padrão que revisa os cards (null = sem revisão). */
  reviewer: modelRefSchema.nullable().default(null),
  rememberKey: z.boolean().default(DEFAULT_REMEMBER_KEY),
  ankiMode: z.enum(["auto", "direct", "proxy"]).default("auto"),
  ankiUrl: z.string().default("http://127.0.0.1:8765"),
  ankiKey: z.string().default(""),
  saveContext: z.boolean().default(true),
  /** Depois de enviar cards, pede ao Anki do PC para sincronizar com o AnkiWeb (aparecem no celular). */
  autoSyncAnkiWeb: z.boolean().default(true),
  /** Como a pessoa quer ser chamada ("Olá, Pedro"). */
  userName: z.string().max(40).default(""),
  /** Onboarding concluído (ou pulado) neste navegador. */
  onboardingDone: z.boolean().default(false),
  /**
   * Já passou pelo onboarding alguma vez. Na primeira vez o guia é curto
   * (boas-vindas e primeira aba); reaberto pelas Configurações, é o completo.
   */
  onboardingSeen: z.boolean().default(false),
  /** Já salvou alguma chave de IA: sem chave na volta, mostra o cartão de reentrada. */
  hadAiKey: z.boolean().default(false),
});
export type Settings = z.infer<typeof settingsSchema>;

const STORAGE_KEY = "anki-studio:settings";
const SESSION_KEY = "anki-studio:session-keys";
const LEGACY_SESSION_KEY = "anki-studio:session-key";
const DEFAULTS = settingsSchema.parse({});

let current: Settings = DEFAULTS;
let loaded = false;
const listeners = new Set<() => void>();

function safeGet(storage: () => Storage, key: string): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
}

function safeSet(storage: () => Storage, key: string, value: string | null) {
  try {
    if (value === null) storage().removeItem(key);
    else storage().setItem(key, value);
  } catch {
    // navegação privada ou armazenamento bloqueado: segue só em memória
  }
}

function hasAnySessionKey(keys: Pick<Settings, "providerKeys" | "ttsKeys" | "ankiKey">): boolean {
  return (
    Object.keys(keys.providerKeys).length > 0 || Object.keys(keys.ttsKeys).length > 0 || keys.ankiKey.trim().length > 0
  );
}

function load(): Settings {
  if (loaded || typeof window === "undefined") return current;
  loaded = true;
  try {
    const raw = safeGet(() => localStorage, STORAGE_KEY);
    // Configurações antigas sem preferência gravada usavam a sessão por padrão.
    const parsed = settingsSchema.parse(raw ? { rememberKey: false, ...JSON.parse(raw) } : {});
    const session = readSessionKeys();
    // Lembrando: o disco manda, mas chaves que só estavam na sessão (ex.: visita sem
    // configurações gravadas) não se perdem e passam a ser lembradas no próximo salvamento.
    const providerKeys = parsed.rememberKey
      ? { ...session.providerKeys, ...parsed.providerKeys }
      : session.providerKeys;
    const ttsKeys = parsed.rememberKey ? { ...session.ttsKeys, ...parsed.ttsKeys } : session.ttsKeys;
    const ankiKey = parsed.rememberKey ? parsed.ankiKey || session.ankiKey : session.ankiKey || parsed.ankiKey;
    // Migração da primeira versão, que só tinha a chave da DeepSeek.
    const legacy = (parsed.rememberKey && parsed.apiKey) || (safeGet(() => sessionStorage, LEGACY_SESSION_KEY) ?? "");
    if (legacy && !providerKeys.deepseek) providerKeys.deepseek = legacy;
    current = {
      ...parsed,
      apiKey: "",
      providerKeys,
      ttsKeys,
      ankiKey,
      // Quem concluiu o onboarding antes desta versão já "viu" o guia.
      onboardingSeen: parsed.onboardingSeen || parsed.onboardingDone,
      hadAiKey: parsed.hadAiKey || Object.keys(providerKeys).length > 0,
    };

    // Se `rememberKey` estiver desligado mas houver chaves antigas gravadas no
    // localStorage (ex.: versão anterior de `ankiKey`), limpa do disco imediatamente.
    if (
      !parsed.rememberKey &&
      raw &&
      (parsed.apiKey ||
        Object.keys(parsed.providerKeys).length > 0 ||
        Object.keys(parsed.ttsKeys).length > 0 ||
        parsed.ankiKey)
    ) {
      if (ankiKey && ankiKey !== session.ankiKey) {
        safeSet(() => sessionStorage, SESSION_KEY, JSON.stringify({ providerKeys, ttsKeys, ankiKey }));
      }
      safeSet(
        () => localStorage,
        STORAGE_KEY,
        JSON.stringify({ ...parsed, apiKey: "", providerKeys: {}, ttsKeys: {}, ankiKey: "" }),
      );
    }
  } catch {
    current = DEFAULTS;
  }
  return current;
}

export function getSettings(): Settings {
  return load();
}

const sessionKeysSchema = z.object({
  providerKeys: settingsSchema.shape.providerKeys,
  ttsKeys: settingsSchema.shape.ttsKeys,
  ankiKey: settingsSchema.shape.ankiKey,
});

function readSessionKeys(): Pick<Settings, "providerKeys" | "ttsKeys" | "ankiKey"> {
  try {
    const raw = safeGet(() => sessionStorage, SESSION_KEY);
    if (!raw) return { providerKeys: {}, ttsKeys: {}, ankiKey: "" };
    const data: unknown = JSON.parse(raw);
    // Formato antigo: o objeto era só as chaves de IA.
    const isLegacy = typeof data === "object" && data !== null && !("providerKeys" in data) && !("ttsKeys" in data);
    return sessionKeysSchema.parse(isLegacy ? { providerKeys: data } : data);
  } catch {
    return { providerKeys: {}, ttsKeys: {}, ankiKey: "" };
  }
}

export function updateSettings(patch: Partial<Settings>) {
  current = { ...load(), ...patch };
  const remember = current.rememberKey;
  const persisted = {
    ...current,
    apiKey: "",
    providerKeys: remember ? current.providerKeys : {},
    ttsKeys: remember ? current.ttsKeys : {},
    ankiKey: remember ? current.ankiKey : "",
  };
  safeSet(() => localStorage, STORAGE_KEY, JSON.stringify(persisted));
  const sessionKeys = {
    providerKeys: current.providerKeys,
    ttsKeys: current.ttsKeys,
    ankiKey: current.ankiKey,
  };
  safeSet(
    () => sessionStorage,
    SESSION_KEY,
    remember || !hasAnySessionKey(sessionKeys) ? null : JSON.stringify(sessionKeys),
  );
  safeSet(() => sessionStorage, LEGACY_SESSION_KEY, null);
  for (const listener of listeners) listener();
}

/** Salva (ou apaga, com texto vazio) a chave de um provedor. */
export function setProviderKey(provider: ProviderId, key: string) {
  const providerKeys = { ...load().providerKeys };
  if (key.trim()) providerKeys[provider] = key.trim();
  else delete providerKeys[provider];
  updateSettings(key.trim() ? { providerKeys, hadAiKey: true } : { providerKeys });
}

export function keyFor(provider: ProviderId): string {
  return load().providerKeys[provider] ?? "";
}

/** Salva (ou apaga, com texto vazio) a chave de um provedor de voz. */
export function setTtsKey(provider: KeyedTtsProviderId, key: string) {
  const ttsKeys = { ...load().ttsKeys };
  if (key.trim()) ttsKeys[provider] = key.trim();
  else delete ttsKeys[provider];
  updateSettings({ ttsKeys });
}

/** Chave de voz; na OpenAI, a chave de IA também serve. */
export function ttsKeyFor(provider: KeyedTtsProviderId, settings: Settings = load()): string {
  return settings.ttsKeys[provider] || (provider === "openai" ? (settings.providerKeys.openai ?? "") : "");
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings, () => DEFAULTS);
}

/** false na renderização do servidor e na hidratação; true depois de montar no navegador. */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

const noopSubscribe = () => () => {};
