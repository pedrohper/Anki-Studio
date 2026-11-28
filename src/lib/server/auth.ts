import { secureCookies } from "./deployment";
import { SESSION_TTL_MS } from "./session-store";

/**
 * Regras de sessão do modo private (ver session-store.ts e deployment.ts).
 * O cookie leva um token opaco; a validação acontece no servidor.
 */

export const AUTH_COOKIE = "anki_studio_sessao";
/** Validade do cookie em segundos (a mesma expiração absoluta do servidor). */
export const SESSION_MAX_AGE = Math.floor(SESSION_TTL_MS / 1000);

/** Caminhos liberados sem login: a tela de entrar, a API de login/logout, o health e os arquivos do ícone/PWA. */
const PUBLIC_PATHS = [
  /^\/entrar\/?$/,
  /^\/api\/auth\/(login|logout)\/?$/,
  /^\/api\/health\/?$/,
  /^\/_next\//,
  /^\/(icon|apple-icon|opengraph-image)[^/]*$/,
  /^\/favicon\.ico$/,
  /^\/manifest\.webmanifest$/,
  /^\/sw\.js$/,
  /^\/pwa\//,
];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((pattern) => pattern.test(pathname));
}

/** Só aceita voltar para um caminho do próprio site (evita redirecionamento aberto). */
export function safeReturnPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  // Barra invertida e caracteres de controle podem virar "//" em alguns navegadores.
  if (value.includes("\\") || [...value].some((char) => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f)) {
    return "/";
  }
  return value;
}

/**
 * Cookie Secure? Decide pela origem canônica configurada (ANKI_STUDIO_ORIGIN),
 * nunca por x-forwarded-proto. O parâmetro fica por compatibilidade.
 */
export function isHttps(_request?: Request): boolean {
  return secureCookies();
}
