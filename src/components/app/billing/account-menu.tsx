"use client";

import {
  ChevronDownIcon,
  CreditCardIcon,
  Loader2Icon,
  LogInIcon,
  LogOutIcon,
  SparklesIcon,
  TagIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useLang, useT } from "@/components/app/common/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAccount, useInvalidateAccount } from "@/hooks/use-account";
import { openPortal, signOutAccount } from "@/lib/client/billing";
import { toast } from "@/lib/client/toast";
import type { AccountStatus } from "@/lib/schemas/billing";
import { CreditsBadge } from "./credits-badge";
import { formatShortDate } from "./format";
import { openUpgradeDialog } from "./upgrade-dialog";

export interface AccountMenuProps {
  /** Sobrescreve os dados da conta (útil em testes). */
  account?: AccountStatus;
  /** Mostra a pílula de créditos ao lado do botão da conta. Padrão: true. */
  showCreditsPill?: boolean;
  onSignIn?: () => void;
  onUpgrade?: () => void;
  onManageSubscription?: () => void | Promise<void>;
  onSignOut?: () => void | Promise<void>;
}

function userInitials(name: string | null | undefined, email: string): string {
  const source = name?.trim() || email.trim();
  if (!source) return "?";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function AccountMenu({
  account: accountProp,
  showCreditsPill = true,
  onSignIn,
  onUpgrade,
  onManageSubscription,
  onSignOut,
}: AccountMenuProps) {
  const t = useT();
  const lang = useLang();
  const { data: fetchedAccount } = useAccount();
  const invalidateAccount = useInvalidateAccount();
  const [busy, setBusy] = useState<"portal" | "signout" | null>(null);

  const account = accountProp ?? fetchedAccount;

  // Fora do modo hosted, o plano pago fica completamente invisível.
  if (!account?.hosted) return null;

  if (!account.signedIn) {
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={() => (onSignIn ? onSignIn() : openUpgradeDialog("sign_in"))}
        data-testid="account-sign-in"
      >
        <LogInIcon className="size-3.5" aria-hidden="true" />
        <span>{t("Entrar")}</span>
      </Button>
    );
  }

  const email = account.user?.email ?? "";
  const displayName = account.user?.name?.trim() || email;
  const initials = userInitials(account.user?.name, email);
  const hasSubscription = account.plan === "pro" || account.subscription !== null;

  const handleUpgrade = () => {
    if (onUpgrade) onUpgrade();
    else openUpgradeDialog("upgrade");
  };

  async function handleManage() {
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
  }

  async function handleSignOut() {
    setBusy("signout");
    try {
      if (onSignOut) {
        await onSignOut();
      } else {
        await signOutAccount();
        await invalidateAccount();
      }
      toast.success(t("Você saiu da sua conta."));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Não foi possível sair da conta."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex items-center gap-1.5" data-testid="account-menu">
      {showCreditsPill && (
        <CreditsBadge
          balance={account.credits.balance}
          monthlyAllowance={account.credits.monthlyAllowance}
          renewsAt={account.credits.renewsAt}
          plan={account.plan}
          onClick={handleUpgrade}
        />
      )}

      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              size="sm"
              className="max-w-44 gap-1.5 px-2"
              aria-label={t("Conta de {email}", { email: email || displayName })}
              data-testid="account-menu-trigger"
            />
          }
        >
          <span
            aria-hidden="true"
            className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/15 font-semibold text-primary text-xs"
          >
            {initials}
          </span>
          <span className="hidden truncate sm:inline">{displayName}</span>
          <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className="w-64" data-testid="account-menu-content">
          <div className="grid gap-2 px-2 py-2">
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/15 font-semibold text-primary text-xs"
              >
                {initials}
              </span>
              <div className="min-w-0">
                {account.user?.name && <p className="truncate font-medium text-sm">{account.user.name}</p>}
                {email && <p className="truncate text-muted-foreground text-xs">{email}</p>}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <Badge variant={account.plan === "pro" ? "default" : "secondary"} data-testid="account-plan-badge">
                {account.plan === "pro" ? t("Plano Pro") : t("Plano grátis")}
              </Badge>
              <CreditsBadge
                balance={account.credits.balance}
                monthlyAllowance={account.credits.monthlyAllowance}
                renewsAt={account.credits.renewsAt}
                plan={account.plan}
              />
            </div>

            {account.subscription?.status === "past_due" ? (
              <p className="text-destructive text-xs">{t("Pagamento pendente")}</p>
            ) : account.subscription?.cancelAtPeriodEnd ? (
              <p className="text-muted-foreground text-xs">
                {t("Acesso ativo até {date}", { date: formatShortDate(account.subscription.currentPeriodEnd, lang) })}
              </p>
            ) : account.credits.renewsAt ? (
              <p className="text-muted-foreground text-xs">
                {t("Renova em {date}", { date: formatShortDate(account.credits.renewsAt, lang) })}
              </p>
            ) : null}
          </div>

          <DropdownMenuSeparator />

          {hasSubscription ? (
            <DropdownMenuItem disabled={busy !== null} onClick={() => void handleManage()}>
              {busy === "portal" ? <Loader2Icon className="animate-spin" /> : <CreditCardIcon />}
              {t("Gerenciar assinatura")}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onClick={handleUpgrade}>
              <SparklesIcon />
              {t("Assinar o Pro")}
            </DropdownMenuItem>
          )}

          <DropdownMenuItem render={<Link href="/pricing" />}>
            <TagIcon />
            {t("Planos e preços")}
          </DropdownMenuItem>

          <DropdownMenuSeparator />

          <DropdownMenuItem variant="destructive" disabled={busy !== null} onClick={() => void handleSignOut()}>
            {busy === "signout" ? <Loader2Icon className="animate-spin" /> : <LogOutIcon />}
            {t("Sair")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
