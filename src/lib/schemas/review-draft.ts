import { z } from "zod";
import type { ReviewState } from "@/lib/review";
import { cardReviewSchema } from "./api";
import { cardSchema, studyPlanSchema } from "./card";
import { feedbackEventSchema, historyEntrySchema } from "./storage";
import { cardTypeSchema } from "./tab";

/**
 * Card em edição no rascunho: preserva campos vazios, espaços e textos acima do
 * limite para que a pessoa possa retomar de onde parou e a validação de entrega
 * continue responsável por avisar o que falta corrigir.
 */
export const editableCardSchema = z.object({
  id: z.string().min(1),
  type: cardTypeSchema,
  front: z.string(),
  back: z.string(),
  audioText: z.string().optional(),
});

export const reviewItemSchema = z.object({
  card: editableCardSchema,
  original: cardSchema,
  included: z.boolean(),
  status: z.enum(["pending", "sent", "duplicate", "failed"]),
  error: z.string().optional(),
  review: cardReviewSchema.optional(),
  reviewResolved: z.enum(["applied", "ignored"]).optional(),
});

export const reviewerStateSchema = z.object({
  status: z.enum(["running", "done", "error"]),
  label: z.string(),
  summary: z.string().optional(),
  error: z.string().optional(),
});

export const deliveryRecordSchema = z.object({
  history: z.array(historyEntrySchema),
  feedback: z.array(feedbackEventSchema),
  words: z.array(z.string()),
});

export const reviewStateSchema = z.object({
  plan: studyPlanSchema,
  items: z.array(reviewItemSchema),
  deckName: z.string(),
  sourceLabel: z.string(),
  mode: z.enum(["material", "wordlist"]),
  words: z.array(z.string()),
  material: z.string(),
  feedbackQueued: z.boolean(),
  pendingDeliveries: z.array(deliveryRecordSchema),
  reviewer: reviewerStateSchema.optional(),
});

export const reviewDraftSchema = z.object({
  id: z.string().min(1),
  version: z.literal(1),
  updatedAt: z.iso.datetime({ offset: true }),
  review: reviewStateSchema,
});

export interface ReviewDraft {
  id: string;
  version: 1;
  updatedAt: string;
  review: ReviewState;
}

type AssertAssignable<To, From extends To> = From;
type _ReviewDraftMatchesSchema = AssertAssignable<ReviewDraft, z.infer<typeof reviewDraftSchema>>;
type _SchemaMatchesReviewDraft = AssertAssignable<z.infer<typeof reviewDraftSchema>, ReviewDraft>;

export const INTERRUPTED_REVIEW_MESSAGE =
  "A revisão automática foi interrompida antes de terminar. Você pode tentar de novo quando quiser.";

/** Ao recuperar um rascunho, uma revisão que ficou em execução vira erro sem chamar a IA automaticamente. */
export function recoverReviewState(review: ReviewState): ReviewState {
  if (review.reviewer?.status !== "running") return review;
  return {
    ...review,
    reviewer: {
      ...review.reviewer,
      status: "error",
      error: review.reviewer.error || INTERRUPTED_REVIEW_MESSAGE,
    },
  };
}

export function recoverReviewDraft(draft: ReviewDraft): ReviewDraft {
  const review = recoverReviewState(draft.review);
  return review === draft.review ? draft : { ...draft, review };
}
