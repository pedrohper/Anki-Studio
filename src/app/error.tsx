"use client";

import { AlertTriangleIcon, HomeIcon, RotateCcwIcon } from "lucide-react";
import { useEffect } from "react";
import { useT } from "@/components/app/common/i18n-provider";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  useEffect(() => {
    console.error("[anki-studio:error]", error);
  }, [error]);

  return (
    <main className="grid min-h-screen place-items-center bg-background px-6 py-16">
      <div className="grid max-w-md justify-items-center gap-5 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-destructive/10 text-destructive">
          <AlertTriangleIcon className="size-7" />
        </span>
        <div className="grid gap-2">
          <h1 className="font-semibold text-2xl tracking-tight">{t("Algo deu errado por aqui")}</h1>
          <p className="text-muted-foreground text-sm">
            {t("Ocorreu um erro inesperado ao carregar esta tela. Seus baralhos, abas e histórico continuam salvos.")}
          </p>
          {error.digest && (
            <p className="font-mono text-muted-foreground text-xs">{t("Código: {digest}", { digest: error.digest })}</p>
          )}
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={reset}>
            <RotateCcwIcon /> {t("Tentar novamente")}
          </Button>
          <Button variant="outline" onClick={() => window.location.assign("/")}>
            <HomeIcon /> {t("Ir para o início")}
          </Button>
        </div>
      </div>
    </main>
  );
}
