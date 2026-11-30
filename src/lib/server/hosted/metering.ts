import "server-only";
import { randomUUID } from "node:crypto";
import { creditCost, type MeteredAction } from "@/lib/billing/credits";
import type { ModelRef } from "@/lib/llm/providers";
import { isHostedMode } from "../deployment";
import { ApiError } from "../errors";
import { hasVisitorKey, type ResolvedLlm, resolveLlm, resolveServerLlm } from "../llm";
import { enforceKeyedLimits } from "../rate-limit";
import { currentUsage } from "../usage";
import type { HostedConfig, HostedModel } from "./config";
import {
  claimFreeReview,
  ensureSubscriptionGrant,
  ensureTrial,
  refundCredits,
  reserveCredits,
  settleCredits,
} from "./credits";
import { assertSpendBudget, recordSpend } from "./spend";
import { assertHostedOrigin, authRequired, hostedServices } from "./services";

/**
 * Porta das rotas de IA. Fora do hosted, ou com a chave do visitante
 * (x-llm-key), é exatamente o caminho de antes (resolveLlm) e nada é cobrado.
 *
 * No hosted sem chave: sessão (401 auth_required) → limite por conta (429) →
 * disjuntor diário (503 hosted_paused) → créditos (402 insufficient_credits).
 * Reserva antes de chamar a IA, fecha quando ela responde e devolve se falhar.
 * Uma chamada anônima nunca chega a uma chave do servidor.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const insufficient = () =>
  new ApiError(402, "Seus créditos acabaram. Assine o Pro para continuar gerando.", "insufficient_credits");

/** Só modelos da lista permitida usam a chave do servidor; fora dela vale o padrão do hosted. */
export function pickHostedModel(ref: ModelRef | undefined, config: HostedConfig): HostedModel {
  const allowed = config.models;
  if (ref) {
    const match = allowed.find(
      (entry) => entry.provider === ref.provider && (ref.model.trim() === "" || entry.model === ref.model.trim()),
    );
    if (match) return match;
  }
  return allowed[0]!;
}

export async function runWithAiAccess<T>(
  request: Request,
  ref: ModelRef | undefined,
  action: MeteredAction,
  work: (llm: ResolvedLlm) => Promise<T>,
): Promise<T> {
  if (!isHostedMode() || hasVisitorKey(request)) return work(resolveLlm(request, ref));

  const services = await hostedServices();
  const { config, repo } = services;
  assertHostedOrigin(request, config);
  const user = await services.getSessionUser(request);
  if (!user) throw authRequired();

  const now = services.now();
  await enforceKeyedLimits(
    [
      { key: `hosted:user:${user.id}:minute`, limit: config.perUserPerMinute, windowMs: 60_000 },
      { key: `hosted:user:${user.id}:day`, limit: config.perUserPerDay, windowMs: DAY_MS },
    ],
    now.getTime(),
  );
  await assertSpendBudget(repo, config.dailySpendLimitUsd, now);

  const chosen = pickHostedModel(ref, config);
  const apiKey = config.serverKeys[chosen.provider];
  if (!apiKey) throw new ApiError(503, "O plano Pro está indisponível no momento.", "hosted_unavailable");
  const llm = resolveServerLlm(request, chosen.provider, chosen.model, apiKey);
  const premium = config.premiumModels.has(`${chosen.provider}/${chosen.model}`);

  // Créditos que já deveriam estar lá (teste grátis, recarga do mês).
  await ensureTrial(repo, user);
  await ensureSubscriptionGrant(repo, await repo.latestSubscription(user.id), now);

  const requestId = randomUUID();
  const followsGeneration =
    action === "review" && (await claimFreeReview(repo, { userId: user.id, requestId, now }));
  const cost = creditCost(action, { premium, followsGeneration });
  const reason = action === "generate" && premium ? "generatePremium" : action;

  if (cost > 0) {
    const reserved = await reserveCredits(repo, { userId: user.id, requestId, amount: cost, reason });
    if (reserved !== "reserved") throw insufficient();
  } else if (!followsGeneration && (await repo.balance(user.id)) <= 0) {
    // Ações grátis (roteamento, prompt da aba…) também exigem conta com créditos.
    throw insufficient();
  }

  const usedBefore = currentUsage().length;
  try {
    const result = await work(llm);
    if (cost > 0) await settleCredits(repo, { userId: user.id, requestId, reason });
    return result;
  } catch (error) {
    if (cost > 0) {
      await refundCredits(repo, { userId: user.id, requestId, amount: cost, reason: "refund" }).catch((refundError) =>
        console.error(
          "[hosted] falha ao devolver créditos:",
          refundError instanceof Error ? refundError.name : typeof refundError,
        ),
      );
    }
    throw error;
  } finally {
    await recordSpend(repo, currentUsage().slice(usedBefore), services.now()).catch((spendError) =>
      console.error(
        "[hosted] falha ao somar o gasto do dia:",
        spendError instanceof Error ? spendError.name : typeof spendError,
      ),
    );
  }
}
