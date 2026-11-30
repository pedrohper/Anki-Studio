import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { PricingPageView } from "@/components/app/billing/pricing/pricing-page";
import { currencyForCountry } from "@/lib/billing/plans";
import { LOCALE_COOKIE, type Locale, resolveLocale, translate } from "@/lib/i18n/core";

async function currentLocale(): Promise<Locale> {
  return resolveLocale((await cookies()).get(LOCALE_COOKIE)?.value, (await headers()).get("accept-language"));
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale();
  const title = translate(locale, "Preços · Anki Studio");
  const description = translate(
    locale,
    "Grátis e de código aberto com sua própria chave de IA, ou assine o Pro com créditos inclusos e sem configuração.",
  );
  return {
    title,
    description,
    openGraph: { title, description, type: "website" },
  };
}

export default async function PricingPage() {
  const requestHeaders = await headers();
  const country = requestHeaders.get("x-vercel-ip-country") ?? requestHeaders.get("cf-ipcountry");
  const initialCurrency = currencyForCountry(country);

  return <PricingPageView initialCurrency={initialCurrency} />;
}
