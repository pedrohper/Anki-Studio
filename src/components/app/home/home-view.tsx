"use client";

import {
  BookOpenIcon,
  CalendarCheckIcon,
  FlameIcon,
  LayersIcon,
  PlugIcon,
  RotateCcwIcon,
  SparklesIcon,
  TargetIcon,
} from "lucide-react";
import { useLang, useT } from "@/components/app/common/i18n-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnkiClient, useAnkiDashboard, useAnkiStatus, useHistory, useTabs } from "@/hooks/use-studio";
import { openDeckInAnki } from "@/lib/client/anki-connect";
import { useSettings } from "@/lib/client/settings";
import { belongsTo, groupDecks } from "@/lib/shared/decks";
import { greetingFor, lastNDays, studyStreak, sumDue, toIsoDay } from "@/lib/shared/stats";
import { tabForDeck } from "@/lib/tab-match";
import { cn } from "@/lib/utils";
import type { GenerationDraft } from "../cards/material-input";
import { LevelCard } from "../game/level-card";
import { useWeakSpotsCache } from "../weak-spots/weak-spots-view";
import { QuickCapture } from "./quick-capture";
import { ReviewsChart } from "./reviews-chart";

function StatTile({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: typeof FlameIcon;
}) {
  return (
    <div className="grid gap-1 rounded-xl border bg-card p-4">
      <span className="flex items-center gap-2 text-muted-foreground text-sm">
        <Icon className="size-4" /> {label}
      </span>
      <span className="font-semibold text-2xl tabular-nums tracking-tight">{value}</span>
      {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
    </div>
  );
}

/** Modelos do estado vazio (sem nenhuma aba): cada um abre com a revisão de exemplo. */
const TEMPLATES = [
  {
    kind: "general" as const,
    emoji: "🎓",
    title: "Estudo geral",
    text: "Aulas, PDFs, artigos e vídeos de qualquer matéria viram cards que ensinam.",
  },
  {
    kind: "vocab" as const,
    emoji: "🗣️",
    title: "Idioma i+1",
    text: "Palavras novas viram frases com áudio e alerta de falso cognato.",
  },
];

/**
 * Tela Início, organizada em volta da ação principal: (1) captura rápida (ou,
 * sem abas, os modelos para começar), (2) o que revisar hoje numa linha só,
 * (3) pontos fracos e (4) progresso. Números que dependem do Anki só aparecem
 * com o Anki conectado, para nunca mostrar "–".
 */
export function HomeView({
  onOpenTab,
  onRouted,
  onOpenWeakSpots,
  onOpenAchievements,
  onOpenAnkiHelp,
  onImportDecks,
  onOpenSettings,
  onStartTemplate,
}: {
  onOpenTab: (tabId: string) => void;
  onRouted: (tabId: string, draft: GenerationDraft) => void;
  onOpenWeakSpots: () => void;
  onOpenAchievements: () => void;
  onOpenAnkiHelp: () => void;
  onImportDecks: () => void;
  onOpenSettings: () => void;
  /** Cria a aba do modelo e abre com o exemplo pronto. */
  onStartTemplate: (kind: "general" | "vocab" | "decks") => void;
}) {
  const t = useT();
  const lang = useLang();
  const { userName } = useSettings();
  const { data: anki } = useAnkiStatus();
  const { client } = useAnkiClient();
  const { data: dashboard, isPending } = useAnkiDashboard();
  const { data: tabs = [], isPending: tabsPending } = useTabs();
  const { data: history = [] } = useHistory();
  const { data: weak } = useWeakSpotsCache();

  const connected = Boolean(anki?.connected);
  const due = sumDue(dashboard?.stats ?? []);
  const days = lastNDays(dashboard?.byDay ?? [], 30);
  const today = days.at(-1)?.count ?? 0;
  const streak = studyStreak(dashboard?.byDay ?? []);
  const weekAgo = toIsoDay(new Date(Date.now() - 6 * 86_400_000));
  const createdThisWeek = history.filter((entry) => entry.createdAt.slice(0, 10) >= weekAgo).length;
  const decksWithoutTab = groupDecks(anki?.decks ?? []).filter(
    (group) => !tabs.some((tab) => belongsTo(tab.deckName, group.root) || belongsTo(group.root, tab.deckName)),
  );
  const dueDecks = (dashboard?.stats ?? []).filter((stat) => stat.newCount + stat.learnCount + stat.reviewCount > 0);
  // Sem Anki e sem nenhum card criado, os números seriam só "–": ficam escondidos.
  const showStats = connected || history.length > 0;

  const name = userName.trim();

  return (
    <div className="grid gap-6">
      <header className="grid gap-1">
        <p className="text-muted-foreground text-sm">
          {new Date().toLocaleDateString(lang, { weekday: "long", day: "numeric", month: "long" })}
        </p>
        <h1 className="font-semibold text-3xl tracking-tight" data-testid="greeting">
          {t(greetingFor())}
          {name ? `, ${name}` : ""}!
        </h1>
        {!name && (
          <button
            type="button"
            className="justify-self-start text-primary text-sm hover:underline"
            onClick={onOpenSettings}
          >
            {t("Como você quer ser chamado?")}
          </button>
        )}
      </header>

      {tabs.length > 0 ? (
        <QuickCapture tabs={tabs} onRouted={onRouted} />
      ) : (
        !tabsPending && (
          <section className="grid gap-3" aria-labelledby="home-empty-title" data-testid="home-empty">
            <div className="grid gap-0.5">
              <h2 id="home-empty-title" className="font-semibold text-lg">
                {t("Por onde você quer começar?")}
              </h2>
              <p className="text-muted-foreground text-sm">
                {t("Escolha um modelo: a aba abre com um exemplo de revisão pronto, sem precisar de chave.")}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {TEMPLATES.map((template) => (
                <button
                  key={template.kind}
                  type="button"
                  onClick={() => onStartTemplate(template.kind)}
                  className="grid content-start gap-2 rounded-xl border bg-card p-4 text-left transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="text-2xl" aria-hidden>
                    {template.emoji}
                  </span>
                  <span className="font-medium">{t(template.title)}</span>
                  <span className="text-muted-foreground text-sm">{t(template.text)}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => onStartTemplate("decks")}
                className="grid content-start gap-2 rounded-xl border bg-card p-4 text-left transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <LayersIcon className="size-7 text-primary" aria-hidden />
                <span className="font-medium">{t("Dos meus baralhos do Anki")}</span>
                <span className="text-muted-foreground text-sm">
                  {t("Explore o exemplo antes de transformar seus baralhos em abas.")}
                </span>
              </button>
            </div>
          </section>
        )
      )}

      {connected ? (
        <section
          className="grid gap-3 rounded-xl border bg-card p-4"
          aria-label={t("Para revisar hoje")}
          data-testid="due-today"
        >
          {isPending ? (
            <Skeleton className="h-6 w-full max-w-72" />
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <CalendarCheckIcon className="size-5 shrink-0 text-primary" />
              {due.total > 0 ? (
                <p className="min-w-0 flex-1">
                  {t("Você tem")}{" "}
                  <span className="font-semibold text-primary tabular-nums">{due.total.toLocaleString(lang)}</span>{" "}
                  {due.total === 1 ? t("flashcard para revisar hoje") : t("flashcards para revisar hoje")}
                  <span className="text-muted-foreground text-sm">
                    {" · "}
                    {t("{review} revisões · {learn} aprendendo · {fresh} novos", {
                      review: due.reviewCount,
                      learn: due.learnCount,
                      fresh: due.newCount,
                    })}
                  </span>
                </p>
              ) : (
                <p className="min-w-0 flex-1">{t("Nada pendente no Anki hoje. Que tal aprender algo novo?")}</p>
              )}
              {due.total > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => client.invoke("guiDeckBrowser").catch(() => undefined)}
                >
                  <BookOpenIcon /> {t("Abrir o Anki para estudar")}
                </Button>
              )}
            </div>
          )}
          {dueDecks.length > 0 && (
            <ul className="flex flex-wrap gap-2" data-testid="deck-due-list">
              {dueDecks.map((stat) => {
                const tab = tabForDeck(tabs, stat.name);
                const total = stat.newCount + stat.learnCount + stat.reviewCount;
                return (
                  <li
                    key={stat.name}
                    className="flex max-w-full items-center gap-1 rounded-lg border bg-background py-1 pr-1 pl-3 text-sm"
                  >
                    {tab ? (
                      <button
                        type="button"
                        className="min-w-0 truncate font-medium hover:underline"
                        onClick={() => onOpenTab(tab.id)}
                        title={t("Abrir a aba")}
                      >
                        {stat.name}
                      </button>
                    ) : (
                      <span className="min-w-0 truncate font-medium">{stat.name}</span>
                    )}
                    <span
                      className="text-muted-foreground tabular-nums"
                      title={t("{review} revisões · {learn} aprendendo · {fresh} novos", {
                        review: stat.reviewCount,
                        learn: stat.learnCount,
                        fresh: stat.newCount,
                      })}
                    >
                      {total}
                    </span>
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => openDeckInAnki(client, stat.name).catch(() => undefined)}
                    >
                      {t("Estudar")}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : (
        anki && (
          <div
            className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm"
            data-testid="anki-connect-banner"
          >
            <PlugIcon className="size-5 text-amber-600 dark:text-amber-400" />
            <p className="min-w-0 flex-1">
              <span className="block font-medium">{t("Seu Anki ainda não está conectado")}</span>
              <span className="text-muted-foreground">
                {t("Instale o complemento AnkiConnect (uma vez só) para mandar cards direto para os seus baralhos.")}
              </span>
            </p>
            <Button size="sm" variant="outline" onClick={onOpenAnkiHelp}>
              {t("Conectar o Anki (2 min)")}
            </Button>
          </div>
        )
      )}

      <Card size="sm">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="grid min-w-0 flex-1 gap-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <TargetIcon className="size-4 text-amber-600" /> {t("É bom revisar mais isto")}
            </CardTitle>
            <CardDescription>
              {weak?.analysis
                ? weak.analysis.summary
                : t("A IA analisa os cards que você mais erra e mostra os temas que pedem atenção.")}
            </CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={onOpenWeakSpots}>
            {weak?.analysis ? t("Ver tudo") : t("Descobrir")}
          </Button>
        </CardHeader>
        {weak?.analysis && weak.analysis.themes.length > 0 && (
          <CardContent className="flex flex-wrap gap-2">
            {weak.analysis.themes.slice(0, 4).map((theme) => (
              <span key={theme.title} className="rounded-lg border bg-amber-500/5 px-3 py-1.5 text-sm">
                {theme.title}
              </span>
            ))}
          </CardContent>
        )}
      </Card>

      <section className="grid gap-3" aria-label={t("Seu progresso")}>
        <LevelCard onOpenAchievements={onOpenAchievements} />

        {showStats && (
          <div className={cn("grid gap-3", connected ? "sm:grid-cols-3" : "sm:grid-cols-1")}>
            {connected && (
              <>
                <StatTile icon={RotateCcwIcon} label={t("Revisões hoje")} value={today.toLocaleString(lang)} />
                <StatTile
                  icon={FlameIcon}
                  label={t("Sequência")}
                  value={streak === 1 ? t("1 dia") : t("{n} dias", { n: streak })}
                  hint={streak > 0 ? t("dias seguidos estudando") : t("revise hoje para começar")}
                />
              </>
            )}
            <StatTile
              icon={SparklesIcon}
              label={t("Cards criados")}
              value={createdThisWeek.toLocaleString(lang)}
              hint={t("nos últimos 7 dias")}
            />
          </div>
        )}

        {connected && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("Revisões nos últimos 30 dias")}</CardTitle>
              <CardDescription>{t("Contadas pelo próprio Anki.")}</CardDescription>
            </CardHeader>
            <CardContent>{isPending ? <Skeleton className="h-44 w-full" /> : <ReviewsChart days={days} />}</CardContent>
          </Card>
        )}
      </section>

      {tabs.length > 0 && decksWithoutTab.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm">
          <LayersIcon className="size-5 text-primary" />
          <p className="min-w-0 flex-1">
            {decksWithoutTab.length === 1
              ? t("O baralho {deck} ainda não tem aba.", { deck: decksWithoutTab[0]?.root ?? "" })
              : t("{n} baralhos do seu Anki ainda não têm aba.", { n: decksWithoutTab.length })}{" "}
            {t("A IA lê cada um e cria a aba com o prompt certo.")}
          </p>
          <Button size="sm" onClick={onImportDecks}>
            {t("Transformar em abas")}
          </Button>
        </div>
      )}
    </div>
  );
}
