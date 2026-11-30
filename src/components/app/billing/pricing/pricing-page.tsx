"use client";

import {
  ArrowLeftIcon,
  BookOpenIcon,
  ChevronDownIcon,
  Code2Icon,
  FileTextIcon,
  GlobeIcon,
  KeyRoundIcon,
  ListChecksIcon,
  QrCodeIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from "lucide-react";
import Link from "next/link";
import { useLang, useLocale, useSetLocale, useT } from "@/components/app/common/i18n-provider";
import { Logo } from "@/components/app/common/logo";
import { ThemeToggle } from "@/components/app/common/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CREDIT_COST, type Currency, PLANS } from "@/lib/billing/plans";
import { isLocale, LOCALE_NAMES, LOCALES } from "@/lib/i18n/core";
import { PART_MAX_CHARS } from "@/lib/shared/text";
import { SITE_LINKS } from "@/lib/site";
import { cn } from "@/lib/utils";
import { AccountMenu } from "../account-menu";
import { PlanCards } from "../plan-cards";
import { BillingProvider, openUpgradeDialog } from "../upgrade-dialog";

export interface PricingPageViewProps {
  /** Moeda sugerida no servidor pelo país do visitante (ex.: BRL no Brasil). */
  initialCurrency?: Currency;
}

export function PricingPageView({ initialCurrency = "USD" }: PricingPageViewProps) {
  const t = useT();
  const lang = useLang();
  const locale = useLocale();
  const setLocale = useSetLocale();

  const creditExamples = [
    {
      icon: FileTextIcon,
      title: t("Uma aula de ~6 páginas"),
      cost: t("{n} crédito", { n: CREDIT_COST.generate.toLocaleString(lang) }),
      detail: t("Anotações, artigo ou transcrição de até {chars} caracteres, gerados e revisados.", {
        chars: PART_MAX_CHARS.toLocaleString(lang),
      }),
    },
    {
      icon: BookOpenIcon,
      title: t("Um capítulo de PDF (~20 páginas)"),
      cost: t("≈ {n} créditos", { n: (3 * CREDIT_COST.generate).toLocaleString(lang) }),
      detail: t("Cerca de 50.000 caracteres divididos automaticamente em 3 partes, sem cortar nada."),
    },
    {
      icon: ListChecksIcon,
      title: t("Lista de até 40 palavras ou pontos fracos"),
      cost: t("{n} crédito", { n: CREDIT_COST.weakSpots.toLocaleString(lang) }),
      detail: t("Frases i+1 para idiomas ou análise dos cards que você mais erra no Anki."),
    },
  ];

  const trustItems = [
    { icon: Code2Icon, label: t("Código aberto (MIT)") },
    { icon: RefreshCwIcon, label: t("Cancele quando quiser") },
    { icon: ShieldCheckIcon, label: t("Seus dados ficam no seu navegador") },
    { icon: QrCodeIcon, label: t("Cartão ou Pix no Brasil") },
  ];

  const faqs = [
    {
      question: t("O que é um crédito?"),
      answer: t(
        "1 crédito equivale a 1 material de até {chars} caracteres gerado e revisado pelo segundo modelo — mais ou menos uma aula de algumas páginas. Uma lista de até 40 palavras ou uma análise de pontos fracos também custam 1 crédito. Modelos premium custam {premium} créditos; roteamento, prompt da aba e sugestões de melhoria são gratuitos.",
        {
          chars: PART_MAX_CHARS.toLocaleString(lang),
          premium: CREDIT_COST.generatePremium.toLocaleString(lang),
        },
      ),
    },
    {
      question: t("Como funciona o preço de fundador?"),
      answer: t(
        "Os valores atuais são de lançamento. Quem assina agora garante esse preço travado enquanto a assinatura permanecer ativa, mesmo que o plano suba no futuro para novos assinantes.",
      ),
    },
    {
      question: t("O que acontece com os meus dados?"),
      answer: t(
        "Na versão grátis não há conta nem banco de dados no servidor: abas, histórico e configurações ficam no seu navegador e sua chave vai só para o provedor escolhido. No Pro, o material vai para os nossos provedores de IA apenas para gerar e revisar os cards e não é usado para mais nada. Se não quiser que nada saia do seu computador, rode localmente com Ollama.",
      ),
    },
    {
      question: t("Posso cancelar quando quiser?"),
      answer: t(
        "Sim, a qualquer momento em um clique pelo portal de assinatura no menu da sua conta. Você mantém o acesso e os créditos até o fim do período já pago.",
      ),
    },
    {
      question: t("Por que existe um plano pago se o código é aberto?"),
      answer: t(
        "Muita gente não quer criar conta em provedor de IA nem cuidar de chave de API. O Pro cobre a conta de IA e os servidores para você. O código continua MIT e todos os recursos continuam grátis com a sua própria chave. Assinar também ajuda a manter o projeto vivo.",
      ),
    },
    {
      question: t("Preciso do Anki Desktop?"),
      answer: t(
        "Para enviar com um clique, sim: o Anki Desktop com o complemento gratuito AnkiConnect, que o app ajuda a configurar em cerca de 2 minutos. Sem ele, baixe um arquivo .apkg e importe em qualquer app do Anki, inclusive no celular.",
      ),
    },
  ];

  return (
    <BillingProvider>
      <div className="flex min-h-screen flex-col">
        {/* Cabeçalho público consistente com o estúdio */}
        <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-4">
            <Link href="/" className="shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Logo />
            </Link>

            <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
              <Select
                value={locale}
                items={LOCALE_NAMES}
                onValueChange={(value) => {
                  if (isLocale(value) && value !== locale) setLocale(value);
                }}
              >
                <SelectTrigger
                  aria-label={t("Idioma")}
                  size="sm"
                  className="h-7 w-auto max-w-28 gap-1 px-2 text-xs sm:max-w-40"
                  data-testid="pricing-language-select"
                >
                  <GlobeIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <SelectValue />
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

              <Link
                href="/"
                className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "hidden sm:inline-flex")}
              >
                <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
                {t("Abrir o app")}
              </Link>
            </div>
          </div>
        </header>

        <main className="mx-auto grid w-full max-w-5xl flex-1 gap-14 px-4 py-10 sm:py-14">
          {/* Hero */}
          <section className="mx-auto grid max-w-2xl gap-4 text-center">
            <div className="flex justify-center">
              <Badge variant="secondary" className="gap-1.5 px-3 py-1">
                <SparklesIcon className="size-3 text-primary" aria-hidden="true" />
                {t("Preços de lançamento · Código aberto (MIT)")}
              </Badge>
            </div>
            <h1 className="font-semibold text-3xl tracking-tight sm:text-4xl">
              {t("Grátis e de código aberto. Pague só se não quiser cuidar de chave de IA.")}
            </h1>
            <p className="text-base text-muted-foreground leading-relaxed">
              {t(
                "Todos os recursos do Anki Studio são gratuitos com a sua própria chave de IA ou rodando no seu computador. O plano Pro existe para quem prefere só abrir e estudar, com créditos inclusos e sem configuração.",
              )}
            </p>
            <p className="text-muted-foreground text-sm">
              {t("Primeira vez por aqui? Ganhe {n} materiais grátis ao entrar. Sem cartão.", {
                n: PLANS.free.trialCredits.toLocaleString(lang),
              })}
            </p>
          </section>

          {/* Planos */}
          <section aria-labelledby="plans-heading" className="grid gap-4">
            <h2 id="plans-heading" className="sr-only">
              {t("Planos disponíveis")}
            </h2>
            <PlanCards
              suggestedCurrency={initialCurrency}
              onRequireSignIn={() => openUpgradeDialog("sign_in")}
            />
          </section>

          {/* Linha de confiança */}
          <section aria-label={t("Compromissos do Anki Studio")}>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {trustItems.map((item) => (
                <li
                  key={item.label}
                  className="flex items-center gap-2 rounded-xl border bg-card/60 px-3 py-2.5 text-muted-foreground text-xs"
                >
                  <item.icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>{item.label}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* O que é 1 crédito */}
          <section aria-labelledby="credits-heading" className="grid gap-5">
            <div className="grid gap-1.5">
              <h2 id="credits-heading" className="font-semibold text-xl tracking-tight sm:text-2xl">
                {t("O que é 1 crédito?")}
              </h2>
              <p className="max-w-2xl text-muted-foreground text-sm">
                {t(
                  "Créditos são materiais, não tokens. 1 crédito gera e revisa até {chars} caracteres com um segundo modelo de IA.",
                  { chars: PART_MAX_CHARS.toLocaleString(lang) },
                )}
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {creditExamples.map((example) => (
                <Card key={example.title} size="sm">
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <example.icon className="size-4 text-primary" aria-hidden="true" />
                      <Badge variant="secondary">{example.cost}</Badge>
                    </div>
                    <CardTitle className="pt-1 text-sm">{example.title}</CardTitle>
                    <CardDescription className="text-xs">{example.detail}</CardDescription>
                  </CardHeader>
                </Card>
              ))}
            </div>

            <p className="text-muted-foreground text-xs">
              {t(
                "Modelos premium custam {n} créditos por material. Roteamento automático, prompt da aba e sugestões de melhoria não gastam créditos.",
                { n: CREDIT_COST.generatePremium.toLocaleString(lang) },
              )}
            </p>
          </section>

          {/* Destaque BYOK / Self-host */}
          <section aria-labelledby="byok-heading">
            <Card className="bg-muted/35">
              <CardContent className="grid gap-4 py-2 sm:grid-cols-[1fr_auto] sm:items-center">
                <div className="grid gap-1.5">
                  <div className="flex items-center gap-2">
                    <KeyRoundIcon className="size-4 text-primary" aria-hidden="true" />
                    <h2 id="byok-heading" className="font-semibold text-base sm:text-lg">
                      {t("Grátis para sempre se você trouxer sua chave ou rodar no seu PC")}
                    </h2>
                  </div>
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    {t(
                      "Nenhum recurso fica atrás de paywall. Com a sua própria chave de IA você paga direto ao provedor — cerca de US$ 0,01 por material com DeepSeek + Groq (Gemini e Groq têm plano gratuito) — ou roda 100% offline com Ollama.",
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 sm:flex-col">
                  <Link href="/" className={cn(buttonVariants({ variant: "outline" }))}>
                    {t("Começar grátis com sua chave")}
                  </Link>
                  <a
                    href={SITE_LINKS.repo}
                    target="_blank"
                    rel="noreferrer"
                    className={cn(buttonVariants({ variant: "ghost" }))}
                  >
                    {t("Ver no GitHub")}
                  </a>
                </div>
              </CardContent>
            </Card>
          </section>

          {/* Perguntas frequentes */}
          <section aria-labelledby="faq-heading" className="grid gap-4">
            <h2 id="faq-heading" className="font-semibold text-xl tracking-tight sm:text-2xl">
              {t("Perguntas frequentes")}
            </h2>
            <div className="grid gap-2.5">
              {faqs.map((faq) => (
                <details
                  key={faq.question}
                  className="group rounded-xl border bg-card px-4 py-3 text-sm transition-colors open:bg-card"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium">
                    <span>{faq.question}</span>
                    <ChevronDownIcon
                      className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="pt-2.5 text-muted-foreground text-sm leading-relaxed">{faq.answer}</p>
                </details>
              ))}
            </div>
          </section>

          {/* CTA final */}
          <section className="grid gap-4 rounded-2xl border bg-card p-6 text-center sm:p-10">
            <h2 className="mx-auto max-w-xl font-semibold text-xl tracking-tight sm:text-2xl">
              {t("Monte o seu próximo baralho em cinco minutos, confiando em cada card.")}
            </h2>
            <p className="mx-auto max-w-lg text-muted-foreground text-sm">
              {t("Teste com {n} materiais grátis ou use sua própria chave desde o primeiro minuto.", {
                n: PLANS.free.trialCredits.toLocaleString(lang),
              })}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <Button size="lg" onClick={() => openUpgradeDialog("upgrade")}>
                <SparklesIcon className="size-4" aria-hidden="true" />
                {t("Assinar o Pro")}
              </Button>
              <Link href="/" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
                {t("Prefere sua própria chave? Começar grátis")}
              </Link>
            </div>
          </section>
        </main>

        {/* Rodapé */}
        <footer className="border-t py-5 text-muted-foreground text-xs">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4">
            <span>
              Anki Studio · {t("feito por")} <span className="text-foreground">{SITE_LINKS.author}</span> ·{" "}
              {t("código aberto (MIT)")}
            </span>
            <nav aria-label={t("Links do autor")} className="flex items-center gap-4">
              <Link className="hover:text-foreground hover:underline" href="/">
                {t("Voltar para o Anki Studio")}
              </Link>
              <a
                className="hover:text-foreground hover:underline"
                href={SITE_LINKS.repo}
                target="_blank"
                rel="noreferrer"
              >
                {t("Código-fonte")}
              </a>
            </nav>
          </div>
        </footer>
      </div>
    </BillingProvider>
  );
}
