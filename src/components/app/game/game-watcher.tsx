"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useT } from "@/components/app/common/i18n-provider";
import { ACHIEVEMENTS_KEY, useGame } from "@/hooks/use-game";
import { celebrate } from "@/lib/client/celebrate";
import * as db from "@/lib/client/db";
import { toast } from "@/lib/client/toast";
import { newlyUnlocked, type Tier } from "@/lib/shared/achievements";
import { toIsoDay } from "@/lib/shared/stats";

const TIER_ORDER: Tier[] = ["bronze", "prata", "ouro", "lenda"];
const CELEBRATED_DAY_KEY = "celebratedDay";

/**
 * Fica de olho no progresso e comemora: conquista nova (confete + aviso) e o
 * "dia zerado" (tudo o que o Anki tinha para hoje revisado), uma vez por dia.
 */
export function GameWatcher() {
  const t = useT();
  const { stats, unlocked, ready } = useGame();
  const queryClient = useQueryClient();
  const busy = useRef(false);

  useEffect(() => {
    if (!ready || busy.current) return;
    const saved = unlocked ?? {};
    const fresh = newlyUnlocked(stats, saved);
    if (fresh.length === 0) return;
    busy.current = true;

    const now = new Date().toISOString();
    const next = { ...saved, ...Object.fromEntries(fresh.map((item) => [item.id, now])) };
    void db
      .setKv(ACHIEVEMENTS_KEY, next)
      .then(() => queryClient.invalidateQueries({ queryKey: [ACHIEVEMENTS_KEY] }))
      .finally(() => {
        busy.current = false;
      });

    const top = fresh.reduce((best, item) =>
      TIER_ORDER.indexOf(item.tier) > TIER_ORDER.indexOf(best.tier) ? item : best,
    );
    void celebrate(top.tier);
    // Na primeira vez (ou depois de muito tempo) podem vir várias juntas: um aviso só.
    if (unlocked === null || fresh.length > 3) {
      toast.success(t("{n} conquistas desbloqueadas! 🏆", { n: fresh.length }), {
        description: fresh.map((item) => `${item.emoji} ${t(item.title)}`).join(" · "),
        duration: 8_000,
      });
    } else {
      for (const item of fresh) {
        toast.success(t("Conquista: {title}", { title: t(item.title) }), {
          description: t(item.description),
          icon: item.emoji,
          duration: 6_000,
        });
      }
    }
  }, [ready, stats, unlocked, queryClient, t]);

  // Dia zerado: comemora uma vez por dia.
  useEffect(() => {
    if (!ready || !stats.dayCleared) return;
    const today = toIsoDay(new Date());
    void db.getKv<string>(CELEBRATED_DAY_KEY).then(async (last) => {
      if (last === today) return;
      await db.setKv(CELEBRATED_DAY_KEY, today);
      void celebrate("day");
      toast.success(t("Dia zerado! 🎉"), {
        description: t("Você revisou tudo o que o Anki tinha para hoje ({n} revisões).", { n: stats.reviewedToday }),
      });
    });
  }, [ready, stats.dayCleared, stats.reviewedToday, t]);

  return null;
}
