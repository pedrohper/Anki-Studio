"use client";

import { z } from "zod";
import { tc } from "@/lib/i18n/client";
import {
  type AccountStatus,
  ANONYMOUS_ACCOUNT,
  accountStatusSchema,
  type CheckoutRequest,
  type CheckoutResponse,
  checkoutRequestSchema,
  checkoutResponseSchema,
  type PortalResponse,
  portalResponseSchema,
} from "@/lib/schemas/billing";
import { ApiRequestError } from "./api";

// Mesmo caminho do ACCOUNT_AUTH_BASE_PATH no backend do modo hosted.
const ACCOUNT_AUTH_BASE_PATH = "/api/account/auth";

declare global {
  interface Window {
    Paddle?: {
      Checkout?: {
        open: (options: { transactionId: string }) => void;
      };
    };
  }
}

async function parseError(response: Response): Promise<ApiRequestError> {
  let message = tc("Erro {status}", { status: response.status });
  let code: string | undefined;
  try {
    const data = (await response.json()) as {
      error?: { message?: string; code?: string };
      message?: string;
      code?: string;
    };
    const rawMessage = data.error?.message ?? data.message;
    if (rawMessage) message = tc(rawMessage);
    code = data.error?.code ?? data.code;
  } catch {
    // Resposta sem JSON
  }
  return new ApiRequestError(message, response.status, code);
}

async function billingFetch(path: string, init?: RequestInit): Promise<Response> {
  return fetch(path, init).catch(() => {
    throw new ApiRequestError(tc("Sem conexão com o servidor."), 0, "offline");
  });
}

/** Estado da conta no modo hosted. Fora dele (404), retorna ANONYMOUS_ACCOUNT. */
export async function fetchAccount(signal?: AbortSignal): Promise<AccountStatus> {
  const response = await billingFetch("/api/account", {
    cache: "no-store",
    signal,
    method: "GET",
    headers: { accept: "application/json" },
  });
  if (response.status === 404) return ANONYMOUS_ACCOUNT;
  if (!response.ok) throw await parseError(response);
  return accountStatusSchema.parse(await response.json());
}

/** Assinaturas pausadas também são retomadas pelo portal. */
export function canManageSubscription(account: AccountStatus | undefined): boolean {
  return Boolean(account?.signedIn && (account.plan === "pro" || account.subscription?.status === "paused"));
}

/** Cria uma transação de checkout do plano Pro na Paddle. */
export async function startCheckout(req: CheckoutRequest): Promise<CheckoutResponse> {
  const payload = checkoutRequestSchema.parse(req);
  const response = await billingFetch("/api/billing/checkout", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw await parseError(response);
  return checkoutResponseSchema.parse(await response.json());
}

/** Gera a URL do portal de assinatura da Paddle (gerenciar ou cancelar). */
export async function openPortal(): Promise<PortalResponse> {
  const response = await billingFetch("/api/billing/portal", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({}),
  });
  if (!response.ok) throw await parseError(response);
  return portalResponseSchema.parse(await response.json());
}

/** Abre o checkout da Paddle (URL da transação, ou overlay se o Paddle.js estiver inicializado). */
export function launchCheckout(checkout: CheckoutResponse): void {
  if (checkout.url) {
    window.location.assign(checkout.url);
  } else if (window.Paddle?.Checkout) {
    window.Paddle.Checkout.open({ transactionId: checkout.transactionId });
  } else {
    throw new Error(tc("Não foi possível iniciar o checkout."));
  }
}

function defaultCallbackUrl(): string {
  return typeof window === "undefined" ? "/" : window.location.href;
}

/** Inicia login com Google via Better Auth. */
export async function signInWithGoogle(callbackURL = defaultCallbackUrl()): Promise<void> {
  const response = await billingFetch(`${ACCOUNT_AUTH_BASE_PATH}/sign-in/social`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ provider: "google", callbackURL, disableRedirect: true }),
  });
  if (!response.ok) throw await parseError(response);
  const { url } = z.object({ url: z.url({ protocol: /^https$/ }) }).parse(await response.json());
  window.location.assign(url);
}

/** Envia um link mágico de login para o e-mail informado via Better Auth. */
export async function sendMagicLink(email: string, callbackURL = defaultCallbackUrl()): Promise<void> {
  const response = await billingFetch(`${ACCOUNT_AUTH_BASE_PATH}/sign-in/magic-link`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ email: email.trim(), callbackURL }),
  });
  if (!response.ok) throw await parseError(response);
}

/** Encerra a sessão do usuário hospedado via Better Auth. */
export async function signOutAccount(): Promise<void> {
  const response = await billingFetch(`${ACCOUNT_AUTH_BASE_PATH}/sign-out`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({}),
  });
  if (!response.ok) throw await parseError(response);
}
