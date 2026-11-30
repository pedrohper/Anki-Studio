import { type Currency, type PlanId, priceFor } from "@/lib/billing/plans";

/** Formata um valor em centavos com Intl.NumberFormat no idioma atual da interface. */
export function formatPrice(amountCents: number, currency: Currency, lang: string): string {
  const isWhole = Number.isInteger(amountCents) && amountCents % 100 === 0;
  return new Intl.NumberFormat(lang, {
    style: "currency",
    currency,
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amountCents / 100);
}

/** Calcula o desconto percentual do plano anual em relação a 12 meses do mensal. */
export function annualSavingsPercent(plan: PlanId, currency: Currency): number {
  const monthly = priceFor(plan, currency, "month");
  const yearly = priceFor(plan, currency, "year");
  if (!monthly || !yearly || monthly.amount <= 0) return 0;
  return Math.max(0, Math.round((1 - yearly.amount / (monthly.amount * 12)) * 100));
}

/** Formata uma data ISO 8601 (ex.: renovação da assinatura) no idioma da interface. */
export function formatShortDate(iso: string, lang: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(date);
}
