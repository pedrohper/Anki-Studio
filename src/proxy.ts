import { type NextRequest, NextResponse } from "next/server";
import { accessState } from "@/lib/server/access-store";
import { AUTH_COOKIE, isPublicPath } from "@/lib/server/auth";
import { allowedOrigins, deploymentHealth, isAllowedOrigin, isLoopbackHost } from "@/lib/server/deployment";
import { buildContentSecurityPolicy, CSP_NONCE_HEADER, generateCspNonce } from "@/lib/server/security-headers";
import { validateSession } from "@/lib/server/session-store";

/**
 * Portão de entrada (o Next 16 chama o antigo middleware de "proxy").
 *
 * - public (padrão): o site de estudo abre para todos (BYOK + IndexedDB) e as
 *   rotas de uso local respondem 404 em qualquer método.
 * - hosted: igual ao public; as rotas de conta/cobrança se protegem sozinhas
 *   (sessão do Better Auth, origem e assinatura do webhook).
 * - private: tudo exige uma sessão válida, criada com o PIN provisionado no
 *   host. Sem PIN, com acesso.json ilegível ou com configuração inválida, fecha (503).
 * - Qualquer outro ANKI_STUDIO_MODE: fecha tudo (503).
 */

/** Rotas que não existem no modo public (incluindo DELETE e qualquer outro método). */
const PRIVATE_ONLY_API = /^\/api\/(access|anki|network|reminder|store|auth)(\/|$)/;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
/** Teto de corpo antes de chegar às rotas (cada rota ainda aplica o seu). */
const MAX_BODY_BYTES = 8 * 1024 * 1024;

const noStore = { "cache-control": "no-store" };

function apiError(status: number, message: string, code: string) {
  return NextResponse.json({ error: { message, code } }, { status, headers: noStore });
}

function unavailable(pathname: string, code: string) {
  if (pathname.startsWith("/api/")) return apiError(503, "Servidor indisponível no momento.", code);
  return new NextResponse("Anki Studio indisponível: confira a configuração do servidor.", {
    status: 503,
    headers: { "content-type": "text/plain; charset=utf-8", ...noStore },
  });
}

/** Health público mínimo: só diz se o servidor está apto a atender. */
function health(ok: boolean) {
  return NextResponse.json({ status: ok ? "ok" : "unavailable" }, { status: ok ? 200 : 503, headers: noStore });
}

/** O Next precisa de uma URL absoluta. Use somente origens já autorizadas. */
function redirectToLogin(request: NextRequest) {
  const { pathname, search, hostname, origin: requestOrigin } = request.nextUrl;
  const origins = allowedOrigins();
  const host = request.headers.get("host");
  const origin =
    origins.find((candidate) => new URL(candidate).host === host) ??
    origins[0] ??
    (isLoopbackHost(hostname) ? requestOrigin : undefined);
  if (!origin) return unavailable(pathname, "misconfigured");
  const back = pathname === "/" && !search ? "" : `?voltar=${encodeURIComponent(pathname + search)}`;
  const response = NextResponse.redirect(new URL(`/entrar${back}`, origin), 307);
  response.headers.set("cache-control", noStore["cache-control"]);
  return response;
}

function bodyTooLarge(request: NextRequest): boolean {
  const declared = request.headers.get("content-length");
  return Boolean(declared && /^\d+$/.test(declared) && Number(declared) > MAX_BODY_BYTES);
}

function allow(request: NextRequest, privateMode = false, paddle = false) {
  const nonce = generateCspNonce();
  const policy = buildContentSecurityPolicy(nonce, process.env.NODE_ENV === "development", { paddle });
  const headers = new Headers(request.headers);
  headers.delete("content-security-policy-report-only");
  headers.set(CSP_NONCE_HEADER, nonce);
  headers.set("content-security-policy", policy);

  const response = NextResponse.next({ request: { headers } });
  response.headers.set("content-security-policy", policy);
  if (privateMode) response.headers.set("cache-control", "private, no-store");
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const deployment = deploymentHealth();

  if (!deployment.ok) {
    if (/^\/api\/health\/?$/.test(pathname)) return health(false);
    return unavailable(pathname, "misconfigured");
  }

  if (isApi && bodyTooLarge(request)) return apiError(413, "O pedido é grande demais.", "payload_too_large");

  if (deployment.mode === "public" || deployment.mode === "hosted") {
    if (PRIVATE_ONLY_API.test(pathname)) return apiError(404, "Recurso indisponível neste servidor.", "not_available");
    return allow(request, false, deployment.mode === "hosted");
  }

  // ---------- private ----------
  const access = accessState();
  if (/^\/api\/health\/?$/.test(pathname)) return health(access.status === "ok");

  // Mutações na API só da origem canônica (ou do túnel ativo): bloqueia CSRF sem depender de Host.
  if (isApi && !SAFE_METHODS.has(request.method) && !isAllowedOrigin(request)) {
    return apiError(403, "Pedido recusado: origem não permitida.", "bad_origin");
  }

  if (isPublicPath(pathname)) {
    if (isApi && access.status !== "ok") {
      return apiError(
        503,
        access.status === "missing"
          ? "O PIN ainda não foi configurado no servidor."
          : "Servidor indisponível no momento.",
        access.status === "missing" ? "not_provisioned" : "access_unavailable",
      );
    }
    return allow(request, true);
  }

  if (access.status === "error") return unavailable(pathname, "access_unavailable");
  if (access.status === "missing") {
    if (isApi) return apiError(503, "O PIN ainda não foi configurado no servidor.", "not_provisioned");
    return redirectToLogin(request);
  }

  let valid = false;
  try {
    valid = validateSession(request.cookies.get(AUTH_COOKIE)?.value);
  } catch {
    return unavailable(pathname, "access_unavailable");
  }
  if (valid) return allow(request, true);

  if (isApi) return apiError(401, "Digite o PIN do Anki Studio para continuar.", "unauthorized");
  return redirectToLogin(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
