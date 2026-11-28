import { ShieldCheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Aviso conciso de privacidade sobre envio de material para provedores de
 * IA/TTS e armazenamento das chaves de API no navegador.
 */
export function PrivacyNotice({
  variant = "inline",
  className,
}: {
  variant?: "inline" | "footer";
  className?: string;
}) {
  const isFooter = variant === "footer";

  return (
    <aside
      aria-label="Aviso de privacidade"
      data-testid="privacy-notice"
      className={cn(
        isFooter
          ? "border-t bg-muted/20 text-muted-foreground text-xs"
          : "rounded-lg border bg-muted/30 p-3 text-muted-foreground text-xs",
        className,
      )}
    >
      <div className={cn("flex items-start gap-2.5", isFooter && "mx-auto max-w-7xl px-4 py-3")}>
        <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <p className="min-w-0 leading-relaxed">
          <span className="font-medium text-foreground">Privacidade:</span> o material enviado para gerar cards ou áudio
          é processado pelo provedor de IA/TTS selecionado (exceto ao usar Ollama local). A opção de lembrar chaves vem
          desligada por padrão — suas chaves de IA, voz e AnkiConnect ficam só nesta sessão do navegador e só são salvas
          entre sessões se você ativá-la nas Configurações.
        </p>
      </div>
    </aside>
  );
}
