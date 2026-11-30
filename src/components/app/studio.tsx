"use client";

import {
  HistoryIcon,
  HomeIcon,
  KeyRoundIcon,
  LayersIcon,
  PlusIcon,
  SettingsIcon,
  TargetIcon,
  TrophyIcon,
  UploadIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/app/common/i18n-provider";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useReviewDrafts } from "@/hooks/use-review-drafts";
import { useEffectiveModels, useHasAiAccess, useSaveTab, useTabs } from "@/hooks/use-studio";
import { tabFromExport } from "@/lib/client/backup";
import { updateSettings, useIsClient, useSettings } from "@/lib/client/settings";
import { toast } from "@/lib/client/toast";
import { PROVIDERS } from "@/lib/llm/providers";
import type { Tab } from "@/lib/schemas/tab";
import { SITE_LINKS } from "@/lib/site";
import { cn } from "@/lib/utils";
import { AnkiConnectDialog } from "./anki/anki-connect-dialog";
import { AnkiStatus } from "./anki/anki-status";
import { DeckImportDialog } from "./anki/deck-import-dialog";
import type { GenerationDraft } from "./cards/material-input";
import { Logo } from "./common/logo";
import { ThemeToggle } from "./common/theme-toggle";
import { AchievementsView } from "./game/achievements-view";
import { GameWatcher } from "./game/game-watcher";
import { HomeView } from "./home/home-view";
import { Onboarding, type OnboardingResult } from "./onboarding/onboarding";
import { SettingsDialog } from "./settings/settings-dialog";
import { HistorySheet } from "./tabs/history-sheet";
import { TabEditorDialog } from "./tabs/tab-editor-dialog";
import { type AutoDraft, TabWorkspace } from "./tabs/tab-workspace";
import { WeakSpotsView } from "./weak-spots/weak-spots-view";

const ACTIVE_TAB_KEY = "anki-studio:active-tab";
/** Telas que não são abas. */
const HOME = "home";
const WEAK = "weak";
const ACHIEVEMENTS = "achievements";

function readActiveTab(): string | null {
  try {
    return localStorage.getItem(ACTIVE_TAB_KEY);
  } catch {
    return null;
  }
}

export function Studio() {
  const t = useT();
  const { data: tabs, isPending, isError: tabsFailed, refetch: refetchTabs } = useTabs();
  const saveTab = useSaveTab();
  const drafts = useReviewDrafts();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** Passo a passo de como instalar o AnkiConnect. */
  const [ankiHelpOpen, setAnkiHelpOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [importingDecks, setImportingDecks] = useState(false);
  /** Material mandado da tela Início/Pontos fracos para gerar numa aba. */
  const [autoDrafts, setAutoDrafts] = useState<Record<string, AutoDraft | undefined>>({});
  const importInput = useRef<HTMLInputElement>(null);
  const isClient = useIsClient();
  const { onboardingDone } = useSettings();
  // Só decide depois de montar no navegador, para não piscar o onboarding para quem já configurou.
  const showOnboarding = isClient && !onboardingDone;

  function finishOnboarding({ tab }: OnboardingResult) {
    updateSettings({ onboardingDone: true });
    if (tab === "new") setCreating(true);
    else if (tab === "import") setImportingDecks(true);
    else if (tab) selectTab(tab);
    else selectTab(HOME);
  }

  useEffect(() => {
    if (!tabs) return;
    if (
      activeId === HOME ||
      activeId === WEAK ||
      activeId === ACHIEVEMENTS ||
      (activeId && tabs.some((tab) => tab.id === activeId))
    )
      return;
    const stored = readActiveTab();
    setActiveId(stored === WEAK || stored === ACHIEVEMENTS || tabs.some((tab) => tab.id === stored) ? stored : HOME);
  }, [tabs, activeId]);

  /** Abre a aba e já gera os cards com o material recebido. */
  const sendToTab = (tabId: string, draft: GenerationDraft) => {
    setAutoDrafts((current) => ({ ...current, [tabId]: { draft, status: "queued" } }));
    selectTab(tabId);
  };

  const selectTab = (id: string) => {
    setActiveId(id);
    if (id !== HOME && id !== WEAK && id !== ACHIEVEMENTS) {
      drafts.ensureTabLoaded(id);
    }
    try {
      localStorage.setItem(ACTIVE_TAB_KEY, id);
    } catch {
      // sem armazenamento: só não lembra a última aba
    }
  };

  const activeTab = tabs?.find((tab) => tab.id === activeId);
  const activeTabId = activeTab?.id;
  const { ensureTabLoaded } = drafts;
  useEffect(() => {
    if (activeTabId) ensureTabLoaded(activeTabId);
  }, [activeTabId, ensureTabLoaded]);
  const hasAi = useHasAiAccess(activeTab);
  const { generator } = useEffectiveModels(activeTab);

  async function importTabFile(file: File) {
    try {
      const tab = tabFromExport(JSON.parse(await file.text()));
      await saveTab.mutateAsync(tab);
      selectTab(tab.id);
      toast.success(`Aba "${tab.name}" importada.`);
    } catch {
      toast.error("Esse arquivo não é uma aba válida do Anki Studio.");
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4">
          <Logo />
          <div className="ml-auto flex items-center gap-1">
            <AnkiStatus onOpenHelp={() => setAnkiHelpOpen(true)} />
            <Button variant="ghost" size="icon" aria-label={t("Histórico")} onClick={() => setHistoryOpen(true)}>
              <HistoryIcon />
            </Button>
            <Button variant="ghost" size="icon" aria-label={t("Configurações")} onClick={() => setSettingsOpen(true)}>
              <SettingsIcon />
            </Button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-7xl flex-1 gap-6 px-4 py-6 md:grid-cols-[15rem_1fr]">
        <nav aria-label={t("Abas de estudo")} className="min-w-0 md:sticky md:top-20 md:self-start">
          <ul className="mb-1 flex gap-1 overflow-x-auto md:mb-4 md:flex-col md:overflow-visible">
            {[
              { id: HOME, label: t("Início"), icon: HomeIcon },
              { id: WEAK, label: t("Pontos fracos"), icon: TargetIcon },
              { id: ACHIEVEMENTS, label: t("Conquistas"), icon: TrophyIcon },
            ].map((item) => (
              <li key={item.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => selectTab(item.id)}
                  aria-current={activeId === item.id ? "page" : undefined}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                    activeId === item.id
                      ? "bg-secondary font-medium"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <item.icon className="size-4" /> {item.label}
                </button>
              </li>
            ))}
          </ul>
          <div className="mb-2 hidden items-center justify-between px-2 md:flex">
            <span className="font-medium text-muted-foreground text-xs uppercase tracking-wide">{t("Suas abas")}</span>
          </div>
          <ul className="flex gap-1 overflow-x-auto pb-2 md:flex-col md:overflow-visible md:pb-0">
            {isPending && (
              <li>
                <Skeleton className="h-9 w-40 md:w-full" />
              </li>
            )}
            {tabs?.map((tab) => (
              <li key={tab.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => selectTab(tab.id)}
                  aria-current={tab.id === activeId ? "page" : undefined}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                    tab.id === activeId
                      ? "bg-secondary font-medium"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <span aria-hidden>{tab.emoji}</span>
                  <span className="truncate">{tab.name}</span>
                  {drafts.hasTabActivity(tab.id) && (
                    <span
                      className="ml-auto size-1.5 shrink-0 rounded-full bg-primary"
                      title={t("Revisão em andamento")}
                    />
                  )}
                </button>
              </li>
            ))}
            <li className="shrink-0">
              <Button
                variant="ghost"
                className="w-full justify-start text-muted-foreground"
                onClick={() => setCreating(true)}
              >
                <PlusIcon /> {t("Nova aba")}
              </Button>
            </li>
            <li className="shrink-0">
              <Button
                variant="ghost"
                className="w-full justify-start text-muted-foreground"
                onClick={() => importInput.current?.click()}
              >
                <UploadIcon /> {t("Importar aba")}
              </Button>
            </li>
            <li className="shrink-0">
              <Button
                variant="ghost"
                className="w-full justify-start text-muted-foreground"
                onClick={() => setImportingDecks(true)}
              >
                <LayersIcon /> {t("Baralhos do Anki")}
              </Button>
            </li>
          </ul>
          <input
            ref={importInput}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importTabFile(file);
              event.target.value = "";
            }}
          />
        </nav>

        <main className="grid min-w-0 content-start gap-6">
          {!hasAi && (
            <Alert>
              <KeyRoundIcon />
              <AlertTitle>
                {t("Configure a sua IA ({provider})", { provider: PROVIDERS[generator.provider].name })}
              </AlertTitle>
              <AlertDescription>
                {t(
                  "A geração de cards usa a sua própria chave, que fica só no seu navegador. Dá para escolher entre DeepSeek, OpenAI, Gemini, OpenRouter, Groq e Mistral.",
                )}
              </AlertDescription>
              <AlertAction>
                <Button size="sm" onClick={() => setSettingsOpen(true)}>
                  {t("Configurar")}
                </Button>
              </AlertAction>
            </Alert>
          )}

          {tabsFailed && !tabs ? (
            <Alert variant="destructive">
              <AlertTitle>{t("Não consegui carregar suas abas")}</AlertTitle>
              <AlertDescription>{t("Tente acessar o armazenamento novamente.")}</AlertDescription>
              <AlertAction>
                <Button variant="outline" size="sm" onClick={() => void refetchTabs()}>
                  {t("Tentar novamente")}
                </Button>
              </AlertAction>
            </Alert>
          ) : activeId === HOME ? (
            <HomeView
              onOpenTab={selectTab}
              onRouted={sendToTab}
              onOpenWeakSpots={() => selectTab(WEAK)}
              onOpenAchievements={() => selectTab(ACHIEVEMENTS)}
              onOpenAnkiHelp={() => setAnkiHelpOpen(true)}
              onImportDecks={() => setImportingDecks(true)}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          ) : activeId === WEAK ? (
            <WeakSpotsView onReinforce={sendToTab} />
          ) : activeId === ACHIEVEMENTS ? (
            <AchievementsView />
          ) : activeTab ? (
            <TabWorkspace
              key={activeTab.id}
              tab={activeTab}
              draftSnapshot={drafts.getTabSnapshot(activeTab.id)}
              onReviewChange={(updater) => drafts.changeReview(activeTab.id, updater)}
              onRetryLoadDraft={() => drafts.retryLoadDraft(activeTab.id)}
              onResumeDraft={() => {
                const currentAuto = autoDrafts[activeTab.id];
                if (currentAuto?.status === "queued") {
                  setAutoDrafts((current) => ({
                    ...current,
                    [activeTab.id]: { draft: currentAuto.draft, status: "paused" },
                  }));
                }
                drafts.resumeDraft(activeTab.id);
              }}
              onDiscardDraft={() => {
                drafts.discardDraft(activeTab.id);
              }}
              onRetrySyncDraft={() => drafts.retrySync(activeTab.id)}
              onPrepareTabRemoval={() => drafts.prepareTabRemoval(activeTab.id)}
              onFinalizeTabRemoval={() => {
                drafts.finalizeTabRemoval(activeTab.id);
                selectTab(HOME);
              }}
              onTabCreated={(tab: Tab) => selectTab(tab.id)}
              autoDraft={autoDrafts[activeTab.id]}
              onAutoDraftStatus={(draft, status) =>
                setAutoDrafts((current) =>
                  current[activeTab.id]?.draft === draft
                    ? { ...current, [activeTab.id]: status === "done" ? undefined : { draft, status } }
                    : current,
                )
              }
            />
          ) : (
            !isPending && (
              <div className="grid place-items-center gap-3 rounded-xl border border-dashed p-12 text-center">
                <p className="font-medium">{t("Nenhuma aba ainda")}</p>
                <Button onClick={() => setCreating(true)}>
                  <PlusIcon /> {t("Criar a primeira aba")}
                </Button>
              </div>
            )
          )}
        </main>
      </div>

      <footer className="border-t py-5 text-muted-foreground text-xs">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4">
          <span>
            Anki Studio · {t("feito por")} <span className="text-foreground">{SITE_LINKS.author}</span> ·{" "}
            {t("código aberto (MIT)")}
          </span>
          <nav aria-label={t("Links do autor")} className="flex items-center gap-4">
            <a
              className="hover:text-foreground hover:underline"
              href={SITE_LINKS.github}
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
            <a
              className="hover:text-foreground hover:underline"
              href={SITE_LINKS.linkedin}
              target="_blank"
              rel="noreferrer"
            >
              LinkedIn
            </a>
            <a
              className="hover:text-foreground hover:underline"
              href={SITE_LINKS.repo}
              target="_blank"
              rel="noreferrer"
            >
              {t("Código-fonte")}
            </a>
          </nav>
        </div>
      </footer>

      <AnkiConnectDialog open={ankiHelpOpen} onOpenChange={setAnkiHelpOpen} />
      {showOnboarding && <Onboarding onFinish={finishOnboarding} />}
      {isClient && onboardingDone && <GameWatcher />}
      <TabEditorDialog open={creating} onOpenChange={setCreating} onSaved={(tab) => selectTab(tab.id)} />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      <HistorySheet open={historyOpen} onOpenChange={setHistoryOpen} />
      <DeckImportDialog
        open={importingDecks}
        onOpenChange={setImportingDecks}
        onCreated={(created) => created[0] && selectTab(created[0].id)}
      />
    </div>
  );
}
