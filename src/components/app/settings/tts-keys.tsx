"use client";

import { CheckCircle2Icon, ExternalLinkIcon } from "lucide-react";
import { useId, useState } from "react";
import { useT } from "@/components/app/common/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setTtsKey, useSettings } from "@/lib/client/settings";
import { KEYED_TTS_PROVIDERS, type KeyedTtsProviderId, TTS_PROVIDERS } from "@/lib/tts/voices";

/** Chaves dos provedores de voz pagos. Ficam só neste navegador, como as de IA. */
export function TtsKeys() {
  return (
    <div className="grid gap-2">
      {KEYED_TTS_PROVIDERS.map((provider) => (
        <TtsKeyRow key={provider} provider={provider} />
      ))}
    </div>
  );
}

function TtsKeyRow({ provider }: { provider: KeyedTtsProviderId }) {
  const t = useT();
  const id = useId();
  const info = TTS_PROVIDERS[provider];
  const settings = useSettings();
  const saved = settings.ttsKeys[provider] ?? "";
  const usesAiKey = provider === "openai" && !saved && Boolean(settings.providerKeys.openai);
  const [draft, setDraft] = useState("");

  return (
    <details className="rounded-lg border px-3 py-2">
      <summary className="flex cursor-pointer items-center gap-2 text-sm">
        <span className="font-medium">{info.name}</span>
        <span className="text-muted-foreground text-xs">
          · {saved ? t("chave salva") : usesAiKey ? t("usa a chave de IA da OpenAI") : t("sem chave")}
        </span>
      </summary>
      <div className="grid gap-2 pt-3">
        <p className="text-muted-foreground text-xs">{t(info.tagline)}</p>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setTtsKey(provider, draft);
            setDraft("");
          }}
        >
          <label htmlFor={`${id}-key`} className="sr-only">
            {t("Chave de voz de {name}", { name: info.name })}
          </label>
          <Input
            id={`${id}-key`}
            type="password"
            autoComplete="off"
            placeholder={saved ? t("Trocar a chave") : t("Chave de {name}", { name: info.name })}
            className="h-8"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" variant="secondary" className="h-8" disabled={!draft.trim()}>
            {t("Salvar")}
          </Button>
        </form>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {saved ? (
            <span className="flex items-center gap-2 text-muted-foreground">
              <CheckCircle2Icon className="size-3.5 text-emerald-600" />{" "}
              {t("Chave salva. Teste no botão “Ouvir” da aba.")}
              <Button variant="ghost" size="xs" onClick={() => setTtsKey(provider, "")}>
                {t("Remover")}
              </Button>
            </span>
          ) : (
            <span />
          )}
          {info.keyUrl && (
            <a
              className="inline-flex items-center gap-1 text-primary hover:underline"
              href={info.keyUrl}
              target="_blank"
              rel="noreferrer"
            >
              {t("Criar chave")} <ExternalLinkIcon className="size-3" />
            </a>
          )}
        </div>
      </div>
    </details>
  );
}
