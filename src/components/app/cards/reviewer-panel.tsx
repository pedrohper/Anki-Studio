"use client";

import { AlertTriangleIcon, Loader2Icon, RefreshCwIcon, ShieldCheckIcon } from "lucide-react";
import { useT } from "@/components/app/common/i18n-provider";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { applySuggestion, countReviews, type ReviewState } from "@/lib/review";

/** Situação da revisão feita pelo segundo modelo, no topo do plano. */
export function ReviewerPanel({
  review,
  onChange,
  onRunReview,
}: {
  review: ReviewState;
  onChange: (updater: (review: ReviewState) => ReviewState) => void;
  onRunReview?: () => void;
}) {
  const t = useT();
  const reviewer = review.reviewer;
  if (!reviewer) return null;

  if (reviewer.status === "running") {
    return (
      <Alert data-testid="reviewer-panel">
        <Loader2Icon className="animate-spin" />
        <AlertTitle>{t("Revisando com {model}…", { model: reviewer.label })}</AlertTitle>
        <AlertDescription>
          {t("Um segundo modelo está conferindo cada card. Você já pode ir olhando a lista.")}
        </AlertDescription>
      </Alert>
    );
  }

  if (reviewer.status === "error") {
    return (
      <Alert variant="destructive" data-testid="reviewer-panel">
        <AlertTriangleIcon />
        <AlertTitle>{t("A revisão não rodou")}</AlertTitle>
        <AlertDescription>{reviewer.error ? t(reviewer.error) : null}</AlertDescription>
        {onRunReview && (
          <AlertAction>
            <Button size="sm" variant="outline" onClick={onRunReview}>
              {t("Tentar de novo")}
            </Button>
          </AlertAction>
        )}
      </Alert>
    );
  }

  const counts = countReviews(review.items);
  const fixable = review.items.filter(
    (item) => item.review?.verdict === "fix" && item.review.suggestion && !item.reviewResolved,
  );

  return (
    <Alert className="border-emerald-500/30 bg-emerald-500/5" data-testid="reviewer-panel">
      <ShieldCheckIcon className="text-emerald-600 dark:text-emerald-400" />
      <AlertTitle>{t("Revisado por {model}", { model: reviewer.label })}</AlertTitle>
      <AlertDescription className="grid gap-1">
        <span>
          {counts.ok === 1 ? t("1 card aprovado") : t("{n} cards aprovados", { n: counts.ok })}
          {counts.fix > 0 && ` · ${t("{n} com sugestão de ajuste", { n: counts.fix })}`}
          {counts.remove > 0 && ` · ${t("{n} para descartar", { n: counts.remove })}`}
          {counts.pending === 0 && counts.ok > 0 && ` · ${t("nada pendente")}`}
        </span>
        {reviewer.summary && <span className="text-muted-foreground">{reviewer.summary}</span>}
      </AlertDescription>
      <AlertAction className="flex flex-wrap gap-2">
        {fixable.length > 1 && (
          <Button
            size="sm"
            onClick={() =>
              onChange((current) => ({
                ...current,
                items: current.items.map((item) =>
                  item.review?.verdict === "fix" && item.review.suggestion && !item.reviewResolved
                    ? applySuggestion(item)
                    : item,
                ),
              }))
            }
          >
            {t("Aplicar as {n} correções", { n: fixable.length })}
          </Button>
        )}
        {onRunReview && (
          <Button size="sm" variant="ghost" onClick={onRunReview}>
            <RefreshCwIcon /> {t("Revisar de novo")}
          </Button>
        )}
      </AlertAction>
    </Alert>
  );
}
