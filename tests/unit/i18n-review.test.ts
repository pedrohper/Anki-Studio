import { describe, expect, it } from "vitest";
import { llmLanguageDirective, resolveLocale, translate } from "@/lib/i18n/core";
import { requestLocale } from "@/lib/i18n/server";

describe("locale negotiation", () => {
  it("honors an encoded preference cookie alongside unrelated cookies", () => {
    const request = new Request("https://studio.example/api/apkg", {
      headers: { cookie: "session=example; anki-studio-lang=%66r; other=de", "accept-language": "de-DE" },
    });

    expect(requestLocale(request)).toBe("fr");
  });

  it.fails("chooses the highest-weight supported language", () => {
    // docs/review/v1-review.md#l1-language-weights-are-ignored
    expect(resolveLocale(undefined, "ja;q=1, es;q=0.3, fr-CA;q=0.9")).toBe("fr");
  });

  it.fails("excludes a language with zero weight", () => {
    // docs/review/v1-review.md#l1-language-weights-are-ignored
    expect(resolveLocale(undefined, "de;q=0, es;q=0.8")).toBe("es");
  });
});

describe("localized messages", () => {
  it("preserves an interpolated deck name verbatim", () => {
    const deck = "Vocabulaire {name} · français";
    expect(translate("en", "Criada a partir do baralho {deck}", { deck })).toBe(`Created from the ${deck} deck`);
  });

  it.fails("picks the more specific assembled message when templates overlap", () => {
    // docs/review/v1-review.md#m7-template-matching-changes-text
    expect(translate("en", "Criada a partir do baralho Geografia (sem IA)")).toBe(
      "Created from the Geografia deck (no AI)",
    );
  });

  it("gives the model a fixed UI language while preserving the tab's card language", () => {
    expect(llmLanguageDirective("fr")).toContain("French");
    expect(llmLanguageDirective("fr")).toContain("Cards themselves follow the card language configured for the tab.");
    expect(llmLanguageDirective("pt")).toBe("");
  });
});
