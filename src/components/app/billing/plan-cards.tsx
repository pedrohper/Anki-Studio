"use client";

import { CheckIcon, KeyRoundIcon, Loader2Icon, SparklesIcon, TerminalIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useLang, useT } from "@/components/app/common/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { useAccount } from "@/hooks/use-account";
import {
  BILLING_INTERVALS,
  type BillingInterval,
  CURRENCIES,
  type Currency,
  PLANS,
  priceFor,
} from "@/lib/billing/plans";
import { launchCheckout, openPortal, startCheckout } from "@/lib/client/billing";
import { toast } from "@/lib/client/toast";
import type { AccountStatus, CheckoutRequest } from "@/lib/schemas/billing";
import { cn } from "@/lib/utils";
import { annualSavingsPercent, formatPrice } from "./format";

export interface PlanCardsProps {
  /** Sobrescreve os dados da conta (útil em testes ou quando já carregados). */
  account?: AccountStatus;
  /** Moeda inicial quando a conta ainda não respondeu (ex.: detectada no servidor). */
  suggestedCurrency?: Currency;
  /** Intervalo inicial; padrão anual conforme a pesquisa de UX. */
  defaultInterval?: BillingInterval;
  /** Chamado quando a pessoa escolhe assinar o Pro. Se omitido, inicia o checkout pela API. */
  onSelectPro?: (req: CheckoutRequest) => void | Promise<void>;
  /** Chamado quando a pessoa clica na opção grátis (BYOK). Se omitido, leva para "/". */
  onSelectFree?: () => void;
  /** Chamado quando a pessoa precisa entrar antes de assinar. */
  onRequireSignIn?: () => void;
  /** Chamado para abrir o portal de gerenciamento quando já é assinante Pro. */
  onManageSubscription?: () => void | Promise<void>;
  className?: string;
}

export function PlanCards({
  account: accountProp,
  suggestedCurrency,
  defaultInterval = "year",
  onSelectPro,
  onSelectFree,
  onRequireSignIn,
  onManageSubscription,
  className,
}: PlanCardsProps) {
  const t = useT();
  const lang = useLang();
  const { data: fetchedAccount } = useAccount();
  const account = accountProp ?? fetchedAccount;

  const [interval, setInterval] = useState<BillingInterval>(defaultInterval);
  const [selectedCurrency, setSelectedCurrency] = useState<Currency | null>(null);
  const [busy, setBusy] = useState<"checkout" | "portal" | null>(null);

  const currency: Currency = selectedCurrency ?? account?.suggestedCurrency ?? suggestedCurrency ?? "USD";
  const proPrice = priceFor("pro", currency, interval);
  const savingsPct = annualSavingsPercent("pro", currency);
  const isCurrentPro =
    account?.signedIn &&
    account.plan === "pro" &&
    account.subscription !== null &&
    account.subscription.status !== "canceled";

  const formattedFreePrice = formatPrice(0, currency, lang);
  const formattedProPrice = proPrice ? formatPrice(proPrice.amount, currency, lang) : "";
  const formattedMonthlyEquivalent =
    proPrice && interval === "year" ? formatPrice(Math.round(proPrice.amount / 12), currency, lang) : null;

  async function handleProAction() {
    if (isCurrentPro) {
      setBusy("portal");
      try {
        if (onManageSubscription) {
          await onManageSubscription();
        } else {
          const portal = await openPortal();
          if (typeof window !== "undefined") window.location.assign(portal.url);
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("Não foi possível abrir o portal da assinatura."));
      } finally {
        setBusy(null);
      }
      return;
    }

    const request: CheckoutRequest = { plan: "pro", interval, currency };
    if (onSelectPro) {
      setBusy("checkout");
      try {
        await onSelectPro(request);
      } finally {
        setBusy(null);
      }
      return;
    }

    if (account && !account.signedIn && onRequireSignIn) {
      onRequireSignIn();
      return;
    }

    setBusy("checkout");
    try {
      const checkout = await startCheckout(request);
      if (!launchCheckout(checkout)) {
        toast.error(t("Não foi possível abrir o checkout agora. Tente novamente."));
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Não foi possível iniciar o checkout."));
    } finally {
      setBusy(null);
    }
  }

  const freeFeatures = [
    t("Todos os recursos do app, sem limite de funcionalidades"),
    t("Use sua própria chave de IA (DeepSeek, OpenAI, Gemini, Groq, OpenRouter, Mistral)"),
    t("Rode no seu computador, até 100% offline com Ollama"),
    t("{n} materiais grátis ao entrar na versão hospedada, sem cartão", {
      n: PLANS.free.trialCredits.toLocaleString(lang),
    }),
    t("Dados salvos no seu navegador com exportação de backup"),
  ];

  const proFeatures = [
    t("{n} materiais por mês inclusos, sem precisar de chave de IA", {
      n: PLANS.pro.monthlyCredits.toLocaleString(lang),
    }),
    t("Geração e revisão por segundo modelo já prontas para usar"),
    t("Todos os recursos do app, sem configuração de provedor"),
    t("Preço de fundador travado enquanto a assinatura estiver ativa"),
    t("Cancele quando quiser, sem burocracia"),
  ];

  return (
    <div className={cn("grid gap-6", className)} data-testid="plan-cards">
      {/* Controles de cobrança (anual/mensal) e moeda (USD/BRL) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label={t("Frequência de cobrança")}
          className="inline-flex items-center rounded-lg border bg-muted/50 p-1"
        >
          {BILLING_INTERVALS.map((item) => {
            const active = interval === item;
            return (
              <button
                key={item}
                type="button"
                aria-pressed={active}
                onClick={() => setInterval(item)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm",
                  active
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span>{item === "year" ? t("Anual") : t("Mensal")}</span>
                {item === "year" && savingsPct > 0 && (
                  <Badge variant="secondary" className="bg-primary/10 text-primary">
                    {t("Economize {pct}%", { pct: savingsPct })}
                  </Badge>
                )}
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label={t("Moeda")}
          className="inline-flex items-center rounded-lg border bg-muted/50 p-1"
        >
          {CURRENCIES.map((item) => {
            const active = currency === item;
            return (
              <button
                key={item}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedCurrency(item)}
                className={cn(
                  "rounded-md px-2.5 py-1.5 font-medium text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item === "BRL" ? "BRL (R$)" : "USD ($)"}
              </button>
            );
          })}
        </div>
      </div>

      {/* Cartões dos planos: Código aberto / Grátis vs Pro */}
      <div className="grid gap-5 md:grid-cols-2">
        {/* Plano Grátis / Código aberto */}
        <Card className="flex flex-col justify-between" data-testid="plan-card-free">
          <div className="grid gap-4">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <KeyRoundIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                  {t("Grátis · Código aberto")}
                </CardTitle>
                <Badge variant="outline">MIT</Badge>
              </div>
              <CardDescription>
                {t("Para quem prefere usar a própria chave de IA ou rodar no próprio computador.")}
              </CardDescription>
            </CardHeader>

            <CardContent className="grid gap-5">
              <div className="grid gap-1">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-semibold text-3xl tracking-tight tabular-nums" data-testid="free-price">
                    {formattedFreePrice}
                  </span>
                  <span className="text-muted-foreground text-sm">{t("para sempre")}</span>
                </div>
                <p className="text-muted-foreground text-xs">
                  {t("Com sua chave, você paga direto ao provedor — cerca de US$ 0,01 por material.")}
                </p>
              </div>

              <ul className="grid gap-2.5 text-sm">
                {freeFeatures.map((feature) => (
                  <li key={feature} className="flex items-start gap-2">
                    <CheckIcon className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </div>

          <CardFooter className="mt-2 flex-col items-stretch gap-2">
            {onSelectFree ? (
              <Button variant="outline" size="lg" className="w-full" onClick={onSelectFree}>
                <TerminalIcon className="size-4" aria-hidden="true" />
                {t("Começar grátis com sua chave")}
              </Button>
            ) : (
              <Link href="/" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full")}>
                <TerminalIcon className="size-4" aria-hidden="true" />
                {t("Começar grátis com sua chave")}
              </Link>
            )}
          </CardFooter>
        </Card>

        {/* Plano Pro hospedado */}
        <Card
          className="flex flex-col justify-between ring-2 ring-primary/60 dark:ring-primary/50"
          data-testid="plan-card-pro"
        >
          <div className="grid gap-4">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <SparklesIcon className="size-4 text-primary" aria-hidden="true" />
                  Anki Studio Pro
                </CardTitle>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge data-testid="founder-badge">{t("Preço de fundador")}</Badge>
                  {isCurrentPro && <Badge variant="secondary">{t("Plano atual")}</Badge>}
                </div>
              </div>
              <CardDescription>
                {t("Sem chave, sem configuração e com créditos de IA inclusos todo mês.")}
              </CardDescription>
            </CardHeader>

            <CardContent className="grid gap-5">
              <div className="grid gap-1">
                <div className="flex flex-wrap items-baseline gap-1.5">
                  <span className="font-semibold text-3xl tracking-tight tabular-nums" data-testid="pro-price">
                    {formattedProPrice}
                  </span>
                  <span className="text-muted-foreground text-sm">
                    {interval === "year" ? t("/ano") : t("/mês")}
                  </span>
                </div>
                <p className="text-muted-foreground text-xs" data-testid="pro-price-note">
                  {interval === "year" && formattedMonthlyEquivalent
                    ? t("≈ {monthly}/mês · cobrado anualmente. Preço travado enquanto a assinatura estiver ativa.", {
                        monthly: formattedMonthlyEquivalent,
                      })
                    : t("Cobrado mensalmente. Preço travado enquanto a assinatura estiver ativa.")}
                </p>
                {currency === "BRL" && (
                  <p className="font-medium text-primary text-xs">
                    {t("Aceita cartão e Pix (inclusive Pix Automático).")}
                  </p>
                )}
              </div>

              <ul className="grid gap-2.5 text-sm">
                {proFeatures.map((feature) => (
                  <li key={feature} className="flex items-start gap-2">
                    <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </div>

          <CardFooter className="mt-2 flex-col items-stretch gap-2">
            <Button
              size="lg"
              className="w-full"
              disabled={busy !== null || !proPrice}
              onClick={() => void handleProAction()}
              data-testid="pro-cta"
            >
              {busy !== null && <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />}
              {isCurrentPro ? t("Gerenciar assinatura") : t("Assinar o Pro")}
            </Button>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
