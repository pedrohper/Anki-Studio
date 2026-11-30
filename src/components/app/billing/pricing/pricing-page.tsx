"use client";

import {
  ArrowDownIcon,
  BookOpenIcon,
  ChevronDownIcon,
  Code2Icon,
  FileTextIcon,
  GlobeIcon,
  ListChecksIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
} from "lucide-react";
import Link from "next/link";
import { useLang, useLocale, useSetLocale, useT } from "@/components/app/common/i18n-provider";
import { Logo } from "@/components/app/common/logo";
import { ThemeToggle } from "@/components/app/common/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardDescription, CardHeader } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAccount } from "@/hooks/use-account";
import { type BillingInterval, CREDIT_COST, type Currency, PLANS } from "@/lib/billing/plans";
import { isLocale, LOCALE_NAMES, LOCALES } from "@/lib/i18n/core";
import { MAX_WORDS_PER_REQUEST } from "@/lib/schemas/api";
import { PART_MAX_CHARS } from "@/lib/shared/text";
import { SITE_LINKS } from "@/lib/site";
import { cn } from "@/lib/utils";
import { AccountMenu } from "../account-menu";
import { PlanCards } from "../plan-cards";
import { BillingProvider } from "../upgrade-dialog";

interface PricingPageViewProps {
  suggestedCurrency: Currency;
  initialHosted: boolean;
  defaultCurrency?: Currency;
  defaultInterval?: BillingInterval;
}

export function PricingPageView(props: PricingPageViewProps) {
  const t = useT();
  const lang = useLang();
  const locale = useLocale();
  const setLocale = useSetLocale();
  const { data: account } = useAccount();
  const hosted = account?.hosted ?? props.initialHosted;
  const trial = PLANS.free.trialCredits.toLocaleString(lang);
  const characters = PART_MAX_CHARS.toLocaleString(lang);
  const words = MAX_WORDS_PER_REQUEST.toLocaleString(lang);
  const credit = t("{n} crédito", { n: CREDIT_COST.generate.toLocaleString(lang) });

  const assurances = [
    { icon: Code2Icon, text: t("Código aberto (MIT)") },
    { icon: ShieldCheckIcon, text: t("Abas e histórico no seu navegador") },
    ...(hosted ? [{ icon: RefreshCwIcon, text: t("Cancele quando quiser") }] : []),
  ];

  const examples = [
    {
      icon: FileTextIcon,
      title: t("Aula de cerca de 6 páginas"),
      cost: credit,
      detail: t("Uma parte de até {chars} caracteres.", { chars: characters }),
    },
    {
      icon: BookOpenIcon,
      title: t("Capítulo de PDF de cerca de 20 páginas"),
      cost: t("Cerca de {n} créditos", { n: (3 * CREDIT_COST.generate).toLocaleString(lang) }),
      detail: t("Com {chars} caracteres, o total depende de como o texto é dividido em partes.", {
        chars: (50_000).toLocaleString(lang),
      }),
    },
    {
      icon: ListChecksIcon,
      title: t("Lista de até {n} palavras", { n: words }),
      cost: credit,
      detail: t("Uma rodada para criar cards de vocabulário."),
    },
  ];

  const faqs = [
    {
      question: t("O que acontece com os meus dados?"),
      answer: t(
        "No app online, abas, histórico e configurações ficam no seu navegador. Com sua própria chave, o material vai para o provedor de IA que você escolheu. Para estudar sem enviar material a um provedor de IA, rode o Anki Studio localmente com Ollama.",
      ),
      extra: hosted
        ? t(
            "Quando você usa créditos, o Anki Studio envia o material aos seus provedores de IA para gerar e revisar os cards.",
          )
        : undefined,
    },
    ...(hosted
      ? [
          {
            question: t("Posso cancelar quando quiser?"),
            answer: t(
              "Sim. Abra o menu da conta e selecione Gerenciar assinatura. Você mantém o acesso até o fim do período já pago.",
            ),
          },
          {
            question: t("O que é um crédito?"),
            answer: t(
              "Um crédito cobre a geração e revisão de uma parte de até {chars} caracteres ou de uma lista de até {words} palavras. Modelos premium gastam {premium} créditos por parte.",
              { chars: characters, words, premium: CREDIT_COST.generatePremium.toLocaleString(lang) },
            ),
          },
          {
            question: t("Como funciona o preço de fundador?"),
            answer: t(
              "Ao assinar com o preço de lançamento, você mantém esse valor enquanto a assinatura estiver ativa.",
            ),
          },
          {
            question: t("Por que existe um plano pago se o código é aberto?"),
            answer: t(
              "O Pro cobre o uso da IA e a hospedagem para quem prefere começar sem configurar um provedor. Todos os recursos continuam disponíveis com a sua própria chave.",
            ),
          },
        ]
      : []),
    {
      question: t("Preciso do Anki Desktop?"),
      answer: t(
        "Com o Anki Desktop e o complemento gratuito AnkiConnect, você envia os cards direto para o baralho. Você também pode baixar um arquivo .apkg e importá-lo no Anki, inclusive no celular.",
      ),
    },
  ];

  return (
    <BillingProvider>
      <div className="flex min-h-screen flex-col">
        <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-4">
            <Link
              href="/"
              className="shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Logo />
            </Link>
            <div className="flex min-w-0 items-center justify-end gap-1.5">
              <Select
                value={locale}
                items={LOCALE_NAMES}
                onValueChange={(value) => {
                  if (isLocale(value) && value !== locale) setLocale(value);
                }}
              >
                <SelectTrigger aria-label={t("Idioma")} size="sm" className="max-w-25 min-w-0 gap-1 px-2 text-xs">
                  <GlobeIcon className="hidden size-3.5 shrink-0 text-muted-foreground sm:block" aria-hidden="true" />
                  <SelectValue className="truncate" />
                </SelectTrigger>
                <SelectContent align="end">
                  {LOCALES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {LOCALE_NAMES[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <AccountMenu showCreditsPill={false} />
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main className="mx-auto grid w-full max-w-5xl flex-1 gap-10 px-4 py-10 sm:gap-14 sm:py-14">
          <section className="mx-auto grid max-w-2xl gap-4 text-center">
            <h1 className="text-balance font-semibold text-3xl tracking-tight sm:text-5xl">
              {hosted
                ? t("Grátis e de código aberto. Pague só se não quiser cuidar de chave de IA.")
                : t("Crie cards para o Anki com sua própria chave de IA.")}
            </h1>
            {hosted && (
              <p className="mx-auto max-w-xl text-muted-foreground leading-relaxed">
                {t(
                  "Com o Pro, é só abrir e estudar. Os créditos de IA já vêm inclusos e você pode começar sem configurar uma chave.",
                )}
              </p>
            )}
          </section>

          <section id="planos" aria-label={t("Planos disponíveis")} className="grid scroll-mt-20 gap-4">
            <PlanCards {...props} checkoutReturnPath="/pricing#planos" />
            {hosted && (
              <p className="text-center text-muted-foreground text-sm">
                {t("Primeira vez por aqui? Ganhe {n} materiais grátis ao entrar. Sem cartão.", { n: trial })}
              </p>
            )}
          </section>

          <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 border-y py-4 text-muted-foreground text-sm">
            {assurances.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-2">
                <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                {text}
              </li>
            ))}
          </ul>

          {hosted && (
            <section aria-labelledby="credits-heading" className="grid gap-4">
              <h2 id="credits-heading" className="font-semibold text-2xl tracking-tight">
                {t("Como os créditos são usados")}
              </h2>
              <div className="grid gap-4 md:grid-cols-3">
                {examples.map((example) => (
                  <Card key={example.title} size="sm">
                    <CardHeader>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <example.icon className="size-4 text-primary" aria-hidden="true" />
                        <Badge variant="secondary">{example.cost}</Badge>
                      </div>
                      <h3 className="font-medium">{example.title}</h3>
                      <CardDescription>{example.detail}</CardDescription>
                    </CardHeader>
                  </Card>
                ))}
              </div>
            </section>
          )}

          <section aria-labelledby="byok-heading" className="grid gap-3 rounded-xl border bg-muted/35 p-5 sm:p-6">
            <h2 id="byok-heading" className="font-semibold text-xl tracking-tight">
              {t("Grátis para sempre com a sua chave ou no seu computador")}
            </h2>
            <p className="max-w-2xl text-muted-foreground text-sm leading-relaxed">
              {t(
                "Use sua chave e pague o uso da IA direto ao provedor. Você também pode hospedar o Anki Studio e rodar a IA offline com Ollama. O código é aberto sob a licença MIT.",
              )}
            </p>
            <div>
              <a href={SITE_LINKS.repo} className={buttonVariants({ variant: "outline" })}>
                {t("Ver no GitHub")}
              </a>
            </div>
          </section>

          <section aria-labelledby="faq-heading" className="grid gap-4">
            <h2 id="faq-heading" className="font-semibold text-2xl tracking-tight">
              {t("Perguntas frequentes")}
            </h2>
            {faqs.map((faq) => (
              <details key={faq.question} className="group rounded-xl border bg-card px-4 py-3 text-sm">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium">
                  <span>{faq.question}</span>
                  <ChevronDownIcon
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="pt-2.5 text-muted-foreground leading-relaxed">
                  {faq.answer}
                  {faq.extra && <> {faq.extra}</>}
                </p>
              </details>
            ))}
          </section>

          <section className="grid gap-4 rounded-xl border bg-card p-6 text-center sm:p-10">
            <h2 className="text-balance font-semibold text-2xl tracking-tight">{t("Monte o seu próximo baralho")}</h2>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {hosted && (
                <a href="#planos" className={buttonVariants({ size: "lg" })}>
                  {t("Comparar planos")}
                  <ArrowDownIcon aria-hidden="true" />
                </a>
              )}
              <Link
                href="/"
                className={cn(
                  buttonVariants({ variant: hosted ? "outline" : "default", size: "lg" }),
                  "whitespace-normal",
                )}
              >
                {t("Começar grátis com sua chave")}
              </Link>
            </div>
          </section>
        </main>
      </div>
    </BillingProvider>
  );
}
