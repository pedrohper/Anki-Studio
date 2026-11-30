"use client";

import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  FileClockIcon,
  Loader2Icon,
  RefreshCwIcon,
  Trash2Icon,
} from "lucide-react";
import { useLang, useT } from "@/components/app/common/i18n-provider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { DraftLoadState, DraftSyncStatus } from "@/hooks/use-review-drafts";
import type { ReviewState } from "@/lib/review";
import type { ReviewDraft } from "@/lib/schemas/review-draft";

function formatUpdatedAt(iso: string, lang: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(lang, { dateStyle: "short", timeStyle: "short" });
}

export function ReviewDraftControls({
  review,
  recoverableDraft,
  loadState,
  syncStatus,
  hasPendingHistory,
  onRetryLoad,
  onResume,
  onDiscard,
  onRetrySync,
}: {
  review: ReviewState | undefined;
  recoverableDraft: ReviewDraft | undefined;
  loadState: DraftLoadState;
  syncStatus: DraftSyncStatus;
  hasPendingHistory: boolean;
  onRetryLoad: () => void;
  onResume: () => void;
  onDiscard: () => void;
  onRetrySync: () => void;
}) {
  const t = useT();
  const lang = useLang();
  if (!review && loadState.status === "loading") {
    return (
      <output
        aria-live="polite"
        data-testid="review-draft-loading"
        className="flex items-center gap-2 rounded-xl border bg-card px-4 py-3 text-muted-foreground text-sm"
      >
        <Loader2Icon className="size-4 shrink-0 animate-spin" aria-hidden />
        <span>{t("Verificando rascunho salvo…")}</span>
      </output>
    );
  }

  if (!review && loadState.status === "error") {
    return (
      <Alert variant="destructive" data-testid="review-draft-load-error">
        <AlertTriangleIcon />
        <AlertTitle>{t("Não consegui carregar o rascunho desta aba")}</AlertTitle>
        <AlertDescription className="grid gap-3">
          <span>
            {t(loadState.message)}{" "}
            {t("A geração de novos cards fica bloqueada até confirmar se existe uma revisão pendente.")}
          </span>
          <div>
            <Button size="sm" variant="outline" onClick={onRetryLoad} data-testid="retry-load-draft">
              <RefreshCwIcon /> {t("Tentar novamente")}
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    );
  }

  if (!review && recoverableDraft) {
    const totalCards = recoverableDraft.review.items.length;
    const pendingCards = recoverableDraft.review.items.filter(
      (item) => item.included && item.status !== "sent" && item.status !== "duplicate",
    ).length;
    const formattedDate = formatUpdatedAt(recoverableDraft.updatedAt, lang);
    const isDeleting = syncStatus.state === "deleting";

    return (
      <section
        aria-label={t("Rascunho de revisão disponível")}
        data-testid="review-draft-prompt"
        className="grid gap-3 rounded-xl border bg-card p-4 text-sm"
      >
        <div className="flex items-start gap-3">
          <FileClockIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
          <div className="grid min-w-0 flex-1 gap-1">
            <p className="font-medium">{t("Há uma revisão não concluída nesta aba")}</p>
            <p className="text-muted-foreground">
              <span className="font-medium text-foreground">
                {recoverableDraft.review.plan.subject || t("Plano gerado")}
              </span>
              {" · "}
              {t("{total} card(s) ({pending} pendente(s) de envio)", { total: totalCards, pending: pendingCards })}
              {formattedDate && ` · ${t("atualizado em {date}", { date: formattedDate })}`}
            </p>
            {hasPendingHistory && (
              <p className="text-amber-700 text-xs dark:text-amber-400" data-testid="draft-pending-history-warning">
                {t(
                  "Há entregas com registro pendente no histórico. Continue a revisão para salvar o histórico antes de descartar.",
                )}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={onResume} disabled={isDeleting} data-testid="resume-review-draft">
            {t("Continuar revisão")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={onDiscard}
            disabled={isDeleting || hasPendingHistory}
            title={hasPendingHistory ? t("Salve o histórico pendente antes de descartar o rascunho") : undefined}
            data-testid="discard-review-draft"
          >
            {isDeleting ? <Loader2Icon className="animate-spin" /> : <Trash2Icon />}
            {t("Descartar rascunho")}
          </Button>
        </div>
      </section>
    );
  }

  if (!review) {
    if (syncStatus.state === "deleting") {
      return (
        <output
          aria-live="polite"
          data-testid="review-draft-status"
          className="flex items-center gap-2 rounded-xl border bg-card px-4 py-3 text-muted-foreground text-sm"
        >
          <Loader2Icon className="size-4 shrink-0 animate-spin" aria-hidden />
          <span>{t("Descartando rascunho…")}</span>
        </output>
      );
    }
    if (syncStatus.state === "error" && syncStatus.operation === "delete") {
      return (
        <Alert variant="destructive" data-testid="review-draft-sync-error">
          <AlertTriangleIcon />
          <AlertTitle>{t("Não consegui descartar o rascunho")}</AlertTitle>
          <AlertDescription className="grid gap-3">
            <span>{t(syncStatus.message)}</span>
            <div>
              <Button size="sm" variant="outline" onClick={onRetrySync} data-testid="retry-discard-draft">
                <RefreshCwIcon /> {t("Tentar descartar novamente")}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      );
    }
    return null;
  }

  return (
    <div className="grid gap-2" data-testid="review-draft-bar">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-3.5 py-2 text-xs">
        <output aria-live="polite" data-testid="review-draft-status" className="flex items-center gap-1.5">
          {syncStatus.state === "saving" && (
            <>
              <Loader2Icon className="size-3.5 shrink-0 animate-spin text-muted-foreground" aria-hidden />
              <span className="text-muted-foreground">{t("Salvando rascunho…")}</span>
            </>
          )}
          {syncStatus.state === "saved" && (
            <>
              <CheckCircle2Icon className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
              <span className="text-muted-foreground">{t("Rascunho salvo")}</span>
            </>
          )}
          {syncStatus.state === "deleting" && (
            <>
              <Loader2Icon className="size-3.5 shrink-0 animate-spin text-muted-foreground" aria-hidden />
              <span className="text-muted-foreground">{t("Descartando rascunho…")}</span>
            </>
          )}
          {syncStatus.state === "idle" && <span className="text-muted-foreground">{t("Revisão em rascunho")}</span>}
          {syncStatus.state === "error" && (
            <span className="font-medium text-destructive">{t("Falha ao salvar rascunho")}</span>
          )}
        </output>
      </div>

      {syncStatus.state === "error" && syncStatus.operation === "save" && (
        <Alert variant="destructive" data-testid="review-draft-sync-error">
          <AlertTriangleIcon />
          <AlertTitle>{t("Não consegui salvar o rascunho")}</AlertTitle>
          <AlertDescription className="grid gap-2">
            <span>{t(syncStatus.message)}</span>
            <div>
              <Button size="sm" variant="outline" onClick={onRetrySync} data-testid="retry-save-draft">
                <RefreshCwIcon /> {t("Tentar salvar rascunho")}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
