import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { PricingPageView } from "@/components/app/billing/pricing/pricing-page";
import { currencyForCountry } from "@/lib/billing/plans";
import { LOCALE_COOKIE, OG_LOCALE, resolveLocale, translate } from "@/lib/i18n/core";
import { billingIntervalSchema, currencySchema } from "@/lib/schemas/billing";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveLocale((await cookies()).get(LOCALE_COOKIE)?.value, (await headers()).get("accept-language"));
  const title = translate(locale, "Preços · Anki Studio");
  const description = translate(
    locale,
    "Crie cards para o Anki com sua própria chave de IA ou rode no seu computador.",
  );
  return {
    title,
    description,
    openGraph: { title, description, type: "website", locale: OG_LOCALE[locale] },
  };
}

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const requestHeaders = await headers();
  const { currency, interval } = await searchParams;
  const country = requestHeaders.get("x-vercel-ip-country") ?? requestHeaders.get("cf-ipcountry");

  return (
    <PricingPageView
      suggestedCurrency={currencyForCountry(country)}
      defaultCurrency={currencySchema.safeParse(currency).data}
      defaultInterval={billingIntervalSchema.safeParse(interval).data}
      initialHosted={process.env.ANKI_STUDIO_MODE?.trim().toLowerCase() === "hosted"}
    />
  );
}
