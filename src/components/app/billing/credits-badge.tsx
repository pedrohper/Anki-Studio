"use client";

import { SparklesIcon } from "lucide-react";
import { useLang, useT } from "@/components/app/common/i18n-provider";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { AccountStatus } from "@/lib/schemas/billing";
import { cn } from "@/lib/utils";
import { formatShortDate } from "./format";

interface CreditsBadgeProps {
  credits: AccountStatus["credits"];
  onClick?: () => void;
  className?: string;
}

export function CreditsBadge({
  credits: { balance, monthlyAllowance, renewsAt },
  onClick,
  className,
}: CreditsBadgeProps) {
  const t = useT();
  const lang = useLang();

  const isEmpty = balance === 0;
  const isLow = !isEmpty && (monthlyAllowance > 0 ? balance / monthlyAllowance <= 0.2 : balance <= 5);
  const formattedBalance = balance.toLocaleString(lang);
  const label = balance === 1 ? t("{n} crédito", { n: formattedBalance }) : t("{n} créditos", { n: formattedBalance });

  const tone = isEmpty
    ? "border-destructive/40 bg-destructive/10 text-destructive"
    : isLow
      ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
      : "border-border bg-background text-foreground dark:border-input dark:bg-input/30";

  const detail =
    monthlyAllowance > 0 && balance <= monthlyAllowance
      ? renewsAt
        ? t("{balance} de {total} materiais restantes · renova em {date}", {
            balance: formattedBalance,
            total: monthlyAllowance.toLocaleString(lang),
            date: formatShortDate(renewsAt, lang),
          })
        : t("{balance} de {total} materiais restantes neste mês", {
            balance: formattedBalance,
            total: monthlyAllowance.toLocaleString(lang),
          })
      : t("{balance} materiais restantes. 1 crédito = 1 material gerado e revisado.", {
          balance: formattedBalance,
        });

  const pillClasses = cn(
    "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 font-medium text-xs transition-colors",
    tone,
    onClick &&
      "cursor-pointer hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
    className,
  );

  const content = (
    <>
      <SparklesIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
      <span className="tabular-nums">{label}</span>
    </>
  );

  if (!onClick) {
    return (
      <span className={pillClasses} title={detail}>
        {content}
      </span>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            onClick={onClick}
            className={pillClasses}
            aria-label={t("{label} — ver plano e créditos", { label })}
          />
        }
      >
        {content}
      </TooltipTrigger>
      <TooltipContent>{detail}</TooltipContent>
    </Tooltip>
  );
}
