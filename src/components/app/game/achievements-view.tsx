"use client";

import { TrophyIcon } from "lucide-react";
import { useLang, useT } from "@/components/app/common/i18n-provider";
import { useGame } from "@/hooks/use-game";
import type { Tier } from "@/lib/shared/achievements";
import { AchievementBadge, TIER_LABEL } from "./achievement-badge";

const TIERS: Tier[] = ["bronze", "prata", "ouro", "lenda"];

/** Tela Conquistas: todas as conquistas por nível de dificuldade, com o progresso de cada uma. */
export function AchievementsView() {
  const t = useT();
  const lang = useLang();
  const { stats, achievements } = useGame();
  const unlocked = achievements.filter((item) => item.unlockedAt).length;

  return (
    <div className="grid gap-6">
      <header className="grid gap-1">
        <h1 className="flex items-center gap-2 font-semibold text-2xl tracking-tight">
          <TrophyIcon className="size-6 text-amber-500" /> {t("Conquistas")}
        </h1>
        <p className="text-muted-foreground">
          {t("{n} de {total} desbloqueadas · Nível {level} ({title})", {
            n: unlocked,
            total: achievements.length,
            level: stats.level,
            title: t(stats.levelTitle),
          })}{" "}
          · {stats.xp.toLocaleString(lang)} XP
        </p>
        <p className="text-muted-foreground text-sm">
          {t("Você ganha 1 XP por revisão no Anki e 5 XP por card criado aqui. Maior sequência:")}{" "}
          {stats.longestStreak === 1 ? t("1 dia") : t("{n} dias", { n: stats.longestStreak })}.
        </p>
      </header>

      {TIERS.map((tier) => {
        const items = achievements.filter((item) => item.achievement.tier === tier);
        return (
          <section key={tier} className="grid gap-3" aria-label={t(TIER_LABEL[tier])}>
            <h2 className="font-medium text-muted-foreground text-sm uppercase tracking-wide">{t(TIER_LABEL[tier])}</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid={`tier-${tier}`}>
              {items.map((item) => (
                <AchievementBadge key={item.achievement.id} item={item} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
