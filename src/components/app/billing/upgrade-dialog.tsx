"use client";

import { KeyRoundIcon, Loader2Icon, SparklesIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { type FormEvent, type ReactNode, useEffect, useId, useState } from "react";
import { useLang, useT } from "@/components/app/common/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAccount, useInvalidateAccount } from "@/hooks/use-account";
import { type BillingInterval, type Currency, PLANS } from "@/lib/billing/plans";
import { ApiRequestError } from "@/lib/client/api";
import {
  canManageSubscription,
  launchCheckout,
  openPortal,
  sendMagicLink,
  signInWithGoogle,
  startCheckout,
} from "@/lib/client/billing";
import { CreditsBadge } from "./credits-badge";
import { PriceOptions, ProPrice } from "./price-options";
import { subscribeToUpgradeDialog, type UpgradeRequest } from "./upgrade-events";

export function BillingProvider({ children, onOpenSettings }: { children: ReactNode; onOpenSettings?: () => void }) {
  const [request, setRequest] = useState<UpgradeRequest | null>(null);
  const invalidateAccount = useInvalidateAccount();

  useEffect(
    () =>
      subscribeToUpgradeDialog((next) => {
        if (next.reason === "insufficient_credits" || next.reason === "auth_required") void invalidateAccount();
        setRequest(next);
      }),
    [invalidateAccount],
  );

  return (
    <>
      {children}
      {request && (
        <UpgradeDialog
          key={request.reason}
          request={request}
          onClose={() => setRequest(null)}
          onOpenSettings={onOpenSettings}
        />
      )}
    </>
  );
}

function UpgradeDialog({
  request: { reason, callbackURL },
  onClose,
  onOpenSettings,
}: {
  request: UpgradeRequest;
  onClose: () => void;
  onOpenSettings?: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const emailId = useId();
  const { data: account, isPending, refetch } = useAccount();
  const [interval, setInterval] = useState<BillingInterval>("year");
  const [selectedCurrency, setSelectedCurrency] = useState<Currency>();
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const currency = selectedCurrency ?? account?.suggestedCurrency ?? "USD";
  const hasSubscription = canManageSubscription(account);
  const insufficient = reason === "insufficient_credits";
  const checkoutSignIn = needsSignIn || reason === "checkout_sign_in";
  const signIn = checkoutSignIn || reason === "auth_required" || reason === "sign_in";

  let title = t("Assinar o Anki Studio Pro");
  if (insufficient) title = t("Créditos insuficientes");
  if (checkoutSignIn) title = t("Entre para continuar com o Pro");
  else if (reason === "auth_required") title = t("Entre para usar créditos de IA");
  else if (reason === "sign_in") title = t("Entrar no Anki Studio");

  async function runAction(action: () => Promise<void>, failure: string) {
    setError("");
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      if (!signIn && cause instanceof ApiRequestError && cause.status === 401 && cause.code === "auth_required") {
        setNeedsSignIn(true);
      } else {
        setError(failure);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = email.trim();
    if (!address) return;
    await runAction(async () => {
      await sendMagicLink(address, callbackURL);
      setSentTo(address);
    }, t("Não foi possível enviar o link de acesso."));
  }

  async function handleProAction() {
    await runAction(
      async () => {
        const current = account ?? (await refetch({ throwOnError: true })).data;
        if (!current?.signedIn) {
          setNeedsSignIn(true);
        } else if (canManageSubscription(current)) {
          const portal = await openPortal();
          window.location.assign(portal.url);
        } else {
          launchCheckout(await startCheckout({ plan: "pro", interval, currency }));
        }
      },
      hasSubscription ? t("Não foi possível abrir o portal da assinatura.") : t("Não foi possível iniciar o checkout."),
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogClose
          render={<Button variant="ghost" size="icon-sm" className="absolute top-2 right-2" aria-label={t("Fechar")} />}
        >
          <XIcon aria-hidden="true" />
        </DialogClose>

        <DialogHeader className="pr-8">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {signIn
              ? t("Ganhe {n} materiais grátis ao entrar, sem cartão e sem chave de IA.", {
                  n: PLANS.free.trialCredits.toLocaleString(lang),
                })
              : insufficient
                ? t("Seu saldo atual não cobre esta ação. Você também pode continuar usando sua própria chave de IA.")
                : t("Créditos de IA inclusos todo mês, sem precisar configurar chaves de provedores.")}
          </DialogDescription>
        </DialogHeader>

        {signIn ? (
          <div className="grid gap-3">
            <Button
              disabled={busy}
              onClick={() =>
                void runAction(() => signInWithGoogle(callbackURL), t("Não foi possível iniciar o login com Google."))
              }
            >
              {t("Continuar com Google")}
            </Button>
            {sentTo ? (
              <output className="rounded-lg border bg-muted/40 p-3 text-sm">
                {t("Enviamos um link de acesso para {email}. Abra o e-mail para entrar.", { email: sentTo })}
              </output>
            ) : (
              <form className="grid gap-2" onSubmit={(event) => void handleEmail(event)}>
                <Label htmlFor={emailId}>{t("Seu e-mail")}</Label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    id={emailId}
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    disabled={busy}
                  />
                  <Button variant="outline" type="submit" disabled={busy}>
                    {t("Enviar link de acesso")}
                  </Button>
                </div>
              </form>
            )}
          </div>
        ) : (
          <div className="grid gap-3">
            {account && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2">
                <span className="font-medium text-sm">{t("Saldo atual")}</span>
                <CreditsBadge credits={account.credits} />
              </div>
            )}
            <div className="grid gap-3 rounded-xl border border-primary/30 bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 font-semibold">
                  <SparklesIcon className="size-4 text-primary" aria-hidden="true" />
                  Anki Studio Pro
                </h3>
                <Badge>{hasSubscription ? t("Plano atual") : t("Preço de fundador")}</Badge>
              </div>
              {!hasSubscription && (
                <>
                  <PriceOptions
                    currency={currency}
                    interval={interval}
                    onCurrencyChange={setSelectedCurrency}
                    onIntervalChange={setInterval}
                  />
                  <ProPrice currency={currency} interval={interval} />
                </>
              )}
              <p className="text-muted-foreground text-sm">
                {t("{n} materiais por mês inclusos, sem precisar de chave de IA", {
                  n: PLANS.pro.monthlyCredits.toLocaleString(lang),
                })}
              </p>
              <Button disabled={busy || isPending} onClick={() => void handleProAction()}>
                {busy && <Loader2Icon className="animate-spin" aria-hidden="true" />}
                {hasSubscription ? t("Gerenciar assinatura") : t("Assinar o Pro")}
              </Button>
            </div>
          </div>
        )}

        {error && (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        )}

        <div className="grid gap-2 rounded-xl border bg-muted/40 p-4">
          <h3 className="flex items-center gap-1.5 font-semibold">
            <KeyRoundIcon className="size-4 text-primary" aria-hidden="true" />
            {t("Grátis com sua própria chave")}
          </h3>
          <p className="text-muted-foreground text-sm">
            {t("Configure sua chave em Configurações → IA e pague o uso diretamente ao provedor.")}
          </p>
          {onOpenSettings ? (
            <Button
              variant="outline"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
            >
              {t("Usar sua própria chave de IA")}
            </Button>
          ) : (
            <Link href="/" className={buttonVariants({ variant: "outline" })}>
              {t("Usar sua própria chave de IA")}
            </Link>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
