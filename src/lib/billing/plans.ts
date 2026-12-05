/**
 * Catálogo do plano pago hospedado (modo `hosted`). Fonte única de preços e
 * créditos: a página de preços, o checkout e a cobrança de créditos leem daqui.
 * Valores de lançamento ("fundador"): quem assina mantém o preço enquanto a
 * assinatura estiver ativa. Ver docs/research/pricing.md.
 *
 * 1 crédito = 1 material (até 18.000 caracteres) gerado e revisado.
 */

export const PLAN_IDS = ["free", "pro"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const BILLING_INTERVALS = ["month", "year"] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

export const CURRENCIES = ["USD", "BRL"] as const;
export type Currency = (typeof CURRENCIES)[number];

export interface PlanPrice {
  /** Valor em centavos (100 = US$ 1,00 ou R$ 1,00). */
  amount: number;
  currency: Currency;
  interval: BillingInterval;
}

export interface Plan {
  id: PlanId;
  /** Créditos que entram a cada mês (no plano anual também é por mês). */
  monthlyCredits: number;
  /** Créditos únicos ao criar a conta (teste grátis). */
  trialCredits: number;
  prices: PlanPrice[];
}

export const PLANS: Record<PlanId, Plan> = {
  free: { id: "free", monthlyCredits: 0, trialCredits: 30, prices: [] },
  pro: {
    id: "pro",
    monthlyCredits: 120,
    trialCredits: 0,
    prices: [
      { amount: 399, currency: "USD", interval: "month" },
      { amount: 2_900, currency: "USD", interval: "year" },
      { amount: 1_490, currency: "BRL", interval: "month" },
      { amount: 11_900, currency: "BRL", interval: "year" },
    ],
  },
};

/** Custo em créditos por ação. Modelos premium custam o dobro. */
export const CREDIT_COST = {
  generate: 1,
  generatePremium: 2,
  weakSpots: 1,
  /** Roteamento, prompt da aba e sugestões de melhoria: grátis, mas com limite de uso. */
  free: 0,
} as const;

export function priceFor(plan: PlanId, currency: Currency, interval: BillingInterval): PlanPrice | undefined {
  return PLANS[plan].prices.find((price) => price.currency === currency && price.interval === interval);
}

/** BRL para quem está no Brasil; USD para o resto do mundo. */
export function currencyForCountry(country: string | null | undefined): Currency {
  return country?.toUpperCase() === "BR" ? "BRL" : "USD";
}
