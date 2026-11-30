"use client";

import { Loader2Icon, LockIcon } from "lucide-react";
import { useId, useState } from "react";
import { useT } from "@/components/app/common/i18n-provider";
import { Logo } from "@/components/app/common/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client/api";
import { safeReturnPath } from "@/lib/shared/navigation";

/** Só aceita voltar para um caminho do próprio site. */
function returnPath(): string {
  return safeReturnPath(new URLSearchParams(window.location.search).get("voltar"));
}

export function LoginForm() {
  const t = useT();
  const id = useId();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await api.login(pin);
      window.location.replace(returnPath());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Não deu para entrar."));
      setPin("");
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid w-full max-w-sm gap-5 rounded-2xl border bg-card p-6 shadow-sm">
      <Logo />
      <div className="grid gap-1">
        <h1 className="flex items-center gap-2 font-semibold text-lg">
          <LockIcon className="size-4 text-primary" /> {t("Digite o seu PIN")}
        </h1>
        <p className="text-muted-foreground text-sm">{t("Use o PIN configurado neste servidor.")}</p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-pin`}>PIN</Label>
        <Input
          id={`${id}-pin`}
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={12}
          autoComplete="current-password"
          className="text-center text-lg tracking-[0.5em]"
          autoFocus
          value={pin}
          onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
          aria-invalid={Boolean(error)}
        />
        {error && (
          <p className="text-destructive text-sm" role="alert">
            {t(error)}
          </p>
        )}
      </div>
      <Button type="submit" disabled={pending || pin.length < 4}>
        {pending && <Loader2Icon className="animate-spin" />} {t("Entrar")}
      </Button>
      <p className="text-muted-foreground text-xs">{t("A sessão dura até 30 dias e expira após 14 dias sem uso.")}</p>
    </form>
  );
}
