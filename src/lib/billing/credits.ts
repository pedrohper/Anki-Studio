import { CREDIT_COST, PLANS } from "./plans";

/**
 * Regras puras dos créditos do plano hosted (sem banco nem rede), usadas pelo
 * servidor e pelos testes. Ver plans.ts para os valores.
 */

/** Ações de IA que passam pela cobrança de créditos no modo hosted. */
export const METERED_ACTIONS = [
  "generate",
  "review",
  "weakSpots",
  "route",
  "deckAnalysis",
  "tabPrompt",
  "refine",
] as const;
export type MeteredAction = (typeof METERED_ACTIONS)[number];

/**
 * Custo em créditos de uma ação. A revisão logo depois de uma geração é grátis
 * (a geração já cobrou o material); a revisão avulsa custa como uma geração.
 * Roteamento, análise de baralho, prompt da aba e sugestões são grátis (só limite de uso).
 */
export function creditCost(action: MeteredAction, { premium = false, followsGeneration = false } = {}): number {
  switch (action) {
    case "generate":
      return premium ? CREDIT_COST.generatePremium : CREDIT_COST.generate;
    case "review":
      if (followsGeneration) return CREDIT_COST.free;
      return premium ? CREDIT_COST.generatePremium : CREDIT_COST.generate;
    case "weakSpots":
      return CREDIT_COST.weakSpots;
    default:
      return CREDIT_COST.free;
  }
}

/** Soma meses em UTC, prendendo o dia no fim do mês (31/jan + 1 mês = 28 ou 29/fev). */
export function addMonthsUtc(date: Date, months: number): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const result = new Date(date);
  result.setUTCFullYear(year, month, Math.min(date.getUTCDate(), lastDay));
  return result;
}

/**
 * Início do "mês de créditos" em que `now` cai, contando a partir do início do
 * período de cobrança. No plano mensal é o próprio período; no anual, cada mês
 * do ano recebe a sua recarga. Antes do início, devolve o próprio início.
 */
export function creditMonthStart(anchor: Date, now: Date): Date {
  if (now.getTime() <= anchor.getTime()) return new Date(anchor);
  let months = (now.getUTCFullYear() - anchor.getUTCFullYear()) * 12 + (now.getUTCMonth() - anchor.getUTCMonth());
  while (months > 0 && addMonthsUtc(anchor, months).getTime() > now.getTime()) months--;
  return addMonthsUtc(anchor, months);
}

/** Próxima recarga depois de `now` (nunca depois do fim do período, se houver). */
export function nextCreditRefill(anchor: Date, now: Date, periodEnd: Date | null): Date {
  const current = creditMonthStart(anchor, now);
  const next = now.getTime() < anchor.getTime() ? anchor : addMonthsUtc(anchor, monthsBetween(anchor, current) + 1);
  return periodEnd && periodEnd.getTime() < next.getTime() ? periodEnd : next;
}

function monthsBetween(anchor: Date, start: Date): number {
  return (start.getUTCFullYear() - anchor.getUTCFullYear()) * 12 + (start.getUTCMonth() - anchor.getUTCMonth());
}

/** Quanto da sobra expira na nova recarga: só o que veio da mensalidade anterior (sem acumular). */
export function expiringLeftover(balance: number, previousGrant: number | null): number {
  if (!previousGrant || balance <= 0) return 0;
  return Math.min(balance, previousGrant);
}

export const PRO_MONTHLY_CREDITS = PLANS.pro.monthlyCredits;
export const TRIAL_CREDITS = PLANS.free.trialCredits;

/**
 * Domínios de e-mail descartável mais comuns: não ganham o teste grátis (a
 * conta funciona, mas precisa assinar). Lista curta de propósito; o resto
 * fica com o limite por conta e o disjuntor diário.
 */
const DISPOSABLE_DOMAINS = new Set([
  "10minutemail.com",
  "dispostable.com",
  "emailondeck.com",
  "fakeinbox.com",
  "getnada.com",
  "guerrillamail.com",
  "maildrop.cc",
  "mailinator.com",
  "mailnesia.com",
  "mintemail.com",
  "mohmal.com",
  "sharklasers.com",
  "temp-mail.org",
  "tempmail.com",
  "tempmailo.com",
  "throwawaymail.com",
  "trashmail.com",
  "yopmail.com",
]);

export function isDisposableEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split("@").at(-1) ?? "";
  return DISPOSABLE_DOMAINS.has(domain);
}
