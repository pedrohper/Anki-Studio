import { z } from "zod";
import { hasCloze } from "@/lib/shared/cloze";
import { llmText } from "@/lib/shared/llm-zod";
import { stripHtml } from "@/lib/shared/text";
import { cardTypeSchema } from "./tab";

export const MAX_CARD_FRONT = 6_000;
export const MAX_CARD_BACK = 10_000;

export const cardSchema = z.object({
  id: z.string().min(1),
  type: cardTypeSchema,
  front: z.string().trim().min(1).max(MAX_CARD_FRONT),
  back: z.string().max(MAX_CARD_BACK),
  /** Texto que vira áudio (TTS) quando a aba tem áudio ligado. */
  audioText: z.string().trim().max(600).optional(),
});
export type Card = z.infer<typeof cardSchema>;

export function cardContentError({ type, front, back }: Pick<Card, "type" | "front" | "back">): string | undefined {
  if (!stripHtml(front)) return "Preencha a frente do card.";
  if (type === "cloze" && !hasCloze(front)) return "Inclua uma lacuna válida, como {{c1::resposta}}.";
  if (type === "basic" && !stripHtml(back)) return "Preencha o verso do card.";
}

export function cardEditError(card: Card): string | undefined {
  if (card.front.length > MAX_CARD_FRONT) return "A frente do card excedeu o limite de 6.000 caracteres.";
  if (card.back.length > MAX_CARD_BACK) return "O verso do card excedeu o limite de 10.000 caracteres.";
  return cardContentError(card);
}

/** `sourceWord` é o rótulo no idioma da interface ("Fonte", "Source"). */
export function withCardSource(back: string, sourceLabel: string, sourceWord = "Fonte"): string {
  if (!sourceLabel) return back;
  const source = sourceLabel.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return `${back}${back ? "<br>" : ""}<small>${sourceWord}: ${source}</small>`;
}

/** Card como a IA devolve: mais tolerante, normalizado depois no servidor. */
export const llmCardSchema = z.object({
  type: z.string().optional(),
  front: llmText(""),
  back: llmText(""),
  audioText: llmText().optional(),
});
export type LlmCard = z.infer<typeof llmCardSchema>;

export const studyPlanSchema = z.object({
  subject: z.string(),
  level: z.string(),
  /** Baralho existente escolhido pela IA (vazio quando nenhum serve). */
  deckName: z.string(),
  suggestedDeckName: z.string(),
  routingReason: z.string(),
  confidence: z.number().min(0).max(1),
  studyNote: z.string(),
  coverageSummary: z.string(),
  tags: z.array(z.string()),
  cards: z.array(cardSchema),
  /** Avisos para a interface (ex.: material dividido em partes, limite atingido). */
  warnings: z.array(z.string()),
  parts: z.number().int().min(1),
  /** Provedor e modelo que geraram (ex.: "DeepSeek · deepseek-flash"). */
  generator: z.string().default(""),
});
export type StudyPlan = z.infer<typeof studyPlanSchema>;
