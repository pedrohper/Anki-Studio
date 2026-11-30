import "server-only";
import { estimateCost } from "@/lib/llm/prices";
import { ApiError } from "../errors";
import type { UsageRecord } from "../usage";
import type { BillingRepository } from "./repository";

/**
 * Disjuntor diário: soma o gasto estimado das chaves do servidor (tokens ×
 * preço) por dia UTC. Passou de HOSTED_DAILY_SPEND_LIMIT_USD, a IA com
 * créditos pausa até virar o dia; quem usa a própria chave não é afetado.
 */

/** Preço conservador (US$/milhão de tokens) para modelo sem preço conhecido. */
const FALLBACK_PRICE = { input: 3, output: 15 };

export const utcDay = (now: Date) => now.toISOString().slice(0, 10);

export function usageMicroUsd(records: UsageRecord[]): number {
  let usd = 0;
  for (const { provider, model, input, output } of records) {
    usd +=
      estimateCost(provider, model, input, output) ??
      (input * FALLBACK_PRICE.input + output * FALLBACK_PRICE.output) / 1_000_000;
  }
  return Math.round(usd * 1_000_000);
}

export async function assertSpendBudget(repo: BillingRepository, limitUsd: number, now: Date): Promise<void> {
  const spent = await repo.spend(utcDay(now));
  if (spent >= limitUsd * 1_000_000) {
    console.warn("[hosted] teto diário de gasto atingido: IA com créditos pausada até 00:00 UTC");
    throw new ApiError(
      503,
      "A IA do plano Pro está pausada por hoje. Use a sua própria chave ou tente amanhã.",
      "hosted_paused",
    );
  }
}

export async function recordSpend(repo: BillingRepository, records: UsageRecord[], now: Date): Promise<void> {
  const microUsd = usageMicroUsd(records);
  if (microUsd > 0) await repo.addSpend(utcDay(now), microUsd);
}
