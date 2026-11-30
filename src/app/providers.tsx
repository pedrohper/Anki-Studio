"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { useEffect, useState } from "react";
import { I18nProvider } from "@/components/app/common/i18n-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { onUsageRecorded } from "@/lib/client/api";
import type { Locale } from "@/lib/i18n/core";

export function Providers({ children, nonce, locale }: { children: React.ReactNode; nonce?: string; locale: Locale }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          // Ao voltar para o app, busca de novo: com os dados no PC, outro aparelho pode ter mudado algo.
          queries: { staleTime: 5_000, refetchOnWindowFocus: true },
          mutations: { retry: false },
        },
      }),
  );

  // Gasto novo com IA? Atualiza o painel de custos.
  useEffect(() => onUsageRecorded(() => void queryClient.invalidateQueries({ queryKey: ["usage"] })), [queryClient]);

  return (
    <I18nProvider locale={locale}>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange nonce={nonce}>
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            {children}
            <Toaster richColors position="bottom-right" />
          </TooltipProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </I18nProvider>
  );
}
