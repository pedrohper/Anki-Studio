// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useReviewDrafts } from "@/hooks/use-review-drafts";
import { createReview } from "@/lib/review";
import { studyPlanSchema } from "@/lib/schemas/card";
import { plan } from "../e2e/mocks";

vi.mock("@/lib/client/db", () => ({
  getReviewDraft: vi.fn(async () => undefined),
  saveReviewDraft: vi.fn(async () => undefined),
  deleteReviewDraft: vi.fn(async () => undefined),
}));

afterEach(cleanup);

it("flags the active edited batch so a second generation asks before replacing it", async () => {
  // docs/review/v1-review.md#h1-new-generation-replaces-an-active-review
  const tabId = "geography";
  const { result } = renderHook(() => useReviewDrafts());
  await act(async () => result.current.ensureTabLoaded(tabId));
  expect(result.current.getTabSnapshot(tabId).generationBlocked).toBe(false);
  expect(result.current.getTabSnapshot(tabId).hasUnsentReview).toBe(false);

  const draft = createReview(studyPlanSchema.parse(plan), {
    sourceLabel: "Geography notes",
    mode: "material",
    words: [],
    fallbackDeck: "Geography",
  });
  const first = draft.items[0]!;
  const editedBack = "My correction before starting another batch.";
  draft.items[0] = { ...first, card: { ...first.card, back: editedBack } };
  await act(async () => result.current.changeReview(tabId, () => draft));

  const snapshot = result.current.getTabSnapshot(tabId);
  expect(snapshot.review?.items[0]?.card.back).toBe(editedBack);
  // Bloquear de vez prenderia a pessoa (não há como "encerrar" a revisão); o workspace pede confirmação.
  expect(snapshot.hasUnsentReview).toBe(true);
});
