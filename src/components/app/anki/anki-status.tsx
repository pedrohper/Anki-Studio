"use client";

import { useT } from "@/components/app/common/i18n-provider";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAnkiStatus } from "@/hooks/use-studio";
import { cn } from "@/lib/utils";

export function AnkiStatus({ onOpenHelp }: { onOpenHelp: () => void }) {
  const t = useT();
  const { data, isPending, refetch, isFetching } = useAnkiStatus();
  const connected = data?.connected ?? false;
  const label = isPending
    ? t("Procurando o Anki…")
    : connected
      ? t("Anki conectado · {n} baralhos", { n: data?.decks.length ?? 0 })
      : t("Anki desconectado");

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            onClick={() => (connected ? refetch() : onOpenHelp())}
            aria-label={label}
            data-testid="anki-status"
          />
        }
      >
        <span
          className={cn(
            "size-2 rounded-full",
            isPending || isFetching
              ? "animate-pulse bg-amber-500"
              : connected
                ? "bg-emerald-500"
                : "bg-muted-foreground/50",
          )}
        />
        <span className="hidden sm:inline">{label}</span>
        <span className="sm:hidden">Anki</span>
      </TooltipTrigger>
      <TooltipContent>
        {connected
          ? t("Clique para atualizar a lista de baralhos.")
          : t("Clique para ver o passo a passo de como conectar o Anki. Sem Anki, você ainda pode baixar um .apkg.")}
      </TooltipContent>
    </Tooltip>
  );
}
