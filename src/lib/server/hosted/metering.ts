import "server-only";
import { randomUUID } from "node:crypto";
import { creditCost, type MeteredAction } from "@/lib/billing/credits";
import type { ModelRef } from "@/lib/llm/providers";
import { deadlineError, deadlineExpired } from "../deadline";
import { isHostedMode } from "../deployment";
import { ApiError } from "../errors";
import { guard } from "../guard";
import { type ResolvedLlm, resolveLlm, resolveServerLlm } from "../llm";
import { hasVisitorKey } from "../llm-key";
import { tooMany } from "../rate-limit";
import { currentUsage } from "../usage";
import { type HostedConfig, hostedUnavailable } from "./config";
import {
  ensureTrial,
  findFreeReview,
  recoverReservations,
  refundCredits,
  reserveCredits,
  settleCredits,
  syncSubscriptionCredits,
} from "./credits";
import type { ReviewProof } from "./repository";
import { assertHostedOrigin, hostedServices, requireVerifiedUser } from "./services";
import { assertSpendBudget, recordSpend } from "./spend";

function usesHostedCredits(request: Request) {
  return isHostedMode() && !hasVisitorKey(request);
}

/** IA com chave própria e modos anteriores mantêm o limite por IP. */
export async function guardAi(request: Request) {
  if (!usesHostedCredits(request)) await guard(request, "ai");
}

function pickHostedModel(ref: ModelRef | undefined, { models }: HostedConfig) {
  const match =
    ref &&
    models.find(
      ({ provider, model }) => provider === ref.provider && (!ref.model.trim() || model === ref.model.trim()),
    );
  const chosen = match || models[0];
  if (!chosen) throw hostedUnavailable();
  return chosen;
}

export async function runWithAiAccess<T>(
  request: Request,
  ref: ModelRef | undefined,
  action: MeteredAction,
  work: (llm: ResolvedLlm) => Promise<T>,
  proof: { review?: ReviewProof; generation?: (result: T) => ReviewProof } = {},
): Promise<T> {
  if (!usesHostedCredits(request)) return work(resolveLlm(request, ref));

  const services = await hostedServices();
  const { config, repo } = services;
  const user = await requireVerifiedUser(request, services);
  assertHostedOrigin(request, config);

  const now = services.now();
  const wait = await repo.acceptRate(`ai:${user.id}`, config.perUserPerMinute, config.perUserPerDay, now);
  if (wait) throw tooMany(wait);
  await assertSpendBudget(repo, config.dailySpendLimitUsd, now);

  const { provider, model } = pickHostedModel(ref, config);
  const apiKey = config.serverKeys[provider];
  if (!apiKey) throw hostedUnavailable();
  const llm = resolveServerLlm(request, provider, model, apiKey);
  const premium = config.premiumModels.has(`${provider}/${model}`);
  const requestId = randomUUID();

  const reserved = await repo.withUser(user.id, async (tx) => {
    await ensureTrial(tx, user);
    await syncSubscriptionCredits(tx, await tx.latestSubscription(), services.now());
    await recoverReservations(tx, services.now());
    const reviewOf = proof.review && (await findFreeReview(tx, proof.review, now));
    const amount = creditCost(action, { premium, followsGeneration: Boolean(reviewOf) });
    return reserveCredits(tx, { requestId, amount, reason: action, reviewOf });
  });
  if (reserved !== "reserved") {
    throw new ApiError(402, "Seus créditos acabaram. Use a sua própria chave ou assine o Pro.", "insufficient_credits");
  }

  const usageStart = currentUsage().length;
  let spendAttempted = false;
  try {
    if (deadlineExpired()) throw deadlineError();
    const result = await work(llm);
    spendAttempted = true;
    await recordSpend(repo, currentUsage().slice(usageStart), now);
    if (deadlineExpired()) throw deadlineError();
    await repo.withUser(user.id, async (tx) => {
      if (!(await settleCredits(tx, requestId, proof.generation?.(result)))) throw deadlineError();
    });
    return result;
  } catch (error) {
    await repo
      .withUser(user.id, (tx) => refundCredits(tx, requestId))
      .catch((refundError) =>
        console.error(
          "[hosted] falha ao devolver créditos:",
          refundError instanceof Error ? refundError.name : typeof refundError,
        ),
      );
    if (!spendAttempted) {
      await recordSpend(repo, currentUsage().slice(usageStart), now).catch((spendError) =>
        console.error(
          "[hosted] falha ao registrar gasto:",
          spendError instanceof Error ? spendError.name : typeof spendError,
        ),
      );
    }
    throw error;
  }
}
