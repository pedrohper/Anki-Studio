"use client";

import { ExternalLinkIcon, GiftIcon, KeyRoundIcon } from "lucide-react";
import { useT } from "@/components/app/common/i18n-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAppConfig } from "@/hooks/use-studio";
import { updateSettings } from "@/lib/client/settings";
import { PROVIDER_LIST, PROVIDERS, type ProviderId, RECOMMENDED_COMBO } from "@/lib/llm/providers";
import { cn } from "@/lib/utils";
import { KeyField } from "./key-field";
import { ProviderFacts } from "./provider-facts";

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
  onCancel,
  className,
}: {
  provider: ProviderId;
  /** Voltou sem chave: versão compacta, sem o passo a passo. */
  returning?: boolean;
  /** A aba fixou um provedor próprio: não oferece trocar por aqui. */
  canSwitchProvider?: boolean;
  onCancel?: () => void;
  className?: string;
}) {
  const t = useT();
  const info = PROVIDERS[provider];
  const { data: config } = useAppConfig();
  const providers = PROVIDER_LIST.filter(
    (item) => !item.keyless && (config?.providers.find((status) => status.id === item.id)?.enabled ?? !item.localOnly),
  );
  const choose = (id: ProviderId) => updateSettings({ generator: { provider: id, model: "" } });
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
          {t("Seus cards são gerados com a sua própria chave. Ela fica só neste navegador.")}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <KeyField key={provider} provider={provider} size="lg" showRemember autoFocus={!returning} />
        {!returning && provider === "deepseek" && (
          <details className="rounded-lg border bg-background p-3" open>
            <summary className="cursor-pointer font-medium text-sm">{t("Ainda não tem chave? 3 passos")}</summary>
            <DeepSeekGuide className="mt-3" />
            <p className="mt-3 text-sm text-muted-foreground">
              {t("DeepSeek + Groq: {cost} a cada 100 materiais (≈ 1 centavo por material).", {
                cost: t(RECOMMENDED_COMBO.costPer100),
              })}
            </p>
          </details>
        )}
        {!returning && <ProviderFacts provider={provider} />}
        {canSwitchProvider && (
          <>
            {!returning && <FreeTierHint current={provider} onChoose={choose} />}
            <details className="rounded-lg border bg-background p-3">
              <summary className="cursor-pointer text-sm font-medium">{t("Escolher outro provedor")}</summary>
              <div className="mt-3 flex flex-wrap gap-2">
                {providers.map((item) => (
                  <Button
                    key={item.id}
                    size="sm"
                    variant="outline"
                    aria-pressed={item.id === provider}
                    onClick={() => choose(item.id)}
                  >
                    {item.name}
                  </Button>
                ))}
              </div>
            </details>
          </>
        )}
        {onCancel && (
          <Button size="sm" variant="ghost" className="justify-self-end" onClick={onCancel}>
            {t("Agora não")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
