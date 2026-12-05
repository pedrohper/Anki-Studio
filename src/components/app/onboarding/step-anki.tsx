"use client";

import { CheckCircle2Icon, LayersIcon } from "lucide-react";
import { forwardRef, useId } from "react";
import { useT } from "@/components/app/common/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAnkiClient, useAnkiStatus } from "@/hooks/use-studio";
import { updateSettings, useSettings } from "@/lib/client/settings";
import { AnkiSetupGuide } from "../anki/anki-setup-guide";
import { StepHeader } from "./step-header";

export const StepAnki = forwardRef<HTMLHeadingElement>(function StepAnki(_props, ref) {
  const t = useT();
  const id = useId();
  const settings = useSettings();
  const { mode } = useAnkiClient();
  const { data: anki } = useAnkiStatus();

  return (
    <div className="grid gap-8">
      <StepHeader
        ref={ref}
        icon={LayersIcon}
        eyebrow="Anki"
        title="Conecte o seu Anki"
        description="Com o Anki Desktop aberto, os cards vão direto para os seus baralhos. É opcional: sem ele, você baixa um arquivo .apkg e importa quando quiser (até no celular)."
      />

      {anki?.connected ? (
        <output
          aria-live="polite"
          data-testid="onboarding-anki-status"
          className="grid gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4"
        >
          <p className="flex items-center gap-3 font-medium text-sm">
            <CheckCircle2Icon className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            {t("Anki conectado · {n} baralhos encontrados", { n: anki.decks.length })}
          </p>
          {anki.decks.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {anki.decks.slice(0, 8).map((deck) => (
                <Badge key={deck} variant="secondary">
                  {deck}
                </Badge>
              ))}
              {anki.decks.length > 8 && <Badge variant="outline">+{anki.decks.length - 8}</Badge>}
            </div>
          )}
        </output>
      ) : (
        <AnkiSetupGuide mode={mode} liveCheck />
      )}

      <details className="group rounded-xl border p-4 text-sm">
        <summary className="cursor-pointer font-medium text-muted-foreground group-open:mb-3">
          {t("Opções avançadas")}
        </summary>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-url`}>{t("Endereço do AnkiConnect")}</Label>
            <Input
              id={`${id}-url`}
              value={settings.ankiUrl}
              onChange={(event) => updateSettings({ ankiUrl: event.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-key`}>{t("Chave do AnkiConnect (se configurou uma)")}</Label>
            <Input
              id={`${id}-key`}
              type="password"
              value={settings.ankiKey}
              onChange={(event) => updateSettings({ ankiKey: event.target.value })}
            />
          </div>
        </div>
      </details>
    </div>
  );
});
