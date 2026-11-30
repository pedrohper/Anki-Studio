"use client";

import {
  CheckIcon,
  ExternalLinkIcon,
  KeyRoundIcon,
  Loader2Icon,
  LogInIcon,
  MailCheckIcon,
  SparklesIcon,
} from "lucide-react";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useState } from "react";
import { useLang, useT } from "@/components/app/common/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { useAccount } from "@/hooks/use-account";
import {
  BILLING_INTERVALS,
  type BillingInterval,
  CURRENCIES,
  type Currency,
  PLANS,
  priceFor,
} from "@/lib/billing/plans";
import { launchCheckout, sendMagicLink, signInWithGoogle, startCheckout } from "@/lib/client/billing";
import { toast } from "@/lib/client/toast";
import { ANONYMOUS_ACCOUNT, type AccountStatus, type CheckoutRequest } from "@/lib/schemas/billing";
import { cn } from "@/lib/utils";
import { CreditsBadge } from "./credits-badge";
import { annualSavingsPercent, formatPrice, formatShortDate } from "./format";

export type UpgradeDialogReason = "auth_required" | "insufficient_credits" | "upgrade" | "sign_in";

export interface UpgradeDialogRequest {
  reason: UpgradeDialogReason;
  message?: string;
}

type DialogListener = (request: UpgradeDialogRequest | null) => void;
const dialogListeners = new Set<DialogListener>();

/** Abre o diálogo de login/upgrade a partir de qualquer módulo (ex.: erro 401/402 em `api.ts`). */
export function openUpgradeDialog(reason: UpgradeDialogReason, message?: string): void {
  const payload: UpgradeDialogRequest = { reason, message };
  for (const listener of dialogListeners) {
    listener(payload);
  }
}

/** Fecha o diálogo de login/upgrade programaticamente. */
export function closeUpgradeDialog(): void {
  for (const listener of dialogListeners) {
    listener(null);
  }
}

/** Inscreve um ouvinte para pedidos de abertura/fechamento do diálogo. */
export function onUpgradeDialog(listener: DialogListener): () => void {
  dialogListeners.add(listener);
  return () => {
    dialogListeners.delete(listener);
  };
}

let registeredSettingsOpener: (() => void) | undefined;

/** Permite que a tela principal registre a função para abrir Configurações → IA. */
export function registerSettingsOpener(opener: () => void): () => void {
  registeredSettingsOpener = opener;
  return () => {
    if (registeredSettingsOpener === opener) {
      registeredSettingsOpener = undefined;
    }
  };
}

interface BillingContextValue {
  hasProvider: boolean;
  openUpgrade: (reason: UpgradeDialogReason, message?: string) => void;
  openSignIn: (message?: string) => void;
  close: () => void;
}

const BillingContext = createContext<BillingContextValue>({
  hasProvider: false,
  openUpgrade: openUpgradeDialog,
  openSignIn: (message) => openUpgradeDialog("sign_in", message),
  close: closeUpgradeDialog,
});

export function useBilling(): BillingContextValue {
  return useContext(BillingContext);
}

/**
 * Monta um único `UpgradeDialog` global conectado a `openUpgradeDialog()`.
 * Se já houver um `BillingProvider` acima na árvore, evita duplicar o diálogo.
 */
export function BillingProvider({
  children,
  onOpenSettings,
}: {
  children: React.ReactNode;
  onOpenSettings?: () => void;
}) {
  const parent = useContext(BillingContext);
  const [request, setRequest] = useState<UpgradeDialogRequest | null>(null);

  useEffect(() => {
    if (parent.hasProvider) return;
    return onUpgradeDialog((next) => setRequest(next));
  }, [parent.hasProvider]);

  const openUpgrade = useCallback(
    (reason: UpgradeDialogReason, message?: string) => {
      if (parent.hasProvider) {
        parent.openUpgrade(reason, message);
      } else {
        setRequest({ reason, message });
      }
    },
    [parent],
  );

  const openSignIn = useCallback(
    (message?: string) => {
      openUpgrade("sign_in", message);
    },
    [openUpgrade],
  );

  const close = useCallback(() => {
    if (parent.hasProvider) {
      parent.close();
    } else {
      setRequest(null);
    }
  }, [parent]);

  const value = useMemo<BillingContextValue>(
    () => ({ hasProvider: true, openUpgrade, openSignIn, close }),
    [openUpgrade, openSignIn, close],
  );

  const handleOpenSettings = onOpenSettings ?? registeredSettingsOpener;

  return (
    <BillingContext.Provider value={value}>
      {children}
      {!parent.hasProvider && (
        <UpgradeDialog
          open={request !== null}
          onOpenChange={(open) => {
            if (!open) setRequest(null);
          }}
          reason={request?.reason ?? "upgrade"}
          message={request?.message}
          onOpenSettings={handleOpenSettings}
        />
      )}
    </BillingContext.Provider>
  );
}

export interface UpgradeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reason: UpgradeDialogReason;
  message?: string;
  /** Sobrescreve o retorno de `useAccount()` (útil em testes). */
  account?: AccountStatus;
  /** Abre Configurações → IA para usar a própria chave. */
  onOpenSettings?: () => void;
  onStartCheckout?: (req: CheckoutRequest) => void | Promise<void>;
  onSignInGoogle?: () => void | Promise<void>;
  onSendMagicLink?: (email: string) => void | Promise<void>;
}

export function UpgradeDialog({
  open,
  onOpenChange,
  reason,
  message,
  account: accountProp,
  onOpenSettings,
  onStartCheckout,
  onSignInGoogle,
  onSendMagicLink,
}: UpgradeDialogProps) {
  const t = useT();
  const lang = useLang();
  const emailId = useId();
  const { data: fetchedAccount } = useAccount();
  const account = accountProp ?? fetchedAccount ?? ANONYMOUS_ACCOUNT;

  const [interval, setInterval] = useState<BillingInterval>("year");
  const [selectedCurrency, setSelectedCurrency] = useState<Currency | null>(null);
  const [forceSignIn, setForceSignIn] = useState(false);
  const [email, setEmail] = useState("");
  const [magicLinkSentTo, setMagicLinkSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState<"google" | "magic" | "checkout" | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setForceSignIn(false);
      setMagicLinkSentTo(null);
      setErrorText(null);
      setBusy(null);
    }
  }, [open]);

  const isSignInStep = reason === "auth_required" || reason === "sign_in" || forceSignIn;
  const currency: Currency = selectedCurrency ?? account.suggestedCurrency ?? "USD";
  const proPrice = priceFor("pro", currency, interval);
  const savingsPct = annualSavingsPercent("pro", currency);
  const formattedProPrice = proPrice ? formatPrice(proPrice.amount, currency, lang) : "";
  const formattedMonthlyEquivalent =
    proPrice && interval === "year" ? formatPrice(Math.round(proPrice.amount / 12), currency, lang) : null;

  async function handleGoogle() {
    setBusy("google");
    setErrorText(null);
    try {
      if (onSignInGoogle) {
        await onSignInGoogle();
      } else {
        await signInWithGoogle();
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : t("Não foi possível iniciar o login com Google.");
      setErrorText(msg);
      toast.error(msg);
    } finally {
      setBusy(null);
    }
  }

  async function handleMagicLink(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) return;
    setBusy("magic");
    setErrorText(null);
    try {
      if (onSendMagicLink) {
        await onSendMagicLink(trimmed);
      } else {
        await sendMagicLink(trimmed);
      }
      setMagicLinkSentTo(trimmed);
    } catch (error) {
      const msg = error instanceof Error ? error.message : t("Não foi possível enviar o link de acesso.");
      setErrorText(msg);
      toast.error(msg);
    } finally {
      setBusy(null);
    }
  }

  async function handleCheckout() {
    const req: CheckoutRequest = { plan: "pro", interval, currency };
    setErrorText(null);

    if (onStartCheckout) {
      setBusy("checkout");
      try {
        await onStartCheckout(req);
      } catch (error) {
        const msg = error instanceof Error ? error.message : t("Não foi possível iniciar o checkout.");
        setErrorText(msg);
      } finally {
        setBusy(null);
      }
      return;
    }

    if (!account.signedIn) {
      setForceSignIn(true);
      return;
    }

    setBusy("checkout");
    try {
      const checkout = await startCheckout(req);
      if (!launchCheckout(checkout)) {
        setErrorText(t("Não foi possível abrir o checkout agora. Tente novamente."));
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : t("Não foi possível iniciar o checkout.");
      setErrorText(msg);
      toast.error(msg);
    } finally {
      setBusy(null);
    }
  }

  function handleByokClick() {
    onOpenChange(false);
    onOpenSettings?.();
  }

  const byokSection = (
    <div className="grid gap-2 rounded-lg border bg-muted/40 p-3" data-testid="byok-alternative">
      <div className="flex items-start gap-2">
        <KeyRoundIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="grid gap-0.5">
          <p className="font-medium text-sm">
            {isSignInStep ? t("Prefere usar sem conta?") : t("Alternativa grátis para sempre")}
          </p>
          <p className="text-muted-foreground text-xs">
            {t("Use sua própria chave de IA em Configurações → IA e gere sem limite pagando direto ao provedor.")}
          </p>
        </div>
      </div>
      <div>
        {onOpenSettings ? (
          <Button variant="outline" size="sm" onClick={handleByokClick} data-testid="use-own-key-button">
            <KeyRoundIcon className="size-3.5" aria-hidden="true" />
            {t("Usar sua própria chave de IA")}
          </Button>
        ) : (
          <Link
            href="/"
            onClick={() => onOpenChange(false)}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            data-testid="use-own-key-button"
          >
            <KeyRoundIcon className="size-3.5" aria-hidden="true" />
            {t("Usar sua própria chave de IA")}
          </Link>
        )}
      </div>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg" data-testid="upgrade-dialog">
        {isSignInStep ? (
          <>
            <DialogHeader>
              <DialogTitle>
                {reason === "auth_required"
                  ? t("Entre para usar créditos grátis")
                  : forceSignIn
                    ? t("Entre para concluir sua assinatura")
                    : t("Entrar no Anki Studio")}
              </DialogTitle>
              <DialogDescription>
                {t("Ganhe {n} materiais grátis ao entrar — sem cartão e sem precisar de chave de IA.", {
                  n: PLANS.free.trialCredits.toLocaleString(lang),
                })}
              </DialogDescription>
            </DialogHeader>

            {message && (
              <p className="rounded-lg bg-muted/60 px-3 py-2 text-muted-foreground text-xs" data-testid="dialog-reason-message">
                {message}
              </p>
            )}

            <div className="grid gap-4">
              <Button
                size="lg"
                className="w-full"
                disabled={busy !== null}
                onClick={() => void handleGoogle()}
                data-testid="signin-google-button"
              >
                {busy === "google" ? (
                  <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <LogInIcon className="size-4" aria-hidden="true" />
                )}
                {t("Continuar com Google")}
              </Button>

              <div className="relative flex items-center justify-center">
                <Separator />
                <span className="absolute bg-popover px-2 text-muted-foreground text-xs">
                  {t("ou entre por e-mail")}
                </span>
              </div>

              {magicLinkSentTo ? (
                <div
                  className="flex items-start gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm"
                  role="status"
                  data-testid="magic-link-sent"
                >
                  <MailCheckIcon
                    className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <div className="grid gap-0.5">
                    <p className="font-medium text-emerald-800 dark:text-emerald-300">{t("Link de acesso enviado")}</p>
                    <p className="text-muted-foreground text-xs">
                      {t("Enviamos um link mágico para {email}. Abra o e-mail para entrar.", {
                        email: magicLinkSentTo,
                      })}
                    </p>
                  </div>
                </div>
              ) : (
                <form onSubmit={(event) => void handleMagicLink(event)} className="grid gap-2">
                  <Label htmlFor={emailId}>{t("Seu e-mail")}</Label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      id={emailId}
                      type="email"
                      required
                      autoComplete="email"
                      placeholder={t("voce@exemplo.com")}
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      disabled={busy !== null}
                    />
                    <Button type="submit" variant="outline" disabled={busy !== null || !email.trim()}>
                      {busy === "magic" && <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />}
                      {t("Enviar link mágico")}
                    </Button>
                  </div>
                </form>
              )}

              {errorText && (
                <p className="text-destructive text-xs" role="alert">
                  {errorText}
                </p>
              )}

              <Separator />
              {byokSection}
            </div>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>
                {reason === "insufficient_credits"
                  ? t("Seus créditos acabaram")
                  : t("Assinar o Anki Studio Pro")}
              </DialogTitle>
              <DialogDescription>
                {reason === "insufficient_credits"
                  ? t("O material que você colou continua aqui. Assine o Pro para continuar sem chave, ou use sua própria chave de IA grátis.")
                  : t("Créditos de IA inclusos todo mês, sem precisar configurar chaves de provedores.")}
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4">
              {/* Resumo de créditos restantes */}
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2.5"
                data-testid="credits-summary"
              >
                <div className="grid gap-0.5">
                  <span className="font-medium text-xs">{t("Saldo atual")}</span>
                  <span className="text-muted-foreground text-xs">
                    {account.credits.renewsAt
                      ? t("Próxima recarga em {date}", { date: formatShortDate(account.credits.renewsAt, lang) })
                      : t("1 crédito = 1 material gerado e revisado")}
                  </span>
                </div>
                <CreditsBadge
                  balance={account.credits.balance}
                  monthlyAllowance={account.credits.monthlyAllowance}
                  renewsAt={account.credits.renewsAt}
                  plan={account.plan}
                />
              </div>

              {message && (
                <p className="text-muted-foreground text-xs" data-testid="dialog-reason-message">
                  {message}
                </p>
              )}

              {/* Oferta Pro compacta */}
              <div className="grid gap-3 rounded-xl border border-primary/40 bg-card p-4" data-testid="pro-offer-box">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-sm">
                    <SparklesIcon className="size-4 text-primary" aria-hidden="true" />
                    Anki Studio Pro
                  </div>
                  <Badge>{t("Preço de fundador")}</Badge>
                </div>

                {/* Seletores de frequência e moeda */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    role="group"
                    aria-label={t("Frequência de cobrança")}
                    className="inline-flex items-center rounded-lg border bg-muted/50 p-0.5"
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
                            "inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium text-xs transition-colors",
                            active
                              ? "bg-background text-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <span>{item === "year" ? t("Anual") : t("Mensal")}</span>
                          {item === "year" && savingsPct > 0 && (
                            <span className="text-primary">-{savingsPct}%</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    role="group"
                    aria-label={t("Moeda")}
                    className="inline-flex items-center rounded-lg border bg-muted/50 p-0.5"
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
                            "rounded-md px-2 py-1 font-medium text-xs transition-colors",
                            active
                              ? "bg-background text-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {item}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid gap-0.5">
                  <div className="flex items-baseline gap-1">
                    <span className="font-semibold text-2xl tracking-tight tabular-nums" data-testid="dialog-pro-price">
                      {formattedProPrice}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {interval === "year" ? t("/ano") : t("/mês")}
                    </span>
                  </div>
                  <p className="text-muted-foreground text-xs">
                    {interval === "year" && formattedMonthlyEquivalent
                      ? t("≈ {monthly}/mês · preço travado enquanto a assinatura estiver ativa.", {
                          monthly: formattedMonthlyEquivalent,
                        })
                      : t("Preço travado enquanto a assinatura estiver ativa.")}
                  </p>
                </div>

                <ul className="grid gap-1.5 text-xs">
                  <li className="flex items-center gap-2">
                    <CheckIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <span>
                      {t("{n} materiais por mês inclusos, sem precisar de chave de IA", {
                        n: PLANS.pro.monthlyCredits.toLocaleString(lang),
                      })}
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <span>{t("Geração e revisão por segundo modelo já prontas para usar")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <span>{t("Cancele quando quiser, sem burocracia")}</span>
                  </li>
                </ul>

                <div className="grid gap-2 pt-1">
                  <Button
                    size="lg"
                    className="w-full"
                    disabled={busy !== null || !proPrice}
                    onClick={() => void handleCheckout()}
                    data-testid="dialog-pro-cta"
                  >
                    {busy === "checkout" && <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />}
                    {t("Assinar o Pro")}
                  </Button>
                  <Link
                    href="/pricing"
                    onClick={() => onOpenChange(false)}
                    className="inline-flex items-center justify-center gap-1 text-center text-muted-foreground text-xs hover:text-foreground hover:underline"
                  >
                    {t("Ver todos os detalhes e perguntas frequentes")}
                    <ExternalLinkIcon className="size-3" aria-hidden="true" />
                  </Link>
                </div>
              </div>

              {errorText && (
                <p className="text-destructive text-xs" role="alert">
                  {errorText}
                </p>
              )}

              {byokSection}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
