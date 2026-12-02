/**
 * Helpers de cabeçalhos de segurança (CSP por requisição com nonce).
 *
 * Sem `server-only` para poder ser importado também pelo `src/proxy.ts`
 * (que roda na borda/proxy do Next 16) e por rotas/layouts do servidor.
 */

export const CSP_NONCE_HEADER = "x-nonce";

const CSP_NONCE_VALUE_REGEX = /^[A-Za-z0-9+/_-]+={0,2}$/;
const CSP_NONCE_SOURCE_REGEX = /^'nonce-([A-Za-z0-9+/_-]+={0,2})'$/;

export function isValidCspNonce(value: string): boolean {
  return value.length > 0 && CSP_NONCE_VALUE_REGEX.test(value);
}

/** Gera um nonce criptográfico em base64 para uso por requisição. */
export function generateCspNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * Extrai o nonce de CSP encaminhado pelo proxy: primeiro tenta `x-nonce`,
 * depois analisa `script-src`/`default-src` de `Content-Security-Policy`
 * (o mesmo cabeçalho que o Next.js lê para injetar nonce nos scripts internos).
 */
export function readCspNonce(headers: Pick<Headers, "get">): string | undefined {
  const direct = headers.get(CSP_NONCE_HEADER)?.trim();
  if (direct && isValidCspNonce(direct)) return direct;

  const csp = headers.get("content-security-policy") ?? headers.get("content-security-policy-report-only");
  if (!csp) return undefined;

  const directives = csp.split(";").map((entry) => entry.trim());
  const target =
    directives.find((dir) => dir.startsWith("script-src ") || dir === "script-src") ??
    directives.find((dir) => dir.startsWith("default-src ") || dir === "default-src");
  if (!target) return undefined;

  for (const token of target.split(/\s+/).slice(1)) {
    const match = token.trim().match(CSP_NONCE_SOURCE_REGEX);
    if (match?.[1]) return match[1];
  }
  return undefined;
}

/**
 * Monta o valor do cabeçalho `Content-Security-Policy`.
 *
 * - Produção (`development = false`, padrão): `script-src` com nonce (sem
 *   `'unsafe-inline'` nem `'unsafe-eval'`), `frame-ancestors 'none'`,
 *   `object-src 'none'` e `base-uri 'none'`.
 * - Preserva temas (`next-themes` com nonce), estilos inline controlados
 *   (Tailwind, Base UI, Sonner e prévia sanitizada de cards), mídia em
 *   `data:`/`blob:` (áudio TTS e QR code), service worker e conexão direta
 *   com o AnkiConnect em `localhost`/`127.0.0.1`.
 * - Não inclui `upgrade-insecure-requests` para não quebrar o acesso HTTP na
 *   rede Wi-Fi local nem o AnkiConnect local em `http://127.0.0.1:8765`.
 * - `paddle: true` (só no modo hosted) libera o Paddle.js e o checkout dele
 *   (script do cdn.paddle.com e o iframe do buy.paddle.com / sandbox).
 */
export function buildContentSecurityPolicy(
  nonce: string,
  development = false,
  { paddle = false }: { paddle?: boolean } = {},
): string {
  const trimmedNonce = nonce.trim();
  if (trimmedNonce && !isValidCspNonce(trimmedNonce)) {
    throw new Error("Nonce de CSP inválido.");
  }

  const scriptSources = ["'self'"];
  if (trimmedNonce) scriptSources.push(`'nonce-${trimmedNonce}'`);
  if (development) scriptSources.push("'unsafe-eval'");

  const connectSources = ["'self'", "http://127.0.0.1:*", "http://localhost:*"];
  if (development) connectSources.push("ws://127.0.0.1:*", "ws://localhost:*");

  const styleSources = ["'self'", "'unsafe-inline'"];
  const imageSources = ["'self'", "data:", "blob:"];
  let frameSources = "'none'";
  if (paddle) {
    scriptSources.push("https://cdn.paddle.com");
    styleSources.push("https://cdn.paddle.com");
    connectSources.push("https://*.paddle.com");
    imageSources.push("https://*.paddle.com");
    frameSources = "https://buy.paddle.com https://sandbox-buy.paddle.com";
  }

  return [
    "default-src 'self'",
    `script-src ${scriptSources.join(" ")}`,
    "script-src-attr 'none'",
    `style-src ${styleSources.join(" ")}`,
    `img-src ${imageSources.join(" ")}`,
    "font-src 'self' data:",
    "media-src 'self' data: blob:",
    `connect-src ${connectSources.join(" ")}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    `frame-src ${frameSources}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
