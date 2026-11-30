import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { interpolate, resolveLocale, translate } from "@/lib/i18n/core";
import { DE } from "@/lib/i18n/de";
import { EN } from "@/lib/i18n/en";
import { ES } from "@/lib/i18n/es";
import { FR } from "@/lib/i18n/fr";

const OTHERS = { es: ES, fr: FR, de: DE };

const SRC = path.resolve(import.meta.dirname, "../../src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === "ui" ? [] : sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

/** Textos literais passados para t("…"), tc("…") ou translate(locale, "…"). */
function translatedLiterals(): Map<string, string> {
  const found = new Map<string, string>();
  const call = /\b(?:t|tc|translate\(\s*[\w.()]+\s*,)\s*\(?\s*(["'])((?:\\.|(?!\1).)*)\1/g;
  // Os próprios módulos de i18n só citam t("…") em comentários de exemplo.
  const files = sourceFiles(SRC).filter((file) => !file.includes(`${path.sep}i18n`));
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(call)) {
      const literal = JSON.parse(`"${(match[2] ?? "").replace(/\\'/g, "'").replace(/"/g, '\\"')}"`) as string;
      found.set(literal, path.relative(SRC, file));
    }
  }
  return found;
}

describe("i18n", () => {
  it("todo texto passado para t() tem tradução em inglês", () => {
    const missing = [...translatedLiterals()].filter(([text]) => !(text in EN));
    expect(missing).toEqual([]);
  });

  it("as traduções mantêm as mesmas variáveis", () => {
    const vars = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
    for (const dictionary of [EN, ...Object.values(OTHERS)]) {
      const broken = Object.entries(dictionary).filter(([pt, target]) => vars(pt).join() !== vars(target).join());
      expect(broken).toEqual([]);
    }
  });

  it("os outros idiomas cobrem tudo o que o inglês cobre", () => {
    for (const [locale, dictionary] of Object.entries(OTHERS)) {
      const missing = Object.keys(EN).filter((key) => !(key in dictionary));
      expect({ locale, missing }).toEqual({ locale, missing: [] });
    }
    expect(translate("es", "Criar {n} abas", { n: 2 })).toBe("Crear 2 pestañas");
    expect(translate("de", "A conta de Groq está sem saldo.")).toBe("Das Groq-Konto hat kein Guthaben.");
  });

  it("escolhe o idioma pelo cookie e depois pelo navegador", () => {
    expect(resolveLocale("pt", "en-US")).toBe("pt");
    expect(resolveLocale(undefined, "pt-BR,pt;q=0.9")).toBe("pt");
    expect(resolveLocale(undefined, "en-GB,en;q=0.9")).toBe("en");
    expect(resolveLocale("xx", undefined)).toBe("en");
    expect(resolveLocale(undefined, "de-DE,de;q=0.9,en;q=0.8")).toBe("de");
    expect(resolveLocale(undefined, "ja-JP,es;q=0.8")).toBe("es");
  });

  it("traduz textos com variáveis e mensagens já montadas", () => {
    expect(translate("en", "Criar {n} abas", { n: 3 })).toBe("Create 3 tabs");
    expect(translate("en", "A conta de DeepSeek está sem saldo.")).toBe("The DeepSeek account has no balance.");
    expect(translate("pt", "Criar {n} abas", { n: 3 })).toBe("Criar 3 abas");
    expect(translate("en", "texto sem tradução")).toBe("texto sem tradução");
    expect(interpolate("{a} e {b}", { a: 1 })).toBe("1 e {b}");
  });
});
