import "server-only";

const FALLBACK = "http://localhost:3000";

/** Só esquema + host [+ porta]; null se não for uma URL http(s) válida. */
function originOf(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

/** Domínio sem esquema (como a Vercel entrega) vira https://domínio. */
function vercelOrigin(host: string | undefined): string | null {
  const value = host?.trim();
  return value ? originOf(`https://${value}`) : null;
}

/**
 * URL pública do site para metadados (metadataBase, Open Graph) e sitemap.
 *
 * Ordem: NEXT_PUBLIC_SITE_URL válida → domínio de produção da Vercel
 * (VERCEL_PROJECT_PRODUCTION_URL) → URL do deploy (VERCEL_URL) → localhost.
 * Nunca lança: `new URL("")` ou um valor sem esquema derrubaria o layout inteiro.
 */
export function siteUrl(env: NodeJS.ProcessEnv = process.env): string {
  return (
    originOf(env.NEXT_PUBLIC_SITE_URL) ??
    vercelOrigin(env.VERCEL_PROJECT_PRODUCTION_URL) ??
    vercelOrigin(env.VERCEL_URL) ??
    FALLBACK
  );
}
