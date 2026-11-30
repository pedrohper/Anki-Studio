"use client";

import { ArrowLeftIcon, CheckCircle2Icon, DownloadIcon, PlugIcon, SendIcon } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { useT } from "@/components/app/common/i18n-provider";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAnkiClient, useAnkiStatus } from "@/hooks/use-studio";
import { AnkiSetupGuide } from "./anki-setup-guide";

/**
 * Aparece quando a pessoa clica em "Enviar ao Anki" e o Anki não está
 * conectado. Duas saídas com o mesmo peso: conectar o Anki (uma vez só) ou
 * baixar o .apkg agora. A configuração do Anki saiu do primeiro acesso e só
 * aparece aqui, na hora em que faz sentido.
 */
export function AnkiSendSheet({
  open,
  onOpenChange,
  count,
  returnFocus,
  onSend,
  onDownload,
  downloadDisabled = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Quantos cards vão ser enviados. */
  count: number;
  returnFocus: RefObject<HTMLButtonElement | null>;
  onSend: () => void;
  onDownload: () => void;
  downloadDisabled?: boolean;
}) {
  const t = useT();
  const { mode } = useAnkiClient();
  const { data: anki } = useAnkiStatus();
  const connected = Boolean(anki?.connected);
  const title = useRef<HTMLHeadingElement>(null);
  const [view, setView] = useState<"choose" | "guide">("choose");

  // Ao trocar de tela, o botão anterior sai do painel e o título recebe o foco.
  // biome-ignore lint/correctness/useExhaustiveDependencies: o foco acompanha a troca de tela
  useEffect(() => {
    if (open) title.current?.focus();
  }, [open, view]);

  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) setView("choose");
  };

  return (
    <Sheet open={open} onOpenChange={close}>
      <SheetContent
        className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
        data-testid="anki-send-sheet"
        initialFocus={title}
        finalFocus={returnFocus}
      >
        <SheetHeader className="pr-12">
          <SheetTitle ref={title} tabIndex={-1} className="text-lg">
            {view === "guide" ? t("Conectar o Anki em 2 minutos") : t("Como você quer levar os cards para o Anki?")}
          </SheetTitle>
          <SheetDescription>
            {view === "guide"
              ? t(
                  "O Anki Studio fala com o seu Anki por um complemento gratuito chamado AnkiConnect. Você instala uma vez só.",
                )
              : t("O Anki Desktop não está conectado. Escolha um caminho: os dois funcionam.")}
          </SheetDescription>
        </SheetHeader>

        <div className="grid min-w-0 grid-cols-1 gap-5 px-4 pb-6">
          {connected && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm">
              <CheckCircle2Icon className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <p className="min-w-0 flex-1 font-medium">{t("Anki conectado! Já dá para enviar.")}</p>
              <Button
                onClick={() => {
                  close(false);
                  onSend();
                }}
              >
                <SendIcon /> {t("Enviar {n} ao Anki", { n: count })}
              </Button>
            </div>
          )}

          {view === "choose" && !connected && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid content-between gap-4 rounded-xl border p-4">
                <div className="grid gap-1.5">
                  <span className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary">
                    <PlugIcon className="size-5" />
                  </span>
                  <p className="font-medium">{t("Conectar o Anki")}</p>
                  <p className="text-muted-foreground text-sm">
                    {t("2 minutos, uma vez só. Depois os cards vão direto para os seus baralhos.")}
                  </p>
                </div>
                <Button variant="outline" onClick={() => setView("guide")}>
                  {t("Conectar o Anki (2 min)")}
                </Button>
              </div>
              <div className="grid content-between gap-4 rounded-xl border p-4">
                <div className="grid gap-1.5">
                  <span className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary">
                    <DownloadIcon className="size-5" />
                  </span>
                  <p className="font-medium">{t("Baixar .apkg")}</p>
                  <p className="text-muted-foreground text-sm">
                    {t("Sem instalar nada: baixe o arquivo e abra no Anki (até no celular).")}
                  </p>
                </div>
                <Button
                  variant="outline"
                  disabled={downloadDisabled}
                  onClick={() => {
                    close(false);
                    onDownload();
                  }}
                >
                  {t("Baixar .apkg")}
                </Button>
              </div>
            </div>
          )}

          {view === "guide" && (
            <>
              <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setView("choose")}>
                <ArrowLeftIcon /> {t("Voltar")}
              </Button>
              <AnkiSetupGuide mode={mode} liveCheck />
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
