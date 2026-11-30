"use client";

import { useLang, useT } from "@/components/app/common/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { BILLING_INTERVALS, type BillingInterval, CURRENCIES, type Currency, priceFor } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";
import { annualSavingsPercent, formatPrice } from "./format";

const optionClasses =
  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const selectionClasses = (selected: boolean) =>
  selected ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground";

export function PriceOptions({
  currency,
  interval,
  onCurrencyChange,
  onIntervalChange,
}: {
  currency: Currency;
  interval: BillingInterval;
  onCurrencyChange: (currency: Currency) => void;
  onIntervalChange: (interval: BillingInterval) => void;
}) {
  const t = useT();
  const savings = annualSavingsPercent("pro", currency);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <fieldset className="inline-flex rounded-lg border bg-muted/50 p-1">
        <legend className="sr-only">{t("Frequência de cobrança")}</legend>
        {BILLING_INTERVALS.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={interval === option}
            className={cn(optionClasses, selectionClasses(interval === option))}
            onClick={() => onIntervalChange(option)}
          >
            {option === "year" ? t("Anual") : t("Mensal")}
            {option === "year" && savings > 0 && (
              <Badge variant="secondary" className="bg-primary/10 text-primary">
                {t("Economize {pct}%", { pct: savings })}
              </Badge>
            )}
          </button>
        ))}
      </fieldset>

      <fieldset className="inline-flex rounded-lg border bg-muted/50 p-1">
        <legend className="sr-only">{t("Moeda")}</legend>
        {CURRENCIES.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={currency === option}
            className={cn(optionClasses, selectionClasses(currency === option))}
            onClick={() => onCurrencyChange(option)}
          >
            {option}
          </button>
        ))}
      </fieldset>
    </div>
  );
}

export function ProPrice({ currency, interval }: { currency: Currency; interval: BillingInterval }) {
  const t = useT();
  const lang = useLang();
  const price = priceFor("pro", currency, interval);
  if (!price) return null;

  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap items-baseline gap-1.5" aria-live="polite">
        <span className="font-semibold text-3xl tracking-tight tabular-nums" data-testid="pro-price">
          {formatPrice(price.amount, currency, lang)}
        </span>
        <span className="text-muted-foreground text-sm">{interval === "year" ? t("/ano") : t("/mês")}</span>
      </div>
      {interval === "year" && (
        <p className="text-muted-foreground text-sm">
          {t("Equivale a {monthly} por mês, com cobrança anual.", {
            monthly: formatPrice(Math.round(price.amount / 12), currency, lang),
          })}
        </p>
      )}
      <p className="text-muted-foreground text-xs">{t("Preço travado enquanto a assinatura estiver ativa.")}</p>
    </div>
  );
}
