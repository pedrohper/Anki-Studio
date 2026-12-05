import { HomeIcon, SearchXIcon } from "lucide-react";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { LOCALE_COOKIE, resolveLocale, translate } from "@/lib/i18n/core";

export default async function NotFound() {
  const locale = resolveLocale((await cookies()).get(LOCALE_COOKIE)?.value, (await headers()).get("accept-language"));
  const t = (text: string) => translate(locale, text);
  return (
    <main className="grid min-h-screen place-items-center bg-background px-6 py-16">
      <div className="grid max-w-md justify-items-center gap-5 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-muted text-muted-foreground">
          <SearchXIcon className="size-7" />
        </span>
        <div className="grid gap-2">
          <p className="font-mono text-muted-foreground text-xs uppercase tracking-widest">{t("Erro 404")}</p>
          <h1 className="font-semibold text-2xl tracking-tight">{t("Página não encontrada")}</h1>
          <p className="text-muted-foreground text-sm">{t("O endereço que você acessou não existe ou foi movido.")}</p>
        </div>
        <Link href="/" className={buttonVariants()}>
          <HomeIcon /> {t("Voltar para o Anki Studio")}
        </Link>
      </div>
    </main>
  );
}
