"use client";

import { useMutation } from "@tanstack/react-query";
import {
  CopyIcon,
  EyeIcon,
  FileDownIcon,
  MoreHorizontalIcon,
  PencilIcon,
  ScrollTextIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocale, useT } from "@/components/app/common/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { TabDraftSnapshot } from "@/hooks/use-review-drafts";
import {
  useAnkiClient,
  useAnkiStatus,
  useContexts,
  useDeleteTab,
  useEffectiveModels,
  useHasAiAccess,
  useProviderAccess,
  useSaveTab,
} from "@/hooks/use-studio";
import { existingFronts } from "@/lib/client/anki-connect";
import { api } from "@/lib/client/api";
import { exportTab } from "@/lib/client/backup";
import * as db from "@/lib/client/db";
import { downloadJson, slugify } from "@/lib/client/files";
import { getSettings, useSettings } from "@/lib/client/settings";
import { toast } from "@/lib/client/toast";
import { describeModel, PROVIDERS } from "@/lib/llm/providers";
import { applyReviewResponse, createReview, type ReviewState } from "@/lib/review";
import { CARD_TYPE_LABELS, FEATURE_LABELS, type Tab, type TabFeatures } from "@/lib/schemas/tab";
import { findRelevantContext, fingerprint } from "@/lib/shared/context-search";
import { belongsTo } from "@/lib/shared/decks";
import { createId, nowIso } from "@/lib/shared/id";
import { buildSampleReview, sampleContent, sampleKindFor } from "@/lib/shared/sample-plan";
import { generationMaterialError } from "@/lib/shared/text";
import { duplicateTab } from "@/lib/tab-utils";
import { cn } from "@/lib/utils";
import { type GenerationDraft, MaterialInput } from "../cards/material-input";
import { PlanReview } from "../cards/plan-review";
import { ReviewDraftControls } from "../cards/review-draft-controls";
import { InlineKeyCard } from "../llm/key-quickstart";
import { PromptDialog } from "./prompt-dialog";
import { RefineBanner } from "./refine-banner";
import { TabEditorDialog } from "./tab-editor-dialog";

function sample<T>(items: T[], size: number): T[] {
  if (items.length <= size) return items;
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
  }
  return copy.slice(0, size);
}

export interface AutoDraft {
  draft: GenerationDraft;
  status: "queued" | "running" | "failed" | "paused";
}

export function TabWorkspace({
  tab,
  draftSnapshot,
  onReviewChange,
  onRetryLoadDraft,
  onResumeDraft,
  onDiscardDraft,
  onRetrySyncDraft,
  onPrepareTabRemoval,
  onFinalizeTabRemoval,
  onTabCreated,
  autoDraft,
  onAutoDraftStatus,
  showSample = false,
  returningVisit = false,
  onDismissSample,
  onImportSampleDecks,
}: {
  tab: Tab;
  draftSnapshot: TabDraftSnapshot;
  onReviewChange: (updater: (review: ReviewState | undefined) => ReviewState | undefined) => void;
  onRetryLoadDraft: () => void;
  onResumeDraft: () => void;
  onDiscardDraft: () => void;
  onRetrySyncDraft: () => void;
  onPrepareTabRemoval: () => Promise<void>;
  onFinalizeTabRemoval: () => void;
  onTabCreated: (tab: Tab) => void;
  /** Material enviado de outra tela (Início ou Pontos fracos) para gerar assim que a aba abrir. */
  autoDraft?: AutoDraft;
  onAutoDraftStatus: (draft: GenerationDraft, status: AutoDraft["status"] | "done") => void;
  /** Abre com a revisão de exemplo (estática), para explorar antes de configurar a IA. */
  showSample?: boolean;
  returningVisit?: boolean;
  onDismissSample?: () => void;
  onImportSampleDecks?: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const { hadAiKey } = useSettings();
  const hasAi = useHasAiAccess(tab);
  const sampleKind = sampleKindFor(tab);
  /** Revisão de exemplo: vive só na memória desta tela, não vira rascunho nem vai para o Anki. */
  const [sampleReview, setSampleReview] = useState<ReviewState | null>(() =>
    showSample ? buildSampleReview(locale, sampleKind, tab.deckName) : null,
  );
  useEffect(() => {
    setSampleReview(showSample ? buildSampleReview(locale, sampleKind, tab.deckName) : null);
  }, [locale, sampleKind, showSample, tab.deckName]);
  /** Material que a pessoa mandou gerar sem ter chave: espera a chave e gera em seguida. */
  const [waitingKey, setWaitingKey] = useState<{ draft: GenerationDraft; automatic: boolean } | null>(null);
  const materialSection = useRef<HTMLFieldSetElement>(null);
  const { review, recoverableDraft, loadState, syncStatus, hasPendingHistory, generationBlocked, hasUnsentReview } =
    draftSnapshot;
  /** Gerar de novo substitui a revisão aberta: com cards ainda não enviados, pede confirmação. */
  const confirmReplaceReview = () =>
    !hasUnsentReview ||
    window.confirm(
      t("Gerar de novo substitui a revisão aberta, e os cards que ainda não foram enviados serão perdidos. Continuar?"),
    );
  const [editing, setEditing] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const { data: anki } = useAnkiStatus();
  const { data: contexts = [], refetch: refetchContexts } = useContexts(tab.id);
  const saveTab = useSaveTab();
  const deleteTab = useDeleteTab();
  const { generator, reviewer } = useEffectiveModels(tab);
  const { client: ankiClient } = useAnkiClient();
  const hasAccess = useProviderAccess();
  const startedDraft = useRef<GenerationDraft | undefined>(undefined);

  /** Segundo modelo confere os cards ainda não enviados e sugere correções. */
  const runReview = useMutation({
    mutationFn: async (current: ReviewState) => {
      if (!reviewer) throw new Error(t("Nenhum revisor configurado."));
      if (!hasAccess(reviewer.provider)) {
        throw new Error(
          t("Configure a chave de {name} para o revisor funcionar.", { name: PROVIDERS[reviewer.provider].name }),
        );
      }
      const cards = current.items
        .filter((item) => item.status === "pending")
        .map(({ card }) => ({ id: card.id, type: card.type, front: card.front, back: card.back }));
      return api.review({ tab, mode: current.mode, material: current.material, cards, llm: reviewer });
    },
    onMutate: (submitted) =>
      onReviewChange((current) =>
        current?.plan === submitted.plan && reviewer
          ? { ...current, reviewer: { status: "running", label: describeModel(reviewer) } }
          : current,
      ),
    onSuccess: (response, submitted) =>
      onReviewChange((current) =>
        current?.plan === submitted.plan ? applyReviewResponse(current, response) : current,
      ),
    onError: (error, submitted) =>
      onReviewChange((current) =>
        current?.plan === submitted.plan
          ? {
              ...current,
              reviewer: {
                status: "error",
                label: reviewer ? describeModel(reviewer) : (current.reviewer?.label ?? ""),
                error: error.message,
              },
            }
          : current,
      ),
  });

  const generate = useMutation({
    mutationFn: async ({ draft }: { draft: GenerationDraft; automatic?: boolean }) => {
      if (draft.mode === "material") {
        const error = generationMaterialError(draft.material);
        if (error) throw new Error(error);
      }
      const materialFingerprint = draft.material ? await fingerprint(draft.material) : "";
      const referenceContext =
        draft.mode === "material"
          ? findRelevantContext(draft.material, contexts, { excludeFingerprint: materialFingerprint })
          : "";
      const knownWords = tab.features.knownVocabulary ? sample(await db.getKnownWords(), 300) : [];
      // A IA olha o que já existe no baralho para não repetir e cobrir lacunas.
      const existingCards = anki?.connected ? await existingFronts(ankiClient, tab.deckName, 150).catch(() => []) : [];
      const plan = await api.generate({
        tab,
        mode: draft.mode,
        material: draft.material,
        words: draft.words,
        sourceLabel: draft.sourceLabel,
        availableDecks: anki?.decks ?? [],
        referenceContext,
        knownWords,
        llm: generator,
        existingCards,
        purpose: draft.purpose ?? "study",
      });
      return { plan, materialFingerprint };
    },
    onMutate: ({ draft, automatic }) => {
      if (automatic) onAutoDraftStatus(draft, "running");
    },
    onSuccess: ({ plan, materialFingerprint }, { draft, automatic }) => {
      const fallbackDeck = anki?.decks.includes(tab.deckName) || !anki?.connected ? tab.deckName : "";
      const created = createReview(plan, {
        sourceLabel: draft.sourceLabel,
        mode: draft.mode,
        words: draft.words,
        fallbackDeck,
        material: draft.material,
      });
      onReviewChange((previous) => ({ ...created, pendingDeliveries: previous?.pendingDeliveries ?? [] }));
      if (automatic) onAutoDraftStatus(draft, "done");
      onDismissSample?.();
      if (reviewer && created.items.length > 0) runReview.mutate(created);
      toast.success(t("{n} cards prontos para revisar.", { n: plan.cards.length }));
      if (draft.mode === "material" && getSettings().saveContext && draft.material.length >= 80) {
        void db
          .addContext({
            id: createId(),
            tabId: tab.id,
            title: draft.sourceLabel,
            content: draft.material,
            fingerprint: materialFingerprint,
            createdAt: nowIso(),
          })
          .then(() => refetchContexts())
          .catch(() => toast.warning("Os cards estão prontos. Não consegui salvar o material na biblioteca."));
      }
      requestAnimationFrame(() =>
        document.getElementById("review")?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
    },
    onError: (error, { draft, automatic }) => {
      if (automatic) onAutoDraftStatus(draft, "failed");
      toast.error(error.message);
    },
  });

  // Material que veio da tela Início ou de Pontos fracos: gera só quando a leitura do rascunho liberar a aba.
  const { mutate: startGeneration, isPending: generationPending } = generate;
  useEffect(() => {
    if (
      generationBlocked ||
      autoDraft?.status !== "queued" ||
      generationPending ||
      startedDraft.current === autoDraft.draft
    ) {
      return;
    }
    // Revisão aberta com cards não enviados: o material espera um clique para não apagar o trabalho.
    if (hasUnsentReview || !hasAi) {
      onAutoDraftStatus(autoDraft.draft, "paused");
      return;
    }
    startedDraft.current = autoDraft.draft;
    startGeneration({ draft: autoDraft.draft, automatic: true });
  }, [autoDraft, generationBlocked, generationPending, startGeneration, hasUnsentReview, onAutoDraftStatus, hasAi]);

  const isGenerating = generationPending || autoDraft?.status === "running";

  /** "Gerar" pela pessoa: sem chave de IA, pede a chave ali mesmo e gera assim que ela for validada. */
  const requestGeneration = (draft: GenerationDraft, automatic = false) => {
    if (generationBlocked || !confirmReplaceReview()) return;
    if (!hasAi) {
      setWaitingKey({ draft, automatic });
      requestAnimationFrame(() => {
        const card = document.getElementById("inline-key");
        card?.querySelector("input")?.focus({ preventScroll: true });
        card?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      return;
    }
    startGeneration({ draft, automatic });
  };

  useEffect(() => {
    if (!hasAi || !waitingKey || generationBlocked || isGenerating) return;
    setWaitingKey(null);
    startGeneration(waitingKey);
  }, [hasAi, waitingKey, generationBlocked, isGenerating, startGeneration]);
  const returningWithoutKey = !hasAi && !showSample && (returningVisit || hadAiKey);
  const keyCard = (
    <InlineKeyCard
      provider={generator.provider}
      returning={returningWithoutKey}
      canSwitchProvider={!tab.llm?.generator}
      onCancel={waitingKey ? () => setWaitingKey(null) : undefined}
    />
  );
  const sampleInfo = sampleContent(locale, sampleKind);

  const subdecks = (anki?.decks ?? []).filter((deck) => deck !== tab.deckName && belongsTo(deck, tab.deckName));
  const activeFeatures = (Object.keys(tab.features) as Array<keyof TabFeatures>).filter((key) => tab.features[key]);

  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-start gap-4">
        <span className="grid size-12 place-items-center rounded-xl bg-muted text-2xl" aria-hidden>
          {tab.emoji}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="font-semibold text-2xl tracking-tight">{tab.name}</h1>
          <p className="mt-1 max-w-3xl text-muted-foreground text-sm">{tab.goal}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Badge variant="outline" title={subdecks.join("\n") || undefined}>
              📦 {tab.deckName}
              {subdecks.length > 0 &&
                ` + ${subdecks.length > 1 ? t("{n} sub-baralhos", { n: subdecks.length }) : t("1 sub-baralho")}`}
            </Badge>
            {tab.cardTypes.map((type) => (
              <Badge key={type} variant="secondary">
                {t(CARD_TYPE_LABELS[type])}
              </Badge>
            ))}
            {activeFeatures.map((key) => (
              <Badge key={key} variant="secondary">
                {t(FEATURE_LABELS[key].label)}
              </Badge>
            ))}
            <Badge variant="outline">🗂️ {t("{n} na biblioteca", { n: contexts.length })}</Badge>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setPromptOpen(true)}>
            <ScrollTextIcon /> {t("Prompt da aba")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-sm" aria-label={t("Mais opções da aba")} />}
            >
              <MoreHorizontalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setEditing(true)}>
                <PencilIcon /> {t("Editar configurações")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => downloadJson(exportTab(tab), `aba-${slugify(tab.name)}.json`)}>
                <FileDownIcon /> {t("Exportar aba")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={async () => {
                  const copy = duplicateTab(tab);
                  await saveTab.mutateAsync(copy);
                  onTabCreated(copy);
                }}
              >
                <CopyIcon /> {t("Duplicar")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={async () => {
                  if (hasPendingHistory) {
                    toast.warning(t("Salve o histórico pendente desta aba antes de excluí-la."));
                    return;
                  }
                  if (
                    !window.confirm(
                      t('Excluir a aba "{name}"? Os cards já enviados ao Anki continuam lá.', { name: tab.name }),
                    )
                  )
                    return;
                  try {
                    await onPrepareTabRemoval();
                    await deleteTab.mutateAsync(tab.id);
                    onFinalizeTabRemoval();
                    toast.success(t("Aba excluída."));
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : t("Não consegui excluir a aba."));
                  }
                }}
              >
                <Trash2Icon /> {t("Excluir aba")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <RefineBanner tab={tab} />

      {returningWithoutKey && <div id="inline-key">{keyCard}</div>}

      {!review && (
        <ReviewDraftControls
          review={review}
          recoverableDraft={recoverableDraft}
          loadState={loadState}
          syncStatus={syncStatus}
          hasPendingHistory={hasPendingHistory}
          onRetryLoad={onRetryLoadDraft}
          onResume={onResumeDraft}
          onDiscard={onDiscardDraft}
          onRetrySync={onRetrySyncDraft}
        />
      )}

      {autoDraft?.status === "paused" && (
        <div
          data-testid="deferred-auto-draft"
          className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm"
        >
          <p className="flex-1">
            {t("O material de “{source}” ficou aguardando para não substituir a revisão retomada.", {
              source: autoDraft.draft.sourceLabel || t("captura rápida"),
            })}
          </p>
          <Button
            variant="outline"
            disabled={isGenerating || generationBlocked}
            onClick={() => requestGeneration(autoDraft.draft, true)}
          >
            {t("Gerar cards deste material")}
          </Button>
        </div>
      )}

      {autoDraft?.status === "failed" && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
          <p className="flex-1">
            {t("Não consegui gerar os cards de “{source}”.", {
              source: autoDraft.draft.sourceLabel || t("material enviado"),
            })}
          </p>
          <Button
            variant="outline"
            disabled={isGenerating || generationBlocked}
            onClick={() => requestGeneration(autoDraft.draft, true)}
          >
            {t("Tentar gerar novamente")}
          </Button>
        </div>
      )}

      {!review && sampleReview && (
        <section className="grid min-w-0 gap-3" data-testid="sample-review" aria-label={t("Exemplo de revisão")}>
          <div className="flex flex-wrap items-start gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm">
            <EyeIcon className="mt-0.5 size-5 shrink-0 text-primary" />
            <div className="grid min-w-0 flex-1 gap-1">
              <p className="font-medium">{t("Exemplo pronto: explore à vontade")}</p>
              <p className="text-muted-foreground">
                {t(
                  "Estes cards vieram de um material de exemplo e já passaram por um revisor. Aplique uma correção, desmarque um card ou edite. Nada é enviado e não precisa de chave.",
                )}
              </p>
              <details className="mt-1">
                <summary className="cursor-pointer text-primary">{t("Ver o material de exemplo")}</summary>
                <p className="mt-2 rounded-lg border bg-background p-3 text-foreground">{sampleInfo.material}</p>
              </details>
            </div>
            {onImportSampleDecks && (
              <Button size="sm" variant="outline" onClick={onImportSampleDecks}>
                {t("Transformar meus baralhos do Anki em abas")}
              </Button>
            )}
            <Button variant="ghost" size="icon-sm" aria-label={t("Fechar exemplo")} onClick={() => onDismissSample?.()}>
              <XIcon />
            </Button>
          </div>
          <PlanReview
            tab={tab}
            review={sampleReview}
            onChange={(updater) => setSampleReview((current) => (current ? updater(current) : current))}
            sample={{
              onUseOwnMaterial: () => {
                materialSection.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                materialSection.current
                  ?.querySelector<HTMLElement>("textarea, input:not([type=hidden]):not([type=file])")
                  ?.focus({ preventScroll: true });
              },
            }}
          />
        </section>
      )}

      <fieldset
        ref={materialSection}
        disabled={generationBlocked}
        aria-busy={loadState.status === "loading" || undefined}
        className={cn("m-0 min-w-0 border-0 p-0", generationBlocked && "opacity-60")}
        data-testid="generation-gate"
      >
        <MaterialInput
          key={tab.id}
          tab={tab}
          isGenerating={isGenerating}
          onGenerate={(draft) => requestGeneration(draft)}
        />
      </fieldset>

      {waitingKey && !hasAi && !returningWithoutKey && <div id="inline-key">{keyCard}</div>}

      {review && (
        <section id="review" className="grid gap-3 scroll-mt-20">
          <ReviewDraftControls
            review={review}
            recoverableDraft={recoverableDraft}
            loadState={loadState}
            syncStatus={syncStatus}
            hasPendingHistory={hasPendingHistory}
            onRetryLoad={onRetryLoadDraft}
            onResume={onResumeDraft}
            onDiscard={onDiscardDraft}
            onRetrySync={onRetrySyncDraft}
          />
          <PlanReview
            tab={tab}
            review={review}
            onChange={(updater) => onReviewChange((current) => (current ? updater(current) : current))}
            onRunReview={
              review.items.some((item) => item.status === "pending") && (Boolean(reviewer) || Boolean(review.reviewer))
                ? () => runReview.mutate(review)
                : undefined
            }
            reviewerLabel={reviewer ? describeModel(reviewer) : undefined}
          />
        </section>
      )}

      <TabEditorDialog open={editing} onOpenChange={setEditing} tab={tab} />
      <PromptDialog open={promptOpen} onOpenChange={setPromptOpen} tab={tab} />
    </div>
  );
}
