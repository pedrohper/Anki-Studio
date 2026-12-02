"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Loader2Icon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useLang, useLocale, useSetLocale, useT } from "@/components/app/common/i18n-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useImportBackup, useImportWords } from "@/hooks/use-data-import";
import { useAnkiClient, useAnkiStatus, useAppConfig, useKnownWords } from "@/hooks/use-studio";
import { exportBackup } from "@/lib/client/backup";
import * as db from "@/lib/client/db";
import { downloadJson } from "@/lib/client/files";
import { setProviderKey, updateSettings, useSettings } from "@/lib/client/settings";
import { defaultVocabDeck } from "@/lib/default-tabs";
import { isLocale, LOCALE_NAMES, LOCALES } from "@/lib/i18n/core";
import { PROVIDER_LIST } from "@/lib/llm/providers";
import { AnkiSetupGuide } from "../anki/anki-setup-guide";
import { KeyField } from "../llm/key-field";
import { ModelPicker } from "../llm/model-picker";
import { CostMeter, ProviderFacts } from "../llm/provider-facts";
import { PhoneAccess } from "./phone-access";
import { PrivacyNotice } from "./privacy-notice";
import { ReminderSettings } from "./reminder-settings";
import { TtsKeys } from "./tts-keys";
import { UsagePanel } from "./usage-panel";

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  const t = useT();
  return (
    <section className="grid gap-3">
      <div>
        <h3 className="font-medium">{t(title)}</h3>
        {description && <p className="text-muted-foreground text-sm">{t(description)}</p>}
      </div>
      {children}
    </section>
  );
}

export function SettingsDialog({
  open,
  onOpenChange,
  initialTab = "geral",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Sub-aba aberta ao abrir o diálogo (ex.: "ia" quando o upgrade sugere usar a própria chave). */
  initialTab?: string;
}) {
  const t = useT();
  const lang = useLang();
  const locale = useLocale();
  const setLocale = useSetLocale();
  const id = useId();
  const settings = useSettings();
  const queryClient = useQueryClient();
  const { data: config } = useAppConfig();
  const { data: anki, refetch: refetchAnki, isFetching } = useAnkiStatus();
  const { mode } = useAnkiClient();
  const { data: knownWords = [] } = useKnownWords();
  const [deckForWords, setDeckForWords] = useState(defaultVocabDeck(locale));
  const wordsFile = useRef<HTMLInputElement>(null);
  const backupFile = useRef<HTMLInputElement>(null);

  const invalidateAll = () => queryClient.invalidateQueries();

  const importWords = useImportWords();
  const restore = useImportBackup();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="h-[min(92vh,780px)] content-start overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("Configurações")}</DialogTitle>
          <DialogDescription>
            {config?.sharedData
              ? t(
                  "Seus dados ficam no seu PC: o PC e o celular veem as mesmas abas, histórico e conquistas. Chaves e preferências ficam em cada aparelho.",
                )
              : t("Tudo fica salvo só neste navegador. Não existe conta nem banco de dados no servidor.")}
          </DialogDescription>
        </DialogHeader>

        {/* Sub-abas: o menu ficou grande demais para uma página só. */}
        <Tabs key={initialTab} defaultValue={initialTab} className="gap-4">
          <TabsList className="sticky top-0 z-10 w-full">
            <TabsTrigger value="geral">{t("Geral")}</TabsTrigger>
            <TabsTrigger value="ia">{t("IA")}</TabsTrigger>
            <TabsTrigger value="anki">Anki</TabsTrigger>
            <TabsTrigger value="celular">{t("Celular")}</TabsTrigger>
          </TabsList>
          <TabsContent value="geral" className="grid gap-6 pt-2">
            <Section
              title="Idioma"
              description="Idioma da interface e dos textos da IA. Os cards seguem o idioma de cada aba."
            >
              <Select
                value={locale}
                items={LOCALE_NAMES}
                onValueChange={(value) => {
                  if (isLocale(value) && value !== locale) setLocale(value);
                }}
              >
                <SelectTrigger aria-label={t("Idioma")} className="w-56" data-testid="language-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LOCALES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {LOCALE_NAMES[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Section>

            <Separator />

            <Section title="Seu nome" description="Usado no cumprimento da tela Início.">
              <Input
                aria-label={t("Seu nome")}
                className="max-w-xs"
                maxLength={40}
                placeholder={t("Como você quer ser chamado?")}
                value={settings.userName}
                onChange={(event) => updateSettings({ userName: event.target.value })}
              />
            </Section>

            <Separator />

            <Section
              title="Backup"
              description="Abas, biblioteca de contexto, histórico e vocabulário num arquivo só, para trocar de navegador ou computador."
            >
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () =>
                    downloadJson(
                      await exportBackup(),
                      `anki-studio-backup-${new Date().toISOString().slice(0, 10)}.json`,
                    )
                  }
                >
                  {t("Exportar backup")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => backupFile.current?.click()}
                  disabled={restore.isPending}
                >
                  {t("Importar backup")}
                </Button>
              </div>
              <input
                ref={backupFile}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) restore.mutate(file);
                  event.target.value = "";
                }}
              />
            </Section>

            <Separator />

            <Section
              title="Configuração inicial"
              description="Reveja o passo a passo de chave, Anki, dados e primeira aba."
            >
              <div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onOpenChange(false);
                    updateSettings({ onboardingDone: false });
                  }}
                >
                  {t("Abrir o guia de configuração")}
                </Button>
              </div>
            </Section>
          </TabsContent>
          <TabsContent value="ia" className="grid gap-6 pt-2">
            <Section
              title="Modelos de IA"
              description="Escolha quem gera os cards e, se quiser, um segundo modelo que revisa o trabalho do primeiro. Cada aba pode trocar isso."
            >
              <ModelPicker
                value={settings.generator}
                onChange={(generator) => updateSettings({ generator })}
                label={t("Gera com")}
              />
              <Label className="flex items-center gap-2 font-normal text-sm">
                <Switch
                  checked={Boolean(settings.reviewer)}
                  onCheckedChange={(checked) =>
                    updateSettings({
                      reviewer: checked
                        ? { provider: settings.generator.provider === "openai" ? "gemini" : "openai", model: "" }
                        : null,
                    })
                  }
                />
                {t("Revisar os cards com um segundo modelo")}
              </Label>
              {settings.reviewer && (
                <ModelPicker
                  value={settings.reviewer}
                  onChange={(reviewer) => updateSettings({ reviewer })}
                  label={t("Revisa com")}
                />
              )}
            </Section>

            <Separator />

            <Section
              title="Chaves dos provedores"
              description="Ficam guardadas só neste navegador. A cada pedido, a chave passa pelo servidor do Anki Studio até o provedor, sem ser guardada."
            >
              <div className="grid gap-2">
                {PROVIDER_LIST.filter((provider) => !provider.keyless).map((provider) => {
                  const serverKey = config?.providers.find((item) => item.id === provider.id)?.serverKey;
                  const saved = Boolean(settings.providerKeys[provider.id]);
                  return (
                    <details key={provider.id} className="group rounded-lg border px-3 py-2">
                      <summary className="flex cursor-pointer items-center gap-2 text-sm">
                        <span className="font-medium">{provider.name}</span>
                        <CostMeter tier={provider.costTier} />
                        <span className="text-muted-foreground text-xs">
                          · {saved ? t("chave salva") : serverKey ? t("chave do servidor") : t("sem chave")}
                        </span>
                      </summary>
                      <div className="grid gap-2 pt-3">
                        <ProviderFacts provider={provider.id} />
                        <KeyField provider={provider.id} />
                        {saved && (
                          <Button
                            variant="ghost"
                            size="xs"
                            className="justify-self-start"
                            onClick={() => setProviderKey(provider.id, "")}
                          >
                            {t("Remover chave")}
                          </Button>
                        )}
                      </div>
                    </details>
                  );
                })}
              </div>
              <Label className="flex items-center gap-2 font-normal text-sm">
                <Switch
                  checked={settings.rememberKey}
                  onCheckedChange={(checked) => updateSettings({ rememberKey: checked })}
                />
                {t("Lembrar as chaves neste navegador")}
              </Label>
              <PrivacyNotice />
            </Section>

            <Separator />

            <Section
              title="Vozes do áudio"
              description="O Edge é grátis e não precisa de chave. Com a chave de um destes provedores, as vozes dele aparecem no seletor de voz de cada aba."
            >
              <TtsKeys />
            </Section>

            <Separator />

            <Section title="Gastos com IA" description="Quanto cada provedor já custou, por mês.">
              <UsagePanel />
            </Section>
          </TabsContent>
          <TabsContent value="anki" className="grid gap-6 pt-2">
            <Section
              title="Conexão com o Anki"
              description="Precisa do Anki Desktop aberto com o add-on AnkiConnect (código 2055492159). Sem ele, use o botão “Baixar .apkg”."
            >
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className={anki?.connected ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}>
                  {anki?.connected
                    ? t("Conectado · {n} baralhos", { n: anki.decks.length })
                    : t(anki?.error ?? "Desconectado")}
                </span>
                <span className="text-muted-foreground">
                  · {t("modo")}{" "}
                  {mode === "proxy"
                    ? t("local (via servidor)")
                    : mode === "auto"
                      ? t("automático (servidor ou navegador)")
                      : t("direto do navegador")}
                </span>
                <Button size="sm" variant="outline" onClick={() => refetchAnki()} disabled={isFetching}>
                  {isFetching ? <Loader2Icon className="animate-spin" /> : null} {t("Testar")}
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-anki-mode`}>{t("Modo de conexão")}</Label>
                  <Select
                    value={settings.ankiMode}
                    items={{ auto: t("Automático"), direct: t("Direto do navegador"), proxy: t("Via servidor local") }}
                    onValueChange={(value) => {
                      if (value === "auto" || value === "direct" || value === "proxy") {
                        updateSettings({ ankiMode: value });
                      }
                    }}
                  >
                    <SelectTrigger id={`${id}-anki-mode`} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">{t("Automático")}</SelectItem>
                      <SelectItem value="direct">{t("Direto do navegador")}</SelectItem>
                      <SelectItem value="proxy" disabled={!config?.ankiProxyEnabled}>
                        {t("Via servidor local")}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-anki-url`}>{t("Endereço do AnkiConnect")}</Label>
                  <Input
                    id={`${id}-anki-url`}
                    value={settings.ankiUrl}
                    onChange={(event) => updateSettings({ ankiUrl: event.target.value })}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-anki-key`}>{t("Chave do AnkiConnect (opcional)")}</Label>
                  <Input
                    id={`${id}-anki-key`}
                    type="password"
                    value={settings.ankiKey}
                    onChange={(event) => updateSettings({ ankiKey: event.target.value })}
                  />
                </div>
              </div>
              <Label className="flex items-center gap-2 font-normal text-sm">
                <Switch
                  checked={settings.autoSyncAnkiWeb}
                  onCheckedChange={(checked) => updateSettings({ autoSyncAnkiWeb: checked })}
                />
                {t("Sincronizar com o AnkiWeb depois de enviar (os cards aparecem no celular)")}
              </Label>
              {!anki?.connected && (
                <details className="rounded-lg bg-muted/60 p-3 text-sm" open>
                  <summary className="cursor-pointer font-medium">{t("Passo a passo: instalar o AnkiConnect")}</summary>
                  <AnkiSetupGuide mode={mode} className="mt-4" liveCheck />
                </details>
              )}
            </Section>

            <Separator />

            <Section
              title="Vocabulário conhecido"
              description={t(
                "{n} palavras. As abas com i+1 usam essa lista para montar frases em que só a palavra nova é desconhecida.",
                { n: knownWords.length.toLocaleString(lang) },
              )}
            >
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => wordsFile.current?.click()}
                  disabled={importWords.isPending}
                >
                  {t("Importar de um .txt")}
                </Button>
                <div className="flex gap-2">
                  <Input
                    aria-label={t("Baralho de onde importar palavras")}
                    className="h-7 w-40"
                    list={`${id}-word-decks`}
                    value={deckForWords}
                    onChange={(event) => setDeckForWords(event.target.value)}
                  />
                  <datalist id={`${id}-word-decks`}>
                    {anki?.decks.map((deck) => (
                      <option key={deck} value={deck} />
                    ))}
                  </datalist>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!anki?.connected || importWords.isPending}
                    onClick={() => importWords.mutate({ kind: "deck", deckName: deckForWords })}
                  >
                    {importWords.isPending ? <Loader2Icon className="animate-spin" /> : null} {t("Importar do baralho")}
                  </Button>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={knownWords.length === 0}
                  onClick={async () => {
                    if (!window.confirm(t("Apagar todo o vocabulário conhecido?"))) return;
                    await db.clearKnownWords();
                    await invalidateAll();
                  }}
                >
                  {t("Limpar")}
                </Button>
              </div>
              <input
                ref={wordsFile}
                type="file"
                accept=".txt,text/plain"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) importWords.mutate({ kind: "file", file });
                  event.target.value = "";
                }}
              />
            </Section>
          </TabsContent>
          <TabsContent value="celular" className="grid gap-6 pt-2">
            {config?.lanAccess && (
              <>
                <Section
                  title="Lembrete diário"
                  description="Uma notificação no horário que você escolher, com os cards de hoje e a sua sequência."
                >
                  <ReminderSettings open={open} />
                </Section>

                <Separator />
              </>
            )}

            <Section
              title="Abrir no celular"
              description="Use o Anki Studio no celular: pelo Wi-Fi de casa ou, com PIN, de qualquer lugar."
            >
              <PhoneAccess open={open} />
            </Section>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
