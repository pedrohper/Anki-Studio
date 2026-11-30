"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useLang, useT } from "@/components/app/common/i18n-provider";
import { readUsage } from "@/lib/client/usage";
import { PROVIDERS } from "@/lib/llm/providers";
import { monthKey, summarizeMonth } from "@/lib/shared/usage-book";

const usd = (value: number, lang: string) =>
  value.toLocaleString(lang, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: value > 0 && value < 0.01 ? 4 : 2,
    maximumFractionDigits: value > 0 && value < 0.01 ? 4 : 2,
  });
const tokens = (value: number, lang: string) =>
  value.toLocaleString(lang, { notation: "compact", maximumFractionDigits: 1 });

function monthLabel(month: string, lang: string) {
  const [year, number] = month.split("-").map(Number);
  return new Date(year ?? 2026, (number ?? 1) - 1, 1).toLocaleDateString(lang, { month: "long", year: "numeric" });
}

/**
 * Quanto cada provedor de IA já gastou, por mês. É uma estimativa pelos tokens
 * que a própria IA informa e pelos preços oficiais; o valor exato está no painel
 * de cada provedor.
 */
export function UsagePanel() {
  const t = useT();
  const lang = useLang();
  const { data: book = {} } = useQuery({ queryKey: ["usage"], queryFn: readUsage });
  const months = [...new Set([monthKey(), ...Object.keys(book)])].sort().reverse();
  const [month, setMonth] = useState(monthKey());
  const summary = summarizeMonth(book, month);
  const max = Math.max(...summary.lines.map((line) => line.cost ?? 0), 0);

  return (
    <div className="grid gap-3 text-sm" data-testid="usage-panel">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p>
          <span className="font-semibold text-2xl tabular-nums">{usd(summary.cost, lang)}</span>{" "}
          <span className="text-muted-foreground">
            {summary.calls === 1 ? t("em 1 chamada") : t("em {n} chamadas", { n: summary.calls })}
            {summary.hasUnknown ? ` ${t("(+ modelos sem preço conhecido)")}` : ""}
          </span>
        </p>
        {months.length > 1 && (
          <select
            aria-label={t("Mês")}
            className="rounded-md border bg-background px-2 py-1 text-sm"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
          >
            {months.map((item) => (
              <option key={item} value={item}>
                {monthLabel(item, lang)}
              </option>
            ))}
          </select>
        )}
      </div>
      {summary.lines.length === 0 ? (
        <p className="text-muted-foreground">
          {t("Nenhum gasto com IA em {month}.", { month: monthLabel(month, lang) })}
        </p>
      ) : (
        <table className="w-full text-left">
          <thead className="text-muted-foreground text-xs">
            <tr>
              <th className="py-1 font-normal">{t("Modelo")}</th>
              <th className="py-1 text-right font-normal">{t("Chamadas")}</th>
              <th className="py-1 text-right font-normal">{t("Tokens (entrada / saída)")}</th>
              <th className="py-1 text-right font-normal">{t("Custo")}</th>
            </tr>
          </thead>
          <tbody>
            {summary.lines.map((line) => (
              <tr key={`${line.provider}/${line.model}`} className="border-t">
                <td className="py-1.5">
                  <span className="block font-medium">{PROVIDERS[line.provider]?.name ?? line.provider}</span>
                  <span className="block truncate text-muted-foreground text-xs">{line.model}</span>
                  {line.cost !== null && max > 0 && (
                    <span className="mt-1 block h-1 rounded-full bg-muted">
                      <span
                        className="block h-full rounded-full bg-primary"
                        style={{ width: `${Math.max(2, (line.cost / max) * 100)}%` }}
                      />
                    </span>
                  )}
                </td>
                <td className="py-1.5 text-right tabular-nums">{line.calls}</td>
                <td className="py-1.5 text-right text-muted-foreground tabular-nums">
                  {tokens(line.input, lang)} / {tokens(line.output, lang)}
                </td>
                <td className="py-1.5 text-right tabular-nums">{line.cost === null ? "—" : usd(line.cost, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-muted-foreground text-xs">
        {t(
          "Estimativa pelos tokens que cada IA informa e pelos preços de setembro de 2026. O valor exato está no painel de cada provedor.",
        )}
      </p>
    </div>
  );
}
