"use client";

import { ShieldCheckIcon } from "lucide-react";
import { useT } from "@/components/app/common/i18n-provider";

export function PrivacyNotice() {
  const t = useT();
  return (
    <aside aria-label={t("Aviso de privacidade")} className="flex items-start gap-2.5 text-muted-foreground text-xs">
      <ShieldCheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p>
        {t(
          "O provedor escolhido recebe o material e a chave necessários para gerar cards ou áudio. O Ollama processa o material no servidor em que foi configurado. As chaves de IA, voz e AnkiConnect ficam na sessão do navegador por padrão e só são lembradas neste aparelho se você ativar a opção acima.",
        )}
      </p>
    </aside>
  );
}
