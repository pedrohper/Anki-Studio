// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountMenu } from "@/components/app/billing/account-menu";
import { PlanCards } from "@/components/app/billing/plan-cards";
import { BillingProvider } from "@/components/app/billing/upgrade-dialog";
import { openUpgradeDialog } from "@/components/app/billing/upgrade-events";
import { I18nProvider } from "@/components/app/common/i18n-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { type BillingInterval, type Currency, PLANS, priceFor } from "@/lib/billing/plans";
import { HTML_LANG, type Locale } from "@/lib/i18n/core";
import { type AccountStatus, ANONYMOUS_ACCOUNT } from "@/lib/schemas/billing";

const guest: AccountStatus = { ...ANONYMOUS_ACCOUNT, hosted: true, suggestedCurrency: "BRL" };
const freeAccount: AccountStatus = {
  ...guest,
  signedIn: true,
  user: { id: "user", name: "Ana Silva", email: "ana@example.com" },
  credits: { ...guest.credits, balance: 1 },
};
const subscriber: AccountStatus = {
  ...freeAccount,
  plan: "pro",
  credits: { balance: 17, monthlyAllowance: PLANS.pro.monthlyCredits, renewsAt: "2026-12-01T12:00:00Z" },
  subscription: {
    status: "active",
    interval: "year",
    currency: "BRL",
    currentPeriodEnd: "2027-12-01T12:00:00Z",
    cancelAtPeriodEnd: false,
  },
};

function renderBilling(children: ReactNode, locale: Locale = "en") {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider locale={locale}>
        <TooltipProvider>{children}</TooltipProvider>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

function expectedPrice(currency: Currency, interval: BillingInterval, locale: Locale) {
  const price = priceFor("pro", currency, interval);
  if (!price) throw new Error("Preço ausente no catálogo.");
  return new Intl.NumberFormat(HTML_LANG[locale], {
    style: "currency",
    currency,
    minimumFractionDigits: price.amount % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(price.amount / 100);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete window.Paddle;
});

describe("Cartões de planos", () => {
  it.each(["pt", "en", "es", "fr", "de"] as const)("formata o preço anual sugerido no idioma %s", async (locale) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => Response.json(guest)),
    );
    renderBilling(<PlanCards />, locale);

    const price = await screen.findByTestId("pro-price");
    expect(price.textContent).toBe(expectedPrice("BRL", "year", locale));
    expect(screen.getByRole("button", { name: "BRL" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("troca moeda e intervalo e envia o preço selecionado ao checkout", async () => {
    const launch = vi.fn();
    window.Paddle = { Checkout: { open: launch } };
    const fetchMock = vi.fn(async (path: string) =>
      path === "/api/account" ? Response.json(freeAccount) : Response.json({ transactionId: "txn_test", url: null }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderBilling(<PlanCards />);

    expect((await screen.findByTestId("pro-price")).textContent).toBe(expectedPrice("BRL", "year", "en"));
    fireEvent.click(screen.getByRole("button", { name: "USD" }));
    expect(screen.getByTestId("pro-price").textContent).toBe(expectedPrice("USD", "year", "en"));
    fireEvent.click(screen.getByRole("button", { name: "Monthly" }));
    expect(screen.getByTestId("pro-price").textContent).toBe(expectedPrice("USD", "month", "en"));

    fireEvent.click(screen.getByRole("button", { name: "Get Pro" }));
    await waitFor(() => expect(launch).toHaveBeenCalledWith({ transactionId: "txn_test" }));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/billing/checkout",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ plan: "pro", interval: "month", currency: "USD" }),
      }),
    );
  });

  it("oferece o portal quando a assinatura está pausada", async () => {
    const paused: AccountStatus = {
      ...freeAccount,
      subscription: subscriber.subscription && { ...subscriber.subscription, status: "paused" },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => Response.json(paused)),
    );
    renderBilling(<PlanCards />);

    expect(await screen.findByRole("button", { name: "Manage subscription" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Get Pro" })).toBeNull();
  });

  it("preserva as escolhas no link de retorno e pede login antes de iniciar checkout", async () => {
    const fetchMock = vi.fn(async (path: string) => Response.json(path === "/api/account" ? guest : { status: true }));
    vi.stubGlobal("fetch", fetchMock);
    renderBilling(
      <BillingProvider>
        <PlanCards checkoutReturnPath="/pricing#planos" />
      </BillingProvider>,
    );

    await screen.findByTestId("pro-price");
    fireEvent.click(screen.getByRole("button", { name: "USD" }));
    fireEvent.click(screen.getByRole("button", { name: "Monthly" }));
    fireEvent.click(screen.getByRole("button", { name: "Get Pro" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign in to continue with Pro" });
    fireEvent.change(within(dialog).getByLabelText("Your email"), { target: { value: "ana@example.com" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Send sign-in link" }));

    await within(dialog).findByRole("status");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/account/auth/sign-in/magic-link",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          email: "ana@example.com",
          callbackURL: new URL("/pricing?interval=month&currency=USD#planos", window.location.origin).href,
        }),
      }),
    );
    expect(fetchMock.mock.calls.some(([path]) => path === "/api/billing/checkout")).toBe(false);
  });
});

describe("Menu da conta", () => {
  it("fica oculto quando a API de conta retorna 404", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const { container } = renderBilling(<AccountMenu />);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/account", expect.objectContaining({ method: "GET" })),
    );
    expect(container.textContent).toBe("");
  });

  it("abre o login para visitantes no modo hospedado", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => Response.json(guest)),
    );
    renderBilling(
      <BillingProvider>
        <AccountMenu />
      </BillingProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    expect(screen.getByRole("dialog", { name: "Sign in to Anki Studio" })).toBeTruthy();
  });

  it("mostra o e-mail, o plano e os créditos de um assinante e atualiza a sessão ao sair", async () => {
    let account = subscriber;
    const fetchMock = vi.fn(async (path: string) => {
      if (path === "/api/account/auth/sign-out") account = guest;
      return Response.json(account);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderBilling(<AccountMenu />);

    fireEvent.click(await screen.findByRole("button", { name: "Account for ana@example.com" }));
    const menu = within(await screen.findByRole("menu"));
    expect(menu.getByText("ana@example.com")).toBeTruthy();
    expect(menu.getByText("Pro plan")).toBeTruthy();
    expect(menu.getByText("17 credits")).toBeTruthy();
    expect(menu.getByRole("menuitem", { name: "Manage subscription" })).toBeTruthy();
    fireEvent.click(menu.getByRole("menuitem", { name: "Sign out" }));

    expect(await screen.findByRole("button", { name: "Sign in" })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith("/api/account/auth/sign-out", expect.objectContaining({ method: "POST" }));
  });
});

describe("Diálogo de créditos", () => {
  it("mostra a etapa de login no 401 e abre Configurações → IA pela alternativa grátis", async () => {
    const openSettings = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => Response.json(guest)),
    );
    renderBilling(<BillingProvider onOpenSettings={openSettings}>{null}</BillingProvider>);
    act(() => openUpgradeDialog("auth_required"));

    const dialog = within(await screen.findByRole("dialog", { name: "Sign in to use AI credits" }));
    expect(dialog.getByRole("button", { name: "Continue with Google" })).toBeTruthy();
    expect(dialog.queryByRole("button", { name: "Get Pro" })).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Use your own AI key" }));
    expect(openSettings).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("mostra o saldo, o preço de fundador e a alternativa grátis no 402", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => Response.json(freeAccount)),
    );
    renderBilling(<BillingProvider onOpenSettings={vi.fn()}>{null}</BillingProvider>);
    act(() => openUpgradeDialog("insufficient_credits"));

    const dialog = within(await screen.findByRole("dialog", { name: "Insufficient credits" }));
    expect(await dialog.findByText("1 credit")).toBeTruthy();
    expect(dialog.getByText("Founder price")).toBeTruthy();
    expect(dialog.getByRole("button", { name: "Get Pro" })).toBeTruthy();
    expect(dialog.getByRole("button", { name: "Use your own AI key" })).toBeTruthy();
    expect(dialog.queryByRole("button", { name: "Continue with Google" })).toBeNull();
  });
});
