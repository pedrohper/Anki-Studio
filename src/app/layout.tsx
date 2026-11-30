import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { PwaRegister } from "@/components/app/common/pwa-register";
import { HTML_LANG, LOCALE_COOKIE, type Locale, OG_LOCALE, resolveLocale, translate } from "@/lib/i18n/core";
import { readCspNonce } from "@/lib/server/security-headers";
import { Providers } from "./providers";
import "./globals.css";

async function requestLocale(): Promise<Locale> {
  return resolveLocale((await cookies()).get(LOCALE_COOKIE)?.value, (await headers()).get("accept-language"));
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();
  const title = translate(locale, "Anki Studio · flashcards com IA do seu jeito");
  const description = translate(
    locale,
    "Crie abas de estudo personalizadas, transforme PDFs, links, vídeos e listas de palavras em flashcards com a IA que preferir e envie direto para o Anki.",
  );
  return {
    // Endereço público, usado nas prévias de link (LinkedIn, WhatsApp). Na Vercel, o Next usa o domínio do deploy.
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
    title,
    description,
    openGraph: { title, description, type: "website", locale: OG_LOCALE[locale] },
    twitter: { card: "summary_large_image" },
    appleWebApp: { capable: true, title: "Anki Studio", statusBarStyle: "default" },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // A leitura dos cabeçalhos torna o layout dinâmico por requisição, requisito
  // do Next.js para aplicar o nonce de CSP nos scripts internos e no tema.
  const nonce = readCspNonce(await headers());
  const locale = await requestLocale();

  return (
    <html
      lang={HTML_LANG[locale]}
      data-locale={locale}
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">
        <Providers nonce={nonce} locale={locale}>
          {children}
        </Providers>
        <PwaRegister />
      </body>
    </html>
  );
}
