import { isIP } from "node:net";

/**
 * Modo de implantação do Anki Studio. Lido de process.env a cada chamada (sem
 * cache), para o proxy e as rotas enxergarem sempre a mesma decisão.
 *
 * Variáveis (todas definidas pelo operador no host):
 *
 * - ANKI_STUDIO_MODE=public (padrão) | private | hosted
 *   public: site aberto, só BYOK (chave no navegador) e dados no IndexedDB.
 *     Ignora chaves do servidor, Ollama, proxy do Anki e dados compartilhados;
 *     admin/acesso/anki/rede/lembrete/store respondem 404.
 *   hosted: tudo do public (BYOK continua igual) MAIS contas, créditos e o
 *     plano Pro: quem entrou e tem créditos usa a IA com as chaves do servidor
 *     (ver src/lib/server/hosted/). Sem as variáveis do hosted, as rotas de
 *     conta/cobrança respondem 503 e o resto do site segue como o public.
 *   private: o app do PC de casa, protegido por PIN provisionado no host
 *     (node scripts/configurar-pin.mjs). Qualquer outro valor fecha o acesso (503).
 *
 * - ANKI_STUDIO_ORIGIN=https://anki.exemplo.com
 *   Origem canônica (só esquema + host [+ porta]). Obrigatória no modo private
 *   em produção. As mutações de sessão/admin só são aceitas vindas dela (ou do
 *   link do túnel ativo, que é estado do próprio servidor).
 *
 * - ANKI_STUDIO_LOCAL_HTTP=true
 *   Manutenção local: aceita ANKI_STUDIO_ORIGIN em http:// somente para
 *   localhost/127.0.0.1/[::1]. Nenhum outro host http é aceito.
 *
 * - ANKI_STUDIO_TRUSTED_IP_HEADER=cf-connecting-ip | x-real-ip | x-forwarded-for
 *   Opt-in: só ligue quando um proxy confiável (fronteira) sobrescreve esse
 *   header. Sem isto, nenhum header encaminhado é usado para identificar o
 *   cliente (o limite por cliente vira só o limite global).
 *   Exceção: na Vercel (VERCEL definido pela própria plataforma) o padrão é
 *   x-real-ip, que a borda da Vercel sempre sobrescreve com o IP que ela viu
 *   (o visitante não consegue forjar). A variável, se definida, continua valendo.
 *
 * - ANKI_STUDIO_CLOUDFLARED_PATH=/usr/local/bin/cloudflared
 *   Caminho absoluto do cloudflared instalado pelo operador (opcional).
 */

export type DeploymentMode = "public" | "private" | "hosted" | "invalid";

export function deploymentMode(env: NodeJS.ProcessEnv = process.env): DeploymentMode {
  const raw = env.ANKI_STUDIO_MODE?.trim().toLowerCase();
  if (!raw || raw === "public") return "public";
  if (raw === "private") return "private";
  if (raw === "hosted") return "hosted";
  return "invalid";
}

export const isPrivateMode = (env: NodeJS.ProcessEnv = process.env) => deploymentMode(env) === "private";
export const isPublicMode = (env: NodeJS.ProcessEnv = process.env) => deploymentMode(env) === "public";
export const isHostedMode = (env: NodeJS.ProcessEnv = process.env) => deploymentMode(env) === "hosted";
/** Site aberto ao público (public ou hosted): dados no navegador e BYOK. */
export const isOpenSiteMode = (env: NodeJS.ProcessEnv = process.env) => isPublicMode(env) || isHostedMode(env);

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (LOOPBACK_HOSTS.has(host)) return true;
  return isIP(host) === 4 && host.startsWith("127.");
}

const isProduction = (env: NodeJS.ProcessEnv) => env.NODE_ENV === "production";
const flag = (value: string | undefined) => value === "true" || value === "1";

export type OriginConfig =
  | { ok: true; origin: string | null }
  | { ok: false; reason: "missing" | "invalid" | "insecure" };

/**
 * Valida ANKI_STUDIO_ORIGIN. `origin: null` só acontece fora de produção, sem
 * a variável: nesse caso valem as origens de loopback (desenvolvimento).
 */
export function canonicalOriginConfig(env: NodeJS.ProcessEnv = process.env): OriginConfig {
  const raw = env.ANKI_STUDIO_ORIGIN?.trim();
  if (!raw) return isProduction(env) ? { ok: false, reason: "missing" } : { ok: true, origin: null };
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  const bare =
    !url.username && !url.password && (url.pathname === "/" || url.pathname === "") && !url.search && !url.hash;
  if (!bare || !url.hostname) return { ok: false, reason: "invalid" };
  if (url.protocol === "https:") return { ok: true, origin: url.origin };
  if (url.protocol === "http:" && flag(env.ANKI_STUDIO_LOCAL_HTTP) && isLoopbackHost(url.hostname)) {
    return { ok: true, origin: url.origin };
  }
  return { ok: false, reason: url.protocol === "http:" ? "insecure" : "invalid" };
}

/** O cookie de sessão deve ser Secure? Decide pela origem canônica, nunca por header. */
export function secureCookies(env: NodeJS.ProcessEnv = process.env): boolean {
  const config = canonicalOriginConfig(env);
  if (config.ok && config.origin) return config.origin.startsWith("https:");
  return isProduction(env);
}

export function isTunnelEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (!isPrivateMode(env) || !flag(env.ANKI_STUDIO_TUNNEL_ENABLED)) return false;
  const config = canonicalOriginConfig(env);
  return Boolean(config.ok && config.origin?.startsWith("https:"));
}

/** Link do túnel que este servidor abriu (estado interno, não vem da requisição). */
function activeTunnelOrigin(): string | null {
  const tunnel = (globalThis as { __ankiTunnel?: { status?: string; url?: string | null } }).__ankiTunnel;
  if (!tunnel?.url || tunnel.status !== "on") return null;
  try {
    const url = new URL(tunnel.url);
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

/** Origens aceitas em mutações de sessão/admin. */
export function allowedOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const config = canonicalOriginConfig(env);
  if (!config.ok) return [];
  const list = config.origin ? [config.origin] : [];
  const tunnel = isTunnelEnabled(env) ? activeTunnelOrigin() : null;
  if (tunnel && !list.includes(tunnel)) list.push(tunnel);
  return list;
}

/**
 * A requisição veio de uma página da origem permitida? Usa o header Origin
 * (o navegador sempre manda em POST/DELETE com fetch). Sem ele, recusa.
 */
export function isAllowedOrigin(request: Request, env: NodeJS.ProcessEnv = process.env): boolean {
  const origin = request.headers.get("origin");
  if (origin && origin !== "null") {
    if (allowedOrigins(env).includes(origin)) return true;
    const config = canonicalOriginConfig(env);
    // Desenvolvimento sem ANKI_STUDIO_ORIGIN: só páginas abertas em loopback.
    if (config.ok && config.origin === null) {
      try {
        const url = new URL(origin);
        return (url.protocol === "http:" || url.protocol === "https:") && isLoopbackHost(url.hostname);
      } catch {
        return false;
      }
    }
  }
  return false;
}

export type DeploymentHealth =
  | { ok: true; mode: "public" | "private" | "hosted" }
  | { ok: false; mode: DeploymentMode; reason: "invalid_mode" | "origin_missing" | "origin_invalid" };

/** Configuração do servidor está coerente para atender? (não olha o PIN). */
export function deploymentHealth(env: NodeJS.ProcessEnv = process.env): DeploymentHealth {
  const mode = deploymentMode(env);
  if (mode === "invalid") return { ok: false, mode, reason: "invalid_mode" };
  // hosted: as variáveis próprias são conferidas nas rotas de conta/cobrança
  // (503 lá), para o site de estudo com BYOK nunca cair por causa delas.
  if (mode === "public" || mode === "hosted") return { ok: true, mode };
  const origin = canonicalOriginConfig(env);
  if (!origin.ok) return { ok: false, mode, reason: origin.reason === "missing" ? "origin_missing" : "origin_invalid" };
  return { ok: true, mode };
}

/**
 * Qual header encaminhado identifica o cliente: o declarado pelo operador ou,
 * na Vercel, x-real-ip. Fora da Vercel, sem declaração, nenhum (fecha).
 */
export function trustedIpHeader(env: NodeJS.ProcessEnv = process.env): string | null {
  const configured = env.ANKI_STUDIO_TRUSTED_IP_HEADER?.trim().toLowerCase();
  if (configured) return configured;
  return env.VERCEL ? "x-real-ip" : null;
}

/**
 * Identidade do cliente para limites de tentativa. Só lê um header encaminhado
 * quando o operador declarou qual header a fronteira confiável sobrescreve.
 * Sem isso, todos caem no mesmo balde ("untrusted") e vale só o limite global.
 */
export function trustedClientId(request: Request, env: NodeJS.ProcessEnv = process.env): string | null {
  const header = trustedIpHeader(env);
  if (!header) return null;
  const value = request.headers.get(header);
  if (!value) return null;
  // Em X-Forwarded-For o proxy confiável acrescenta à direita o IP que ele viu.
  const candidate = (header === "x-forwarded-for" ? value.split(",").at(-1) : value)?.trim() ?? "";
  const ip = candidate.replace(/^\[|\]$/g, "");
  return isIP(ip) ? ip.toLowerCase() : null;
}
