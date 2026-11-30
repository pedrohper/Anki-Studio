"use client";

import { tc } from "@/lib/i18n/client";
import {
  ANONYMOUS_ACCOUNT,
  type AccountStatus,
  accountStatusSchema,
  type CheckoutRequest,
  type CheckoutResponse,
  checkoutRequestSchema,
  checkoutResponseSchema,
  type PortalResponse,
  portalResponseSchema,
} from "@/lib/schemas/billing";
import { ApiRequestError } from "./api";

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
export async function fetchAccount(): Promise<AccountStatus> {
  const response = await billingFetch("/api/account", {
    method: "GET",
    headers: { accept: "application/json" },
  });
  if (response.status === 404) return ANONYMOUS_ACCOUNT;
  if (!response.ok) throw await parseError(response);
  return accountStatusSchema.parse(await response.json());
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

/** Abre o checkout da Paddle (overlay Paddle.js se disponível, ou redireciona para a URL). */
export function launchCheckout(checkout: CheckoutResponse): boolean {
  if (typeof window === "undefined") return false;
  if (window.Paddle?.Checkout?.open) {
    window.Paddle.Checkout.open({ transactionId: checkout.transactionId });
    return true;
  }
  if (checkout.url) {
    window.location.assign(checkout.url);
    return true;
  }
  return false;
}

function defaultCallbackUrl(): string {
  return typeof window === "undefined" ? "/" : window.location.href;
}

/** Inicia login com Google via Better Auth (`/api/auth/[...all]`). */
export async function signInWithGoogle(callbackURL = defaultCallbackUrl()): Promise<void> {
  const response = await billingFetch("/api/auth/sign-in/social", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ provider: "google", callbackURL }),
  });
  if (!response.ok) throw await parseError(response);
  try {
    const data = (await response.json()) as { url?: string };
    if (data.url && typeof window !== "undefined") {
      window.location.assign(data.url);
    }
  } catch {
    // Algumas respostas podem redirecionar diretamente ou vir vazias
  }
}

/** Envia um link mágico de login para o e-mail informado via Better Auth. */
export async function sendMagicLink(email: string, callbackURL = defaultCallbackUrl()): Promise<void> {
  const response = await billingFetch("/api/auth/sign-in/magic-link", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ email: email.trim(), callbackURL }),
  });
  if (!response.ok) throw await parseError(response);
}

/** Encerra a sessão do usuário hospedado via Better Auth. */
export async function signOutAccount(): Promise<void> {
  const response = await billingFetch("/api/auth/sign-out", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({}),
  });
  if (!response.ok && response.status !== 404) throw await parseError(response);
}
