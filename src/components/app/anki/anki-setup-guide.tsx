"use client";

import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  ExternalLinkIcon,
  Loader2Icon,
  MousePointerClickIcon,
  RotateCcwIcon,
  ShieldAlertIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale, useT } from "@/components/app/common/i18n-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import { useAnkiStatus } from "@/hooks/use-studio";
import { cn } from "@/lib/utils";
import { CopyButton } from "../common/copy-button";

export const ANKI_CONNECT_CODE = "2055492159";

/**
 * Tutorial "para qualquer pessoa" de como instalar o AnkiConnect no Anki
 * Desktop. Cada passo tem um desenho simplificado da tela do Anki mostrando
 * onde clicar (com o nome em português e em inglês, porque o Anki pode estar
 * em qualquer um dos dois), e no fim o app confere sozinho se deu certo.
 */

function Step({ number, title, children }: { number: number; title: string; children?: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[2rem_1fr] gap-3">
      <span className="grid size-8 place-items-center rounded-full bg-primary font-semibold text-primary-foreground text-sm">
        {number}
      </span>
      <div className="grid min-w-0 gap-2 pt-1">
        <p className="font-medium">{title}</p>
        {children && <div className="grid gap-2.5 text-muted-foreground text-sm">{children}</div>}
      </div>
    </li>
  );
}

function CodeLine({ value, copyLabel, big = false }: { value: string; copyLabel: string; big?: boolean }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border bg-muted/60 py-1.5 pr-1.5 pl-3">
      <pre
        className={cn(
          "min-w-0 flex-1 overflow-x-auto whitespace-pre font-mono text-foreground",
          big ? "font-semibold text-lg tracking-widest" : "text-xs leading-5",
        )}
      >
        {value}
      </pre>
      <CopyButton value={value} label={copyLabel} />
    </div>
  );
}

/** Nome do botão/menu em português com o equivalente em inglês. */
function Ui({ pt, en }: { pt: string; en: string }) {
  // Fora do português, mostra o nome do menu em inglês (o Anki usa a tradução do sistema).
  if (useLocale() !== "pt") return <strong className="whitespace-nowrap font-medium text-foreground">{en}</strong>;
  return (
    <span className="whitespace-nowrap">
      <strong className="font-medium text-foreground">{pt}</strong> <span className="text-xs">({en})</span>
    </span>
  );
}

/** Rótulo da tela simulada do Anki no idioma da interface. */
function useAnkiUi() {
  const locale = useLocale();
  return (pt: string, en: string) => (locale === "pt" ? pt : en);
}

/** Janelinha desenhada imitando o Anki, só para mostrar onde clicar. */
function MockWindow({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div
      className="max-w-md overflow-hidden rounded-lg border bg-background text-foreground text-xs shadow-sm"
      aria-hidden
    >
      <div className="flex items-center gap-1.5 border-b bg-muted/70 px-2.5 py-1.5">
        <span className="size-2 rounded-full bg-red-400" />
        <span className="size-2 rounded-full bg-amber-400" />
        <span className="size-2 rounded-full bg-emerald-400" />
        <span className="ml-2 text-muted-foreground">{title}</span>
      </div>
      {children}
    </div>
  );
}

/** Destaque pulsando em volta do lugar certo para clicar. */
function Target({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "relative inline-flex items-center gap-1 rounded bg-primary px-1.5 py-0.5 font-medium text-primary-foreground ring-4 ring-primary/25 motion-safe:animate-pulse",
        className,
      )}
    >
      {children}
      <MousePointerClickIcon className="size-3.5" />
    </span>
  );
}

/**
 * Aviso do Chrome (142+): um site da internet pedindo para falar com o
 * `localhost` dispara a permissão "acessar dispositivos da rede local". Se a
 * pessoa clicar em Bloquear sem saber o que é, toda tentativa seguinte falha
 * em silêncio; por isso o aviso vem antes de o app começar a procurar o Anki.
 */
export function LocalNetworkCallout({ className }: { className?: string }) {
  const t = useT();
  return (
    <p
      className={cn("flex items-start gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-sm", className)}
      data-testid="local-network-callout"
    >
      <ShieldAlertIcon className="mt-0.5 size-4 shrink-0 text-sky-700 dark:text-sky-300" />
      <span>
        {t("O navegador vai pedir permissão para acessar dispositivos da sua rede local. Clique em")}{" "}
        <strong>{t("Permitir")}</strong>
        {t(": é assim que o site fala com o Anki do seu computador.")}
      </span>
    </p>
  );
}

/**
 * Confere o AnkiConnect a cada 3 s, mas só depois de a pessoa dizer que
 * terminou ("Já instalei, verificar agora"): antes disso, mostra o aviso da
 * permissão de rede local.
 */
function LiveCheck({ showNetworkHint }: { showNetworkHint: boolean }) {
  const t = useT();
  const { data, refetch, isFetching } = useAnkiStatus();
  const connected = data?.connected ?? false;
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    if (connected || !checking) return;
    const timer = setInterval(() => void refetch(), 3_000);
    return () => clearInterval(timer);
  }, [connected, checking, refetch]);

  if (!connected && !checking) {
    return (
      <div className="grid gap-3" data-testid="anki-live-check">
        {showNetworkHint && <LocalNetworkCallout />}
        <Button
          className="justify-self-start"
          onClick={() => {
            setChecking(true);
            void refetch();
          }}
        >
          <CheckCircle2Icon /> {t("Já instalei, verificar agora")}
        </Button>
      </div>
    );
  }

  return (
    <output
      aria-live="polite"
      data-testid="anki-live-check"
      className={cn(
        "flex items-center gap-3 rounded-xl border p-3 text-sm",
        connected
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
          : "border-amber-500/30 bg-amber-500/10",
      )}
    >
      {connected ? (
        <CheckCircle2Icon className="size-5 shrink-0" />
      ) : (
        <Loader2Icon className="size-5 shrink-0 animate-spin text-amber-600 dark:text-amber-400" />
      )}
      <span className="flex-1 font-medium">
        {connected
          ? t("Pronto! Anki conectado com {n} baralhos.", { n: data?.decks.length ?? 0 })
          : t("Esperando o Anki… assim que você terminar os passos, isto fica verde sozinho.")}
      </span>
      {!connected && (
        <Button size="sm" variant="outline" onClick={() => refetch()} disabled={isFetching}>
          {t("Testar agora")}
        </Button>
      )}
    </output>
  );
}

export function AnkiSetupGuide({
  mode,
  className,
  liveCheck = false,
}: {
  mode: "direct" | "proxy" | "auto";
  className?: string;
  /** Mostra no fim um aviso que fica verde quando o Anki conecta. */
  liveCheck?: boolean;
}) {
  const t = useT();
  const ui = useAnkiUi();
  const origin = typeof window === "undefined" ? "https://seu-site" : window.location.origin;
  const corsLine = `"webCorsOriginList": ${JSON.stringify(["http://localhost", origin])}`;
  const isMac = typeof navigator !== "undefined" && /Mac/i.test(navigator.userAgent);
  const shortcut = isMac ? "⌘ Cmd + Shift + A" : "Ctrl + Shift + A";

  return (
    <div className={cn("grid gap-6", className)}>
      <ol className="grid gap-7" data-testid="anki-setup-guide">
        <Step number={1} title={t("Instale o Anki no computador")}>
          <p>
            {t("Precisa ser o")} <strong className="text-foreground">Anki Desktop</strong>{" "}
            {t("(Windows, Mac ou Linux). O site AnkiWeb e o app do celular não servem para isto. É grátis:")}
          </p>
          <div>
            <a
              href="https://apps.ankiweb.net"
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ size: "sm" })}
            >
              {t("Baixar o Anki")} <ExternalLinkIcon />
            </a>
          </div>
          <p>{t("Já tem? Só abra o Anki e siga para o passo 2.")}</p>
        </Step>

        <Step number={2} title={t("Abra a janela de complementos")}>
          <p>
            {t("No menu de cima do Anki, clique em")} <Ui pt="Ferramentas" en="Tools" /> {t("e depois em")}{" "}
            <Ui pt="Complementos" en="Add-ons" />. {t("Atalho:")}{" "}
            <kbd className="rounded border px-1 font-mono">{shortcut}</kbd>.
          </p>
          <MockWindow title="Anki">
            <div className="flex gap-3 border-b px-2.5 py-1 text-muted-foreground">
              <span>{ui("Arquivo", "File")}</span>
              <span>{ui("Editar", "Edit")}</span>
              <span>{ui("Ver", "View")}</span>
              <span className="rounded bg-muted px-1 text-foreground">{ui("Ferramentas", "Tools")}</span>
              <span>{ui("Ajuda", "Help")}</span>
            </div>
            <div className="ml-[9.5rem] w-44 -translate-y-px rounded-b border border-t-0 bg-background p-1 shadow-sm">
              <p className="px-1.5 py-1 text-muted-foreground">{ui("Estudo filtrado…", "Create Filtered Deck…")}</p>
              <p className="px-1.5 py-1 text-muted-foreground">{ui("Gerenciar tipos de nota", "Manage Note Types")}</p>
              <p className="px-1 py-1">
                <Target>{ui("Complementos", "Add-ons")}</Target>
              </p>
              <p className="px-1.5 py-1 text-muted-foreground">{ui("Preferências…", "Preferences…")}</p>
            </div>
          </MockWindow>
        </Step>

        <Step number={3} title={t("Clique em “{label}”", { label: ui("Obter complementos…", "Get Add-ons…") })}>
          <p>
            {t("Na janela que abrir, o botão fica do lado direito:")} <Ui pt="Obter complementos…" en="Get Add-ons…" />.
          </p>
          <MockWindow title={ui("Complementos", "Add-ons")}>
            <div className="grid grid-cols-[1fr_auto] gap-3 p-3">
              <div className="h-20 rounded border bg-muted/40" />
              <div className="grid content-start gap-1.5">
                <Target>{ui("Obter complementos…", "Get Add-ons…")}</Target>
                <span className="rounded border px-1.5 py-0.5 text-muted-foreground">
                  {ui("Verificar atualizações", "Check for Updates")}
                </span>
                <span className="rounded border px-1.5 py-0.5 text-muted-foreground">{ui("Configurar", "Config")}</span>
              </div>
            </div>
          </MockWindow>
        </Step>

        <Step number={4} title={t("Cole o código do AnkiConnect e clique em OK")}>
          <p>{t("Copie o código abaixo, cole no campo “Código” e clique em OK. O Anki baixa sozinho.")}</p>
          <CodeLine value={ANKI_CONNECT_CODE} copyLabel={t("Copiar código do AnkiConnect")} big />
          <MockWindow title={ui("Instalar complemento", "Install Add-on")}>
            <div className="grid gap-2 p-3">
              <span className="text-muted-foreground">
                {ui(
                  "Para navegar pelos complementos, visite o site.",
                  "To browse add-ons, please visit the add-on website.",
                )}
              </span>
              <div className="flex items-center gap-2">
                <span>{ui("Código:", "Code:")}</span>
                <span className="flex-1 rounded border bg-muted/40 px-2 py-0.5 font-mono">{ANKI_CONNECT_CODE}</span>
              </div>
              <div className="flex justify-end gap-2">
                <span className="rounded border px-2 py-0.5 text-muted-foreground">{ui("Cancelar", "Cancel")}</span>
                <Target>OK</Target>
              </div>
            </div>
          </MockWindow>
          <p className="text-xs">{t("Se aparecer um aviso perguntando se quer instalar, clique em Sim.")}</p>
        </Step>

        {mode !== "proxy" && (
          <Step number={5} title={t("Libere este site no AnkiConnect")}>
            <p>
              {t(
                "Como você está usando o site pela internet, o AnkiConnect precisa saber que pode confiar nele. No Anki:",
              )}{" "}
              <Ui pt="Ferramentas › Complementos" en="Tools › Add-ons" />, {t("selecione")}{" "}
              <strong className="text-foreground">AnkiConnect</strong>, {t("clique em")}{" "}
              <Ui pt="Configurar" en="Config" /> {t("e troque a linha")}{" "}
              <code className="font-mono text-foreground">webCorsOriginList</code> {t("por esta:")}
            </p>
            <CodeLine value={corsLine} copyLabel={t("Copiar configuração de CORS")} />
            <p className="text-xs">
              {t("Clique em Salvar. A mudança vale depois de reiniciar o Anki, que é o próximo passo.")}
            </p>
          </Step>
        )}
        <Step number={mode === "proxy" ? 5 : 6} title={t("Feche e abra o Anki de novo")}>
          <p className="flex items-start gap-2">
            <RotateCcwIcon className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>
              {t(
                "O complemento só liga depois de reiniciar. Feche o Anki por completo (não é só minimizar) e abra de novo.",
              )}{" "}
              {t("Depois disso,")} <strong className="text-foreground">{t("deixe o Anki aberto")}</strong>{" "}
              {t("enquanto usa o Anki Studio.")}
            </span>
          </p>
        </Step>
      </ol>

      {liveCheck && <LiveCheck showNetworkHint={mode !== "proxy"} />}

      <details className="rounded-xl border p-4 text-sm">
        <summary className="flex cursor-pointer items-center gap-2 font-medium">
          <AlertTriangleIcon className="size-4 text-amber-500" /> {t("Fiz tudo e não conecta")}
        </summary>
        <ul className="mt-3 grid list-disc gap-1.5 pl-5 text-muted-foreground">
          <li>{t("O Anki está aberto? Ele precisa ficar aberto (pode estar em segundo plano).")}</li>
          <li>{t("Reiniciou o Anki depois de instalar? Sem reiniciar, o complemento não liga.")}</li>
          <li>
            {t("Em")} <Ui pt="Ferramentas › Complementos" en="Tools › Add-ons" /> {t("deve aparecer")}{" "}
            <strong>AnkiConnect</strong>{" "}
            {t(
              "na lista, sem estar desativado. Se estiver com “(desativado)”, selecione e clique em “Ativar/Desativar”.",
            )}
          </li>
          <li>{t("Anki muito antigo? Atualize para a versão mais nova em apps.ankiweb.net.")}</li>
          <li>{t("Antivírus ou firewall pode bloquear a porta 8765 do AnkiConnect: permita o Anki.")}</li>
          {isMac && (
            <li>{t("No Mac, não deixe o Anki minimizado por muito tempo: o macOS pode pausar o complemento.")}</li>
          )}
          <li>
            {t("Sem Anki no computador? Tudo bem: use o botão “Baixar .apkg” e importe no Anki (até no celular).")}
          </li>
        </ul>
      </details>
    </div>
  );
}
