import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { headers } from "next/headers";
import { ThemeProvider } from "next-themes";
import { PwaRegister } from "@/components/app/common/pwa-register";
import { PrivacyNotice } from "@/components/app/settings/privacy-notice";
import { readCspNonce } from "@/lib/server/security-headers";
import { Providers } from "./providers";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

const description =
  "Crie abas de estudo personalizadas, transforme PDFs, links, vídeos e listas de palavras em flashcards com a IA que preferir e envie direto para o Anki.";

export const metadata: Metadata = {
  // Endereço público, usado nas prévias de link (LinkedIn, WhatsApp). Na Vercel, o Next usa o domínio do deploy.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "Anki Studio · flashcards com IA do seu jeito",
  description,
  openGraph: {
    title: "Anki Studio · flashcards com IA do seu jeito",
    description,
    type: "website",
    locale: "pt_BR",
  },
  twitter: { card: "summary_large_image" },
  appleWebApp: { capable: true, title: "Anki Studio", statusBarStyle: "default" },
};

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

  return (
    <html
      lang="pt-BR"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange nonce={nonce}>
          <Providers>
            {children}
            <PrivacyNotice variant="footer" />
          </Providers>
        </ThemeProvider>
        <PwaRegister />
      </body>
    </html>
  );
}
