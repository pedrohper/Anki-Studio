"use client";

import { ExternalLinkIcon, GiftIcon, KeyRoundIcon, SettingsIcon } from "lucide-react";
import { useT } from "@/components/app/common/i18n-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { updateSettings } from "@/lib/client/settings";
import { PROVIDERS, type ProviderId } from "@/lib/llm/providers";
import type { KeyCheckResponse } from "@/lib/schemas/api";
import { cn } from "@/lib/utils";
import { KeyField } from "./key-field";

/** Provedores com plano gratuito, sugeridos para "testar sem pagar". */
const FREE_PROVIDERS: ProviderId[] = ["gemini", "groq"];

/** Como conseguir uma chave da DeepSeek, em 3 passos para quem nunca viu uma "API key". */
export function DeepSeekGuide({ className }: { className?: string }) {
  const t = useT();
  const steps = [
    { text: t("Crie uma conta na DeepSeek"), href: "https://platform.deepseek.com/sign_up" },
    {
      text: t("Adicione US$ 2 de crédito (dá para centenas de materiais)"),
      href: "https://platform.deepseek.com/top_up",
    },
    { text: t("Crie a chave e copie para cá"), href: PROVIDERS.deepseek.keyUrl },
  ];
  return (
    <ol className={cn("grid gap-2 text-sm", className)} data-testid="deepseek-guide">
      {steps.map((step, index) => (
        <li key={step.href} className="flex items-center gap-3">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 font-semibold text-primary text-xs">
            {index + 1}
          </span>
          <a
            className="inline-flex items-center gap-1 hover:text-primary hover:underline"
            href={step.href}
            target="_blank"
            rel="noreferrer"
          >
            {step.text} <ExternalLinkIcon className="size-3" />
          </a>
        </li>
      ))}
    </ol>
  );
}

/** "Quer testar sem pagar?": Gemini e Groq têm plano gratuito. */
export function FreeTierHint({ current, onChoose }: { current: ProviderId; onChoose: (id: ProviderId) => void }) {
  const t = useT();
  const options = FREE_PROVIDERS.filter((id) => id !== current);
  if (options.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <GiftIcon className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
      <span className="min-w-0 flex-1 text-muted-foreground">
        {t("Quer testar sem pagar? Gemini e Groq têm plano gratuito.")}
      </span>
      {options.map((id) => (
        <Button key={id} size="xs" variant="outline" onClick={() => onChoose(id)}>
          {t("Usar {name}", { name: PROVIDERS[id].name })}
        </Button>
      ))}
    </div>
  );
}

/**
 * Cartão de um campo só para colar a chave da IA, sem ir às Configurações.
 * Aparece no primeiro "Gerar" de quem ainda não tem chave e no topo do estúdio
 * para quem volta e perdeu a chave da sessão anterior.
 */
export function InlineKeyCard({
  provider,
  returning = false,
  canSwitchProvider = true,
  onValid,
  onOpenSettings,
  onCancel,
  className,
}: {
  provider: ProviderId;
  /** Já salvou uma chave antes: texto de "cole de novo", sem o passo a passo. */
  returning?: boolean;
  /** A aba fixou um provedor próprio: não oferece trocar por aqui. */
  canSwitchProvider?: boolean;
  onValid?: (result: KeyCheckResponse) => void;
  onOpenSettings?: () => void;
  onCancel?: () => void;
  className?: string;
}) {
  const t = useT();
  const info = PROVIDERS[provider];
  return (
    <Card className={cn("border-primary/30 bg-primary/5", className)} data-testid="inline-key-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRoundIcon className="size-4 text-primary" />
          {returning
            ? t("Cole sua chave da {name} para continuar", { name: info.name })
            : t("Falta só a chave da IA ({name})", { name: info.name })}
        </CardTitle>
        <CardDescription>
          {returning
            ? t("A chave da última visita não ficou salva neste navegador.")
            : t("Seus cards são gerados com a sua própria chave. Ela fica só neste navegador.")}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <KeyField provider={provider} size="lg" showRemember autoFocus={!returning} onValid={onValid} />
        {!returning && provider === "deepseek" && (
          <details className="rounded-lg border bg-background p-3" open>
            <summary className="cursor-pointer font-medium text-sm">{t("Ainda não tem chave? 3 passos")}</summary>
            <DeepSeekGuide className="mt-3" />
          </details>
        )}
        {canSwitchProvider && (
          <FreeTierHint
            current={provider}
            onChoose={(id) => updateSettings({ generator: { provider: id, model: "" } })}
          />
        )}
        {(onOpenSettings || onCancel) && (
          <div className="flex flex-wrap justify-end gap-2">
            {onCancel && (
              <Button size="sm" variant="ghost" onClick={onCancel}>
                {t("Agora não")}
              </Button>
            )}
            {onOpenSettings && (
              <Button size="sm" variant="ghost" onClick={onOpenSettings}>
                <SettingsIcon /> {t("Outros provedores")}
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
