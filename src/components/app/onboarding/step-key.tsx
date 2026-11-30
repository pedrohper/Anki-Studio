"use client";

import { CheckCircle2Icon, CheckIcon, LightbulbIcon, SparklesIcon } from "lucide-react";
import { forwardRef, useEffect } from "react";
import { useT } from "@/components/app/common/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useAppConfig, useModelList, useProviderAccess } from "@/hooks/use-studio";
import { getSettings, updateSettings, useSettings } from "@/lib/client/settings";
import {
  type ModelRef,
  PROVIDER_LIST,
  PROVIDERS,
  type ProviderId,
  RECOMMENDED_COMBO,
  suggestModel,
} from "@/lib/llm/providers";
import { cn } from "@/lib/utils";
import { KeyField } from "../llm/key-field";
import { DeepSeekGuide, FreeTierHint } from "../llm/key-quickstart";
import { ModelField, ModelPicker } from "../llm/model-picker";
import { CostMeter, ProviderFacts } from "../llm/provider-facts";
import { StepHeader } from "./step-header";

/**
 * Etapa "Sua IA" do guia completo (reaberto pelas Configurações). Pensada para
 * quem nunca viu uma "API key": já vem com a combinação recomendada, mostra o
 * passo a passo da DeepSeek e esconde a grade de provedores e os preços por
 * token atrás de "Escolher outro provedor" e "Detalhes de preço".
 */
export const StepKey = forwardRef<HTMLHeadingElement>(function StepKey(_props, ref) {
  const t = useT();
  const settings = useSettings();
  const { data: config } = useAppConfig();
  const hasAccess = useProviderAccess();
  const generator = settings.generator;
  const provider = PROVIDERS[generator.provider];
  const access = hasAccess(generator.provider);
  const serverKey = Boolean(config?.providers.find((item) => item.id === generator.provider)?.serverKey);
  const models = useModelList(generator.provider, access);

  const providers = PROVIDER_LIST.filter(
    (item) => config?.providers.find((status) => status.id === item.id)?.enabled ?? !item.localOnly,
  );

  // Provedor sem modelo padrão conhecido (ex.: Ollama): sugere um da lista.
  useEffect(() => {
    if (!generator.model && !provider.defaultModel && models.data?.length) {
      updateSettings({ generator: { ...generator, model: suggestModel(generator.provider, models.data) } });
    }
  }, [generator, provider.defaultModel, models.data]);

  // Quem ainda não mexeu em nada já começa com a combinação recomendada (DeepSeek gera, Groq revisa).
  useEffect(() => {
    const current = getSettings();
    const untouched =
      current.generator.provider === RECOMMENDED_COMBO.generator.provider &&
      !current.generator.model &&
      !current.reviewer;
    if (untouched) updateSettings({ reviewer: RECOMMENDED_COMBO.reviewer });
  }, []);

  const isRecommended =
    generator.provider === RECOMMENDED_COMBO.generator.provider &&
    settings.reviewer?.provider === RECOMMENDED_COMBO.reviewer.provider;

  const choose = (id: ProviderId) => updateSettings({ generator: { provider: id, model: "" } });
  const setGenerator = (value: ModelRef) => updateSettings({ generator: value });

  // Revisor sugerido: outro provedor já configurado, para um conferir o trabalho do outro.
  const suggestedReviewer: ModelRef = {
    provider: providers.find((item) => item.id !== generator.provider && hasAccess(item.id))?.id ?? "groq",
    model: "",
  };

  return (
    <div className="grid gap-8">
      <StepHeader
        ref={ref}
        icon={SparklesIcon}
        eyebrow="Inteligência artificial"
        title="Escolha a sua IA"
        description="O Anki Studio funciona com vários provedores. Você usa a sua própria chave, que fica guardada só neste navegador e passa pelo servidor até o provedor a cada pedido, sem ser guardada. Cada material custa poucos centavos."
      />

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm">
        <LightbulbIcon className="size-5 shrink-0 text-primary" />
        <p className="min-w-0 flex-1">
          <span className="font-medium">{t("Recomendado:")}</span> {t("Gere com a")} <b>DeepSeek</b>{" "}
          {t("e revise com o")} <b>Groq</b>
          {t(": boa qualidade, revisão em segundos e {cost} a cada 100 materiais.", {
            cost: t(RECOMMENDED_COMBO.costPer100),
          })}{" "}
          <span className="text-muted-foreground">{t("(≈ 1 centavo por material)")}</span>
        </p>
        {isRecommended ? (
          <Badge variant="secondary" className="gap-1">
            <CheckIcon className="size-3" /> {t("Em uso")}
          </Badge>
        ) : (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              updateSettings({ generator: RECOMMENDED_COMBO.generator, reviewer: RECOMMENDED_COMBO.reviewer })
            }
          >
            {t("Usar essa combinação")}
          </Button>
        )}
      </div>

      <section className="grid gap-4 rounded-xl border bg-card p-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-medium">{provider.name}</h3>
          <CostMeter tier={provider.costTier} />
        </div>
        <ProviderFacts provider={generator.provider} />
        {serverKey || provider.keyless ? (
          <p className="flex items-start gap-2 text-sm">
            <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              {provider.keyless
                ? t("Não precisa de chave: o app usa o Ollama deste computador.")
                : t("Este servidor já tem uma chave configurada (uso local). Nada a fazer aqui.")}
            </span>
          </p>
        ) : (
          <>
            {generator.provider === "deepseek" && !access && (
              <div className="grid gap-2 rounded-lg border bg-muted/30 p-3">
                <p className="font-medium text-sm">{t("Como conseguir a chave da DeepSeek")}</p>
                <DeepSeekGuide />
              </div>
            )}
            <KeyField provider={generator.provider} size="lg" showRemember />
          </>
        )}
        <ModelField value={generator} onChange={setGenerator} />
        <FreeTierHint current={generator.provider} onChoose={choose} />
      </section>

      <details className="group rounded-xl border p-4" open={!isRecommended && generator.provider !== "deepseek"}>
        <summary className="cursor-pointer font-medium text-sm">{t("Escolher outro provedor")}</summary>
        <div className="mt-4 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={t("Provedor de IA")}>
          {providers.map((item) => {
            const selected = item.id === generator.provider;
            const ready = hasAccess(item.id);
            return (
              // biome-ignore lint/a11y/useSemanticElements: cartão clicável com conteúdo rico, papel de rádio explícito
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => choose(item.id)}
                className={cn(
                  "relative grid gap-1 rounded-xl border p-3 text-left transition-colors",
                  selected ? "border-primary bg-primary/5 ring-2 ring-primary/30" : "hover:bg-muted/60",
                )}
              >
                <span className="flex items-center gap-2 pr-6 font-medium text-sm">
                  {item.name}
                  {ready && (
                    <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                      {t("pronto")}
                    </Badge>
                  )}
                </span>
                <span className="text-muted-foreground text-xs">{t(item.bestFor[0] ?? "")}</span>
                <span className="mt-1 flex items-center gap-2 text-xs">
                  <CostMeter tier={item.costTier} />
                  <span className="text-muted-foreground">
                    {item.costTier === 0
                      ? t("roda no seu PC")
                      : `${t(item.costPer100)}${item.costPer100.startsWith("≈") ? ` / ${t("100 materiais")}` : ""}`}
                  </span>
                  {item.freeTier && item.costTier > 0 && (
                    <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                      {t("tem grátis")}
                    </Badge>
                  )}
                </span>
                {selected && <CheckIcon className="absolute top-3 right-3 size-4 text-primary" />}
              </button>
            );
          })}
        </div>
      </details>

      <section className="grid gap-4">
        <Label className="flex items-start gap-3 font-normal">
          <Switch
            checked={Boolean(settings.reviewer)}
            onCheckedChange={(checked) => updateSettings({ reviewer: checked ? suggestedReviewer : null })}
          />
          <span className="grid gap-0.5">
            <span className="font-medium">{t("Revisar os cards com um segundo modelo")}</span>
            <span className="text-muted-foreground text-sm">
              {t(
                "Um modelo gera, outro confere: aponta erros e perguntas confusas e sugere a correção. Você decide o que aplicar.",
              )}
            </span>
          </span>
        </Label>
        {settings.reviewer && (
          <div className="rounded-xl border bg-card p-5">
            <ModelPicker
              value={settings.reviewer}
              onChange={(reviewer) => updateSettings({ reviewer })}
              label={t("Revisa com")}
            />
          </div>
        )}
      </section>
    </div>
  );
});
