"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2Icon, ExternalLinkIcon, Loader2Icon, XCircleIcon } from "lucide-react";
import { useId, useState } from "react";
import { useLang, useT } from "@/components/app/common/i18n-provider";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client/api";
import { setProviderKey, updateSettings, useSettings } from "@/lib/client/settings";
import { PROVIDERS, type ProviderId } from "@/lib/llm/providers";
import type { KeyCheckResponse } from "@/lib/schemas/api";
import { cn } from "@/lib/utils";

export function formatBalance(balance: KeyCheckResponse["balance"], lang: string) {
  if (!balance) return null;
  const value = Number(balance.total);
  if (!Number.isFinite(value)) return `${balance.total} ${balance.currency}`;
  const currency = ["USD", "CNY", "EUR"].includes(balance.currency) ? balance.currency : "USD";
  return value.toLocaleString(lang, { style: "currency", currency });
}

/**
 * Campo de chave de um provedor com botão de teste. A chave só é salva depois
 * que o teste passa (sem gastar crédito). Logo abaixo, a opção "Lembrar neste
 * dispositivo" decide se a chave sobrevive a fechar o navegador.
 */
export function KeyField({
  provider,
  size = "default",
  onValid,
  showRemember = false,
  autoFocus = false,
}: {
  provider: ProviderId;
  size?: "default" | "lg";
  onValid?: (result: KeyCheckResponse) => void;
  /** Mostra a caixa "Lembrar neste dispositivo" (as Configurações já têm o próprio controle). */
  showRemember?: boolean;
  autoFocus?: boolean;
}) {
  const t = useT();
  const lang = useLang();
  const id = useId();
  const info = PROVIDERS[provider];
  const settings = useSettings();
  const saved = settings.providerKeys[provider] ?? "";
  const [draft, setDraft] = useState(saved);
  const queryClient = useQueryClient();

  const check = useMutation({
    mutationFn: (key: string) => api.checkKey(provider, key),
    onSuccess: (result, key) => {
      if (!result.valid) return;
      setProviderKey(provider, key);
      void queryClient.invalidateQueries({ queryKey: ["models", provider] });
      onValid?.(result);
    },
  });
  const result = check.data;
  const height = size === "lg" ? "h-10" : "h-8";

  return (
    <div className="grid gap-2">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.trim()) check.mutate(draft.trim());
        }}
      >
        <label htmlFor={`${id}-key`} className="sr-only">
          {t("Chave de {name}", { name: info.name })}
        </label>
        <Input
          id={`${id}-key`}
          type="password"
          autoComplete="off"
          placeholder={t("Chave de {name}", { name: info.name })}
          className={height}
          autoFocus={autoFocus}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            check.reset();
          }}
        />
        <Button type="submit" variant="secondary" className={height} disabled={!draft.trim() || check.isPending}>
          {check.isPending && <Loader2Icon className="animate-spin" />} {t("Testar")}
        </Button>
      </form>
      {showRemember && (
        <Label className="flex items-start gap-2 font-normal text-xs">
          <Checkbox
            className="mt-0.5"
            checked={settings.rememberKey}
            onCheckedChange={(checked) => updateSettings({ rememberKey: checked })}
            aria-label={t("Lembrar neste dispositivo")}
          />
          <span className="grid gap-0.5">
            <span className="font-medium">{t("Lembrar neste dispositivo")}</span>
            <span className="text-muted-foreground">
              {t("Computador compartilhado? Desmarque: a chave some quando você fechar o navegador.")}
            </span>
          </span>
        </Label>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        {result || check.error ? (
          <output
            className={cn(
              "flex items-center gap-1.5",
              result?.valid ? "text-emerald-700 dark:text-emerald-400" : "text-destructive",
            )}
          >
            {result?.valid ? <CheckCircle2Icon className="size-3.5" /> : <XCircleIcon className="size-3.5" />}
            {t(result?.message ?? check.error?.message ?? "")}
            {result?.valid &&
              formatBalance(result.balance, lang) &&
              ` ${t("Saldo: {value}.", { value: formatBalance(result.balance, lang) ?? "" })}`}
          </output>
        ) : saved ? (
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <CheckCircle2Icon className="size-3.5 text-emerald-600" />{" "}
            {settings.rememberKey ? t("Chave salva neste navegador") : t("Chave salva só nesta sessão")}
          </span>
        ) : (
          <span />
        )}
        <a
          className="inline-flex items-center gap-1 text-primary hover:underline"
          href={info.keyUrl}
          target="_blank"
          rel="noreferrer"
        >
          {t("Criar chave")} <ExternalLinkIcon className="size-3" />
        </a>
      </div>
    </div>
  );
}
