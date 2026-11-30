import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { expect, it } from "vitest";
import { exportBackup, importBackup } from "@/lib/client/backup";
import { getReviewDraft, resetDbConnection, saveReviewDraft, saveTab } from "@/lib/client/db";
import { createDefaultTabs } from "@/lib/default-tabs";
import { createReview } from "@/lib/review";
import { studyPlanSchema } from "@/lib/schemas/card";
import type { ReviewDraft } from "@/lib/schemas/review-draft";
import { plan } from "../e2e/mocks";

it.fails("restores in-progress edits when a backup moves to a fresh browser database", async () => {
  // docs/review/v1-review.md#m6-backup-omits-review-drafts
  const originalFactory = globalThis.indexedDB;
  try {
    globalThis.indexedDB = new IDBFactory();
    resetDbConnection();
    const tab = createDefaultTabs()[0]!;
    const review = createReview(studyPlanSchema.parse(plan), {
      sourceLabel: "Geography notes",
      mode: "material",
      words: [],
      fallbackDeck: tab.deckName,
    });
    const item = review.items[0]!;
    const editedBack = "My correction before sending to Anki.";
    const draft: ReviewDraft = {
      id: tab.id,
      version: 1,
      updatedAt: "2026-01-01T00:00:00.000Z",
      review: {
        ...review,
        items: [{ ...item, card: { ...item.card, back: editedBack } }, ...review.items.slice(1)],
      },
    };
    await saveTab(tab);
    await saveReviewDraft(draft);
    const backup: unknown = JSON.parse(JSON.stringify(await exportBackup()));

    globalThis.indexedDB = new IDBFactory();
    resetDbConnection();
    await importBackup(backup);
    expect((await getReviewDraft(tab.id))?.review.items[0]?.card.back).toBe(editedBack);
  } finally {
    globalThis.indexedDB = originalFactory;
    resetDbConnection();
  }
});
