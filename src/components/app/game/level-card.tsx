"use client";

import { FlameIcon, TrophyIcon } from "lucide-react";
import { useLang, useT } from "@/components/app/common/i18n-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useGame } from "@/hooks/use-game";
import { cn } from "@/lib/utils";

/**
 * Faixa compacta de progresso (tela Início): nível, XP, sequência e atalho
 * para as conquistas, sem disputar espaço com a ação principal.
 */
export function LevelCard({ onOpenAchievements }: { onOpenAchievements: () => void }) {
  const t = useT();
  const lang = useLang();
  const { stats, achievements } = useGame();
  const unlockedCount = achievements.filter((item) => item.unlockedAt).length;
  const percent = Math.round((stats.levelXp / stats.levelSize) * 100);
  return (
    <Card data-testid="level-card" size="sm">
      <CardContent className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
          <div
            className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 font-bold text-lg text-white shadow-indigo-500/25 shadow-md"
            aria-hidden
          >
            {stats.level}
          </div>
          <div className="grid min-w-0 flex-1 gap-1">
            <p className="truncate font-medium text-sm">
              {t("Nível {level}", { level: stats.level })} · {t(stats.levelTitle)}
            </p>
            <div
              className="h-2 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label={t("XP até o próximo nível")}
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-[width] duration-1000 ease-out"
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="text-muted-foreground text-xs tabular-nums">{stats.xp.toLocaleString(lang)} XP</p>
          </div>
        </div>
        <span className="flex items-center gap-1 text-muted-foreground text-sm">
          <FlameIcon className={cn("size-4", stats.streak >= 3 ? "flame text-orange-500" : "text-muted-foreground")} />
          <span data-testid="streak">
            {stats.streak === 1 ? t("1 dia seguido") : t("{n} dias seguidos", { n: stats.streak })}
          </span>
        </span>
        <Button size="sm" variant="ghost" onClick={onOpenAchievements}>
          <TrophyIcon className="text-amber-500" /> {unlockedCount}/{achievements.length} · {t("ver todas")}
        </Button>
      </CardContent>
    </Card>
  );
}
