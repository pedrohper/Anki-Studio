"use client";

import { CheckIcon, KeyRoundIcon, Loader2Icon, SparklesIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useLang, useT } from "@/components/app/common/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card";
import { useAccount } from "@/hooks/use-account";
import { type BillingInterval, type Currency, PLANS } from "@/lib/billing/plans";
import { ApiRequestError } from "@/lib/client/api";
import { canManageSubscription, launchCheckout, openPortal, startCheckout } from "@/lib/client/billing";
import { toast } from "@/lib/client/toast";
import { cn } from "@/lib/utils";
import { formatPrice } from "./format";
import { PriceOptions, ProPrice } from "./price-options";
import { openUpgradeDialog } from "./upgrade-events";

interface PlanCardsProps {
  suggestedCurrency?: Currency;
  defaultInterval?: BillingInterval;
  defaultCurrency?: Currency;
  initialHosted?: boolean;
  onSelectFree?: () => void;
  checkoutReturnPath?: string;
}

export function PlanCards({
  suggestedCurrency = "USD",
  defaultInterval = "year",
  defaultCurrency,
  initialHosted = false,
  onSelectFree,
  checkoutReturnPath,
}: PlanCardsProps) {
  const t = useT();
  const lang = useLang();
  const { data: account, isPending, refetch } = useAccount();
  const [interval, setInterval] = useState<BillingInterval>(defaultInterval);
  const [selectedCurrency, setSelectedCurrency] = useState(defaultCurrency);
  const [busy, setBusy] = useState(false);
  const hosted = account?.hosted ?? initialHosted;
  const currency = selectedCurrency ?? (account?.hosted ? account.suggestedCurrency : suggestedCurrency);
  const hasSubscription = canManageSubscription(account);

  function requestSignIn() {
    const callbackURL = checkoutReturnPath ? new URL(checkoutReturnPath, window.location.origin) : undefined;
    callbackURL?.searchParams.set("interval", interval);
    callbackURL?.searchParams.set("currency", currency);
    openUpgradeDialog("checkout_sign_in", callbackURL?.href);
  }

  async function handleProAction() {
    setBusy(true);
    try {
      const current = account ?? (await refetch({ throwOnError: true })).data;
      if (!current?.hosted) return;
      if (!current.signedIn) {
        requestSignIn();
      } else if (canManageSubscription(current)) {
        const portal = await openPortal();
        window.location.assign(portal.url);
      } else {
        launchCheckout(await startCheckout({ plan: "pro", interval, currency }));
      }
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401 && error.code === "auth_required") {
        requestSignIn();
      } else {
        toast.error(
          hasSubscription
            ? t("Não foi possível abrir o portal da assinatura.")
            : t("Não foi possível iniciar o checkout."),
        );
      }
    } finally {
      setBusy(false);
    }
  }

  const freeFeatures = [
    t("Todos os recursos do Anki Studio"),
    t("Use a chave de IA do provedor que preferir"),
    t("Rode no seu computador, até 100% offline com Ollama"),
  ];
  const proFeatures = [
    t("{n} materiais por mês inclusos, sem precisar de chave de IA", {
      n: PLANS.pro.monthlyCredits.toLocaleString(lang),
    }),
    t("Geração e revisão por segundo modelo já prontas para usar"),
    t("Todos os recursos do Anki Studio"),
    t("Cancele quando quiser"),
  ];

  return (
    <div className="grid gap-5">
      {hosted && (
        <PriceOptions
          currency={currency}
          interval={interval}
          onCurrencyChange={setSelectedCurrency}
          onIntervalChange={setInterval}
        />
      )}
      <div className={cn("grid gap-5", hosted && "md:grid-cols-2")}>
        <Card className="justify-between">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-semibold text-lg">
                <KeyRoundIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                {t("Grátis · Código aberto")}
              </h3>
              <Badge variant="outline">MIT</Badge>
            </div>
            <CardDescription>
              {t("Para quem prefere usar a própria chave de IA ou rodar no próprio computador.")}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid flex-1 content-start gap-4">
            <div className="flex flex-wrap items-baseline gap-1.5">
              <span className="font-semibold text-3xl tracking-tight tabular-nums">
                {formatPrice(0, currency, lang)}
              </span>
              <span className="text-muted-foreground text-sm">{t("para sempre")}</span>
            </div>
            <FeatureList items={freeFeatures} />
          </CardContent>
          <CardFooter>
            {onSelectFree ? (
              <Button variant="outline" size="lg" className="w-full" onClick={onSelectFree}>
                {t("Começar grátis com sua chave")}
              </Button>
            ) : (
              <Link href="/" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full")}>
                {t("Começar grátis com sua chave")}
              </Link>
            )}
          </CardFooter>
        </Card>

        {hosted && (
          <Card className="justify-between ring-2 ring-primary/50">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 font-semibold text-lg">
                  <SparklesIcon className="size-4 text-primary" aria-hidden="true" />
                  Anki Studio Pro
                </h3>
                <Badge>{t("Preço de fundador")}</Badge>
              </div>
              <CardDescription>
                {t("Sem chave, sem configuração e com créditos de IA inclusos todo mês.")}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid flex-1 content-start gap-4">
              <ProPrice currency={currency} interval={interval} />
              {currency === "BRL" && (
                <p className="text-muted-foreground text-xs">{t("Consulte a disponibilidade de Pix no checkout.")}</p>
              )}
              <FeatureList items={proFeatures} />
            </CardContent>
            <CardFooter>
              <Button size="lg" className="w-full" disabled={busy || isPending} onClick={() => void handleProAction()}>
                {busy && <Loader2Icon className="animate-spin" aria-hidden="true" />}
                {hasSubscription ? t("Gerenciar assinatura") : t("Assinar o Pro")}
              </Button>
            </CardFooter>
          </Card>
        )}
      </div>
    </div>
  );
}

function FeatureList({ items }: { items: string[] }) {
  return (
    <ul className="grid gap-2 text-sm">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2">
          <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}
