"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DownloadIcon, InfoIcon, Loader2Icon, SendIcon, SparklesIcon } from "lucide-react";
import { useRef, useState } from "react";
import { useT } from "@/components/app/common/i18n-provider";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { queryKeys, useAnkiClient, useAnkiStatus } from "@/hooks/use-studio";
import { AnkiError, type OutgoingCard, sendCards, syncAnkiWeb } from "@/lib/client/anki-connect";
import { api } from "@/lib/client/api";
import * as db from "@/lib/client/db";
import { downloadBlob, slugify } from "@/lib/client/files";
import { getSettings } from "@/lib/client/settings";
import { toast } from "@/lib/client/toast";
import { buildFeedbackEvents, type DeliveryRecord, type ReviewItem, type ReviewState } from "@/lib/review";
import { cardEditError, withCardSource } from "@/lib/schemas/card";
import type { HistoryEntry } from "@/lib/schemas/storage";
import type { Tab } from "@/lib/schemas/tab";
import { nowIso } from "@/lib/shared/id";
import { toAnkiTag, toMediaFilename } from "@/lib/shared/text";
import { tabVoice } from "@/lib/tts/voices";
import { AnkiSendSheet } from "../anki/anki-send-sheet";
import { sanitizeEditedHtml } from "./card-html";
import { CardItem } from "./card-item";
import { ReviewerPanel } from "./reviewer-panel";

type Audio = { filename: string; base64: string };

function prepareItem(item: ReviewItem): ReviewItem {
  if (item.card.front === item.original.front && item.card.back === item.original.back) return item;
  return {
    ...item,
    card: { ...item.card, front: sanitizeEditedHtml(item.card.front), back: sanitizeEditedHtml(item.card.back) },
  };
}

export function PlanReview({
  tab,
  review,
  onChange,
  onRunReview,
  reviewerLabel,
  sample,
}: {
  tab: Tab;
  review: ReviewState;
  onChange: (updater: (review: ReviewState) => ReviewState) => void;
  onRunReview?: () => void;
  reviewerLabel?: string;
  /** Revisão de exemplo (estática): nada é enviado nem exportado; o rodapé chama para gerar de verdade. */
  sample?: { onUseOwnMaterial: () => void };
}) {
  const t = useT();
  const { plan, items } = review;
  const queryClient = useQueryClient();
  const { data: anki, refetch: checkAnki } = useAnkiStatus();
  const { client } = useAnkiClient();
  const audioCache = useRef(new Map<string, Audio>());
  const [audioLoadingId, setAudioLoadingId] = useState<string | null>(null);
  /** Anki desconectado na hora de enviar: oferece conectar ou baixar o .apkg. */
  const sendButton = useRef<HTMLButtonElement>(null);
  const [sendSheetOpen, setSendSheetOpen] = useState(false);

  const preparedItems = items.map(prepareItem);
  const included = preparedItems.filter((item) => item.included);
  const pending = included.filter((item) => item.status !== "sent" && item.status !== "duplicate");
  const invalidCards = new Map(preparedItems.map(({ card }) => [card.id, cardEditError(card)]));
  const deckName = review.deckName.trim();
  const deckOptions = [...new Set([...(anki?.decks ?? []), tab.deckName, plan.suggestedDeckName].filter(Boolean))];

  const updateItem = (index: number, next: ReviewItem) =>
    onChange((current) => ({ ...current, items: current.items.map((item, i) => (i === index ? next : item)) }));

  async function audioFor(item: ReviewItem): Promise<Audio | undefined> {
    const text = item.card.audioText;
    if (!tab.features.audio || !text) return undefined;
    const cached = audioCache.current.get(text);
    if (cached) return cached;
    const { audioBase64 } = await api.tts(text, tabVoice(tab));
    const audio = {
      filename: toMediaFilename(`${text.slice(0, 30)}_${item.card.id.slice(0, 6)}`),
      base64: audioBase64,
    };
    audioCache.current.set(text, audio);
    return audio;
  }

  async function playAudio(item: ReviewItem) {
    setAudioLoadingId(item.card.id);
    try {
      const audio = await audioFor(item);
      if (audio) await new Audio(`data:audio/mpeg;base64,${audio.base64}`).play();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha no áudio.");
    } finally {
      setAudioLoadingId(null);
    }
  }

  /** Gera o áudio dos cards selecionados (3 por vez); card sem áudio segue sem ele. */
  async function collectAudio(selected: ReviewItem[]): Promise<Map<string, Audio>> {
    const result = new Map<string, Audio>();
    if (!tab.features.audio) return result;
    let failures = 0;
    const queue = [...selected];
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        for (let item = queue.shift(); item; item = queue.shift()) {
          try {
            const audio = await audioFor(item);
            if (audio) result.set(item.card.id, audio);
          } catch {
            failures++;
          }
        }
      }),
    );
    if (failures) toast.warning(t("{n} áudio(s) não puderam ser gerados; esses cards vão sem som.", { n: failures }));
    return result;
  }

  const tags = () =>
    [
      "anki-studio",
      toAnkiTag(tab.name),
      `${t("fonte")}::${toAnkiTag(review.sourceLabel)}`,
      ...plan.tags.map(toAnkiTag),
    ].filter((tag, index, all) => tag && all.indexOf(tag) === index);

  const saveDelivery = useMutation({
    mutationFn: async ({ record }: { record: DeliveryRecord; retry?: boolean }) => {
      await db.addHistory(record.history, { keepExisting: true });
      void queryClient.invalidateQueries({ queryKey: queryKeys.history });
      await db.addFeedback(record.feedback);
      if (record.words.length) await db.addKnownWords(record.words);
      void queryClient.invalidateQueries({ queryKey: queryKeys.feedback(tab.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.knownWords });
    },
    onSuccess: (_, { record, retry }) => {
      onChange((current) => ({
        ...current,
        pendingDeliveries: current.pendingDeliveries.filter((pendingRecord) => pendingRecord !== record),
      }));
      if (retry) toast.success("Histórico salvo.");
    },
    onError: () => toast.warning("A entrega foi concluída. Não consegui salvar o registro no histórico."),
  });

  function recordDelivery(delivered: ReviewItem[], destination: HistoryEntry["destination"], submitted: ReviewState) {
    if (!delivered.length) return;
    const createdAt = nowIso();
    const targetDeck = submitted.deckName.trim();
    const record: DeliveryRecord = {
      history: delivered.map((item) => ({
        id: JSON.stringify([item.card.id, destination, targetDeck]),
        tabId: tab.id,
        tabName: tab.name,
        deckName: targetDeck,
        subject: submitted.plan.subject,
        type: item.card.type,
        front: item.card.front,
        back: item.card.back,
        destination,
        createdAt,
      })),
      feedback: submitted.feedbackQueued ? [] : buildFeedbackEvents(tab.id, submitted.items),
      words: tab.features.knownVocabulary && submitted.mode === "wordlist" ? submitted.words : [],
    };
    onChange((current) => ({
      ...current,
      feedbackQueued: current.plan === submitted.plan || current.feedbackQueued,
      pendingDeliveries: [...current.pendingDeliveries, record],
    }));
    saveDelivery.mutate({ record });
  }

  const send = useMutation({
    mutationFn: async ({ selected, submitted }: { selected: ReviewItem[]; submitted: ReviewState }) => {
      const audio = await collectAudio(selected);
      const cards: OutgoingCard[] = selected.map((item) => ({
        id: item.card.id,
        type: item.card.type,
        front: item.card.front,
        back: withCardSource(item.card.back, submitted.sourceLabel, t("Fonte")),
        audio: audio.get(item.card.id),
      }));
      return sendCards(client, { deckName: submitted.deckName.trim(), cards, tags: tags() });
    },
    onSuccess: (result, { selected, submitted }) => {
      const failed = new Map(result.failed.map((failure) => [failure.id, failure.reason]));
      const duplicates = new Set(result.duplicates);
      const added = new Set(result.added);
      onChange((current) => ({
        ...current,
        items: current.items.map((item) => {
          if (added.has(item.card.id)) return { ...item, status: "sent" };
          if (duplicates.has(item.card.id)) return { ...item, status: "duplicate" };
          if (failed.has(item.card.id)) return { ...item, status: "failed", error: failed.get(item.card.id) };
          return item;
        }),
      }));
      void queryClient.invalidateQueries({ queryKey: ["anki"] });

      const parts = [t("{n} enviados para {deck}", { n: result.added.length, deck: submitted.deckName.trim() })];
      if (result.duplicates.length) parts.push(t("{n} já existiam no baralho", { n: result.duplicates.length }));
      if (result.failed.length) parts.push(t("{n} falharam", { n: result.failed.length }));
      (result.failed.length ? toast.warning : toast.success)(parts.join(" · "));
      if (result.added.length > 0 && getSettings().autoSyncAnkiWeb) {
        // Sem esperar: a sincronização pode levar alguns segundos e não deve travar a tela.
        toast.promise(syncAnkiWeb(client), {
          loading: t("Sincronizando com o AnkiWeb…"),
          success: t("Sincronizado: os cards já aparecem no celular."),
          error: t("Não deu para sincronizar com o AnkiWeb (entre na sua conta no Anki). Os cards estão no PC."),
        });
      }
      recordDelivery(
        selected.filter((item) => added.has(item.card.id)),
        "anki",
        submitted,
      );
    },
    onError: (error) => {
      if (error instanceof AnkiError && error.kind === "offline") {
        void checkAnki();
        setSendSheetOpen(true);
        toast.error("Não consegui falar com o Anki. Abra o Anki Desktop ou baixe o .apkg.");
      } else toast.error(error.message);
    },
  });

  const exportApkg = useMutation({
    mutationFn: async ({ selected, submitted }: { selected: ReviewItem[]; submitted: ReviewState }) => {
      const destination = submitted.deckName.trim();
      const audio = await collectAudio(selected);
      const media = new Map(
        [...audio.values()].map(({ filename, base64 }) => [filename, { filename, dataBase64: base64 }]),
      );
      const blob = await api.apkg({
        deckName: destination,
        sourceLabel: submitted.sourceLabel,
        cards: selected.map(({ card }) => ({
          type: card.type,
          front: card.front,
          back: card.back,
          audioFilename: audio.get(card.id)?.filename,
          tags: tags(),
        })),
        media: [...media.values()],
      });
      downloadBlob(blob, `${slugify(destination)}.apkg`);
    },
    onSuccess: (_, { selected, submitted }) => {
      toast.success(t("{n} cards exportados. Abra o arquivo para importar no Anki.", { n: selected.length }));
      recordDelivery(selected, "apkg", submitted);
    },
    onError: (error) => toast.error(error.message),
  });

  const pendingRecord = review.pendingDeliveries[0];
  const busy = send.isPending || exportApkg.isPending || saveDelivery.isPending || Boolean(pendingRecord);
  const invalidDeck = !deckName || deckName.length > 200;
  const allIncluded = items.every((item) => item.included || item.status === "sent" || item.status === "duplicate");
  const apkgDisabled =
    busy || included.length === 0 || invalidDeck || included.some(({ card }) => invalidCards.get(card.id));

  return (
    <Card data-testid="plan-review">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {plan.subject}
          <Badge variant="secondary">{plan.level}</Badge>
          <Badge variant="outline">{t("roteamento {pct}%", { pct: Math.round(plan.confidence * 100) })}</Badge>
        </CardTitle>
        {plan.studyNote && <CardDescription className="text-sm">{plan.studyNote}</CardDescription>}
        {plan.generator && (
          <p className="text-muted-foreground text-xs">{t("Gerado por {model}", { model: plan.generator })}</p>
        )}
      </CardHeader>
      <CardContent className="grid gap-5">
        <ReviewerPanel review={review} onChange={onChange} onRunReview={onRunReview} />
        {!review.reviewer && onRunReview && reviewerLabel && items.length > 0 && (
          <Button variant="outline" size="sm" className="justify-self-start" onClick={onRunReview}>
            {t("Revisar com {model}", { model: reviewerLabel })}
          </Button>
        )}
        {(plan.warnings.length > 0 || plan.coverageSummary) && (
          <Alert>
            <InfoIcon />
            <AlertDescription className="grid gap-1">
              {plan.warnings.map((warning) => (
                <span key={warning}>{t(warning)}</span>
              ))}
              {plan.coverageSummary && (
                <span>
                  {t("Cobertura:")} {plan.coverageSummary}
                </span>
              )}
            </AlertDescription>
          </Alert>
        )}
        {pendingRecord && (
          <Alert>
            <AlertDescription>
              {saveDelivery.isPending
                ? t("Salvando histórico…")
                : t("Entrega concluída. O registro no histórico está pendente.")}
            </AlertDescription>
            <AlertAction>
              <Button
                size="sm"
                variant="outline"
                disabled={saveDelivery.isPending}
                onClick={() => saveDelivery.mutate({ record: pendingRecord, retry: true })}
              >
                {t("Tentar salvar histórico")}
              </Button>
            </AlertAction>
          </Alert>
        )}

        <div className="grid gap-1.5">
          <Label htmlFor="deck-destination">{t("Baralho de destino")}</Label>
          <Input
            id="deck-destination"
            list="deck-destination-options"
            maxLength={200}
            value={review.deckName}
            onChange={(event) => onChange((current) => ({ ...current, deckName: event.target.value }))}
          />
          <datalist id="deck-destination-options">
            {deckOptions.map((deck) => (
              <option key={deck} value={deck} />
            ))}
          </datalist>
          <p className="text-muted-foreground text-xs">
            {plan.routingReason || t("Escolha o baralho.")}
            {!plan.deckName &&
              plan.suggestedDeckName &&
              ` ${t("Sugestão da IA: “{deck}” (será criado no Anki).", { deck: plan.suggestedDeckName })}`}
          </p>
        </div>

        {items.length === 0 ? (
          <p className="rounded-lg bg-muted p-4 text-muted-foreground text-sm">
            {t(
              "A IA preferiu não inventar: o material não trouxe conteúdo suficiente para cards confiáveis. Acrescente mais contexto e tente de novo.",
            )}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">
                {t("{n} de {total} cards selecionados", { n: included.length, total: items.length })}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  onChange((current) => ({
                    ...current,
                    items: current.items.map((item) =>
                      item.status === "sent" || item.status === "duplicate"
                        ? item
                        : { ...item, included: !allIncluded },
                    ),
                  }))
                }
              >
                {allIncluded ? t("Desmarcar todos") : t("Selecionar todos")}
              </Button>
            </div>
            <ol className="grid gap-3">
              {items.map((item, index) => (
                <CardItem
                  key={item.card.id}
                  item={item}
                  index={index}
                  onChange={(next) => updateItem(index, next)}
                  onPlayAudio={!sample && tab.features.audio ? () => playAudio(item) : undefined}
                  audioLoading={audioLoadingId === item.card.id}
                  validationError={invalidCards.get(item.card.id)}
                />
              ))}
            </ol>
          </>
        )}

        {items.length > 0 && sample && (
          <div
            className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-between gap-2 border-t bg-card/95 px-4 pt-4 pb-1 backdrop-blur"
            data-testid="sample-footer"
          >
            <p className="min-w-0 flex-1 text-muted-foreground text-sm">
              {t("É só um exemplo: nada vai para o Anki. Gostou?")}
            </p>
            <Button onClick={sample.onUseOwnMaterial}>
              <SparklesIcon /> {t("Gerar com o meu material")}
            </Button>
          </div>
        )}

        {items.length > 0 && !sample && (
          <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t bg-card/95 px-4 pt-4 pb-1 backdrop-blur">
            <Button
              variant="outline"
              disabled={apkgDisabled}
              onClick={() => exportApkg.mutate({ selected: included, submitted: review })}
            >
              {exportApkg.isPending ? <Loader2Icon className="animate-spin" /> : <DownloadIcon />} {t("Baixar .apkg")}
            </Button>
            <Button
              disabled={
                busy || pending.length === 0 || invalidDeck || pending.some(({ card }) => invalidCards.get(card.id))
              }
              onClick={() =>
                anki?.connected ? send.mutate({ selected: pending, submitted: review }) : setSendSheetOpen(true)
              }
              ref={sendButton}
              data-testid="send-to-anki"
            >
              {send.isPending ? <Loader2Icon className="animate-spin" /> : <SendIcon />}
              {send.isPending ? t("Enviando…") : t("Enviar {n} ao Anki", { n: pending.length })}
            </Button>
          </div>
        )}
        {items.length > 0 && tab.features.audio && !sample && (
          <p className="text-right text-muted-foreground text-xs">
            {t("O áudio de {n} cards é gerado na hora do envio.", {
              n: items.filter((item) => item.card.audioText).length,
            })}
          </p>
        )}
      </CardContent>
      {!sample && (
        <AnkiSendSheet
          open={sendSheetOpen}
          onOpenChange={setSendSheetOpen}
          count={pending.length}
          returnFocus={sendButton}
          onSend={() => send.mutate({ selected: pending, submitted: review })}
          onDownload={() => exportApkg.mutate({ selected: included, submitted: review })}
          downloadDisabled={apkgDisabled}
        />
      )}
    </Card>
  );
}
