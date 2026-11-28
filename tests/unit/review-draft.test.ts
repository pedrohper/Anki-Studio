import { describe, expect, it } from "vitest";
import { buildFeedbackEvents, createReview } from "@/lib/review";
import { cardEditError, MAX_CARD_BACK, MAX_CARD_FRONT, studyPlanSchema } from "@/lib/schemas/card";
import { type ReviewDraft, reviewDraftSchema } from "@/lib/schemas/review-draft";
import { plan } from "../e2e/mocks";

const review = createReview(studyPlanSchema.parse(plan), {
  sourceLabel: "Aula de cálculo",
  mode: "wordlist",
  words: ["gradiente"],
  fallbackDeck: "",
  material: "  Material original\n",
});
const draft: ReviewDraft = { id: "estudo-geral", version: 1, updatedAt: "2026-01-01T00:00:00.000Z", review };

describe("schema do rascunho de revisão", () => {
  it.each([
    { front: "", back: "" },
    { front: "   ", back: "  verso parcial\n" },
    { front: "x".repeat(MAX_CARD_FRONT + 1), back: "y".repeat(MAX_CARD_BACK + 1) },
  ])("preserva uma edição que a validação de entrega recusaria (%#)", (fields) => {
    const original = review.items[0]!;
    const card = { ...original.card, ...fields };
    const edited: ReviewDraft = {
      ...draft,
      review: { ...review, deckName: "  ", items: [{ ...original, card }, ...review.items.slice(1)] },
    };

    expect(cardEditError(card)).toBeDefined();
    expect(reviewDraftSchema.parse(edited)).toEqual(edited);
  });

  it("preserva IDs, estados dos cards, decisões do revisor e registros pendentes", () => {
    const [first, second, third] = review.items;
    const sent = first!.card;
    const delivery = {
      history: [
        {
          id: JSON.stringify([sent.id, "anki", review.deckName]),
          tabId: draft.id,
          tabName: "Estudo geral",
          deckName: review.deckName,
          subject: review.plan.subject,
          type: sent.type,
          front: sent.front,
          back: sent.back,
          destination: "anki" as const,
          createdAt: draft.updatedAt,
        },
      ],
      feedback: buildFeedbackEvents(draft.id, review.items),
      words: review.words,
    };
    const withDelivery: ReviewDraft = {
      ...draft,
      review: {
        ...review,
        feedbackQueued: true,
        pendingDeliveries: [delivery],
        reviewer: { status: "done", label: "Groq", summary: "Revisão concluída." },
        items: [
          { ...first!, status: "sent" },
          {
            ...second!,
            status: "duplicate",
            review: { id: second!.card.id, verdict: "fix", issues: ["Lacuna longa"], suggestion: null },
            reviewResolved: "ignored",
          },
          { ...third!, status: "failed", included: false, error: "Falha no Anki" },
        ],
      },
    };

    expect(reviewDraftSchema.parse(JSON.parse(JSON.stringify(withDelivery)))).toEqual(withDelivery);
  });

  it("recusa versão, data e original inválidos", () => {
    const item = review.items[0]!;
    expect(reviewDraftSchema.safeParse({ ...draft, version: 2 }).success).toBe(false);
    expect(reviewDraftSchema.safeParse({ ...draft, updatedAt: "ontem" }).success).toBe(false);
    expect(
      reviewDraftSchema.safeParse({
        ...draft,
        review: {
          ...review,
          items: [{ ...item, original: { ...item.original, front: "   " } }, ...review.items.slice(1)],
        },
      }).success,
    ).toBe(false);
  });
});
