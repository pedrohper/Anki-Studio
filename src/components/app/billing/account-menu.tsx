"use client";

import { useQueryClient } from "@tanstack/react-query";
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
import { ACCOUNT_QUERY_KEY, useAccount } from "@/hooks/use-account";
import { openPortal, signOutAccount } from "@/lib/client/billing";
import { toast } from "@/lib/client/toast";
import { ANONYMOUS_ACCOUNT } from "@/lib/schemas/billing";
import { CreditsBadge } from "./credits-badge";
import { formatShortDate } from "./format";
import { openUpgradeDialog } from "./upgrade-events";

function userInitials(name: string | null | undefined, email: string): string {
  const source = name?.trim() || email.trim();
  if (!source) return "?";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function AccountMenu({ showCreditsPill = true }: { showCreditsPill?: boolean }) {
  const t = useT();
  const lang = useLang();
  const { data: account } = useAccount();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<"portal" | "signout" | null>(null);

  // Fora do modo hosted, o plano pago fica completamente invisível.
  if (!account?.hosted) return null;

  if (!account.signedIn) {
    return (
      <Button variant="outline" size="sm" onClick={() => openUpgradeDialog("sign_in")} aria-label={t("Entrar")}>
        <LogInIcon className="size-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">{t("Entrar")}</span>
      </Button>
    );
  }

  const email = account.user?.email ?? "";
  const displayName = account.user?.name?.trim() || email;
  const initials = userInitials(account.user?.name, email);
  const hasSubscription = account.plan === "pro" || account.subscription !== null;
  const { suggestedCurrency } = account;

  const handleUpgrade = () => openUpgradeDialog("upgrade");

  async function handleManage() {
    setBusy("portal");
    try {
      const portal = await openPortal();
      window.location.assign(portal.url);
    } catch {
      toast.error(t("Não foi possível abrir o portal da assinatura."));
    } finally {
      setBusy(null);
    }
  }

  async function handleSignOut() {
    setBusy("signout");
    try {
      await signOutAccount();
      await queryClient.cancelQueries({ queryKey: ACCOUNT_QUERY_KEY });
      queryClient.setQueryData(ACCOUNT_QUERY_KEY, { ...ANONYMOUS_ACCOUNT, hosted: true, suggestedCurrency });
      void queryClient.invalidateQueries({ queryKey: ACCOUNT_QUERY_KEY });
      toast.success(t("Você saiu da sua conta."));
    } catch {
      toast.error(t("Não foi possível sair da conta."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      {showCreditsPill && (
        <CreditsBadge credits={account.credits} onClick={handleUpgrade} className="hidden sm:inline-flex" />
      )}

      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              size="sm"
              className="max-w-44 gap-1.5 px-2"
              aria-label={t("Conta de {email}", { email: email || displayName })}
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

        <DropdownMenuContent align="end" className="w-64">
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
              <Badge variant={account.plan === "pro" ? "default" : "secondary"}>
                {account.plan === "pro" ? t("Plano Pro") : t("Plano grátis")}
              </Badge>
              <CreditsBadge credits={account.credits} />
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
