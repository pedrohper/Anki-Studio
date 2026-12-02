"use client";

import { ExternalLinkIcon } from "lucide-react";
import { useT } from "@/components/app/common/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { PRICES_CHECKED_AT, PROVIDERS, type ProviderId } from "@/lib/llm/providers";
import { cn } from "@/lib/utils";

/** "$$" em destaque sobre "$$$" apagado; 0 vira "grátis". */
export function CostMeter({ tier, className }: { tier: 0 | 1 | 2 | 3; className?: string }) {
  const t = useT();
  if (tier === 0)
    return (
      <span className={cn("font-medium text-emerald-600 text-xs dark:text-emerald-400", className)}>{t("grátis")}</span>
    );
  return (
    <span className={cn("font-mono text-xs tracking-tight", className)} title={t("Custo {n} de 3", { n: tier })}>
      <span className="sr-only">{t("Custo {n} de 3", { n: tier })}</span>
      <span className="text-foreground" aria-hidden>
        {"$".repeat(tier)}
      </span>
      <span className="text-muted-foreground/40" aria-hidden>
        {"$".repeat(3 - tier)}
      </span>
    </span>
  );
}

/** Para que serve, quanto custa e se tem plano grátis. */
export function ProviderFacts({ provider }: { provider: ProviderId }) {
  const t = useT();
  const info = PROVIDERS[provider];
  return (
    <div className="grid gap-3 text-sm" data-testid="provider-facts">
      <div className="flex flex-wrap gap-1.5">
        {info.bestFor.map((item) => (
          <Badge key={item} variant="secondary">
            {t(item)}
          </Badge>
        ))}
      </div>
      <dl className="grid gap-2 sm:grid-cols-[7rem_1fr]">
        <dt className="text-muted-foreground">{t("Custo")}</dt>
        <dd>
          <span className="font-medium">{t(info.costPer100)}</span>
          {info.costTier > 0 && info.costPer100 !== "depende do modelo" && (
            <span className="text-muted-foreground"> {t("a cada 100 materiais")}</span>
          )}
        </dd>
        {info.freeTier && (
          <>
            <dt className="text-muted-foreground">{t("Grátis")}</dt>
            <dd>{t(info.freeTier)}</dd>
          </>
        )}
      </dl>
      {/* Preço por milhão de tokens não diz nada para quem estuda: fica atrás de "Detalhes". */}
      <details className="group text-xs">
        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
          {t("Detalhes de preço")}
        </summary>
        <div className="mt-2 grid gap-1.5">
          <span className="text-muted-foreground">{t(info.priceDetail)}</span>
          <p className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
            {t("Preços de {date}; podem mudar.", { date: t(PRICES_CHECKED_AT) })}
            <a
              className="inline-flex items-center gap-1 text-primary hover:underline"
              href={info.pricingUrl}
              target="_blank"
              rel="noreferrer"
            >
              {t("Ver preços oficiais")} <ExternalLinkIcon className="size-3" />
            </a>
          </p>
        </div>
      </details>
    </div>
  );
}
