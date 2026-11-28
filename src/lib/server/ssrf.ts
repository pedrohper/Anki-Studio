import "server-only";
import { lookup as dnsLookup } from "node:dns";
import { lookup } from "node:dns/promises";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";
import type { Readable } from "node:stream";
import zlib from "node:zlib";
import { ApiError } from "./errors";

/**
 * A rota de links busca páginas a pedido de qualquer visitante. Sem cuidado,
 * alguém poderia usar o servidor para acessar endereços internos (SSRF).
 *
 * - Só http/https, sem usuário/senha na URL.
 * - Todos os A/AAAA do nome precisam ser unicast global (CIDR normalizado,
 *   incluindo IPv4 mapeado/compatível/NAT64/6to4 no IPv6).
 * - A conexão vai exatamente para o IP aprovado (sem segunda resolução DNS),
 *   mantendo o hostname no SNI/certificado TLS e no Host.
 * - Cada redirecionamento é validado de novo, com limite de saltos, tempo e bytes.
 */

// ---------- IPv4 ----------

function ipv4ToNumber(ip: string): number {
  return ip.split(".").reduce((acc, part) => acc * 256 + Number(part), 0);
}

const BLOCKED_V4: Array<[string, number]> = [
  ["0.0.0.0", 8], // "esta rede"
  ["10.0.0.0", 8], // privado
  ["100.64.0.0", 10], // CGNAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local (metadados de nuvem)
  ["172.16.0.0", 12], // privado
  ["192.0.0.0", 24], // atribuições IETF
  ["192.0.2.0", 24], // documentação
  ["192.88.99.0", 24], // relay 6to4
  ["192.168.0.0", 16], // privado
  ["198.18.0.0", 15], // benchmark
  ["198.51.100.0", 24], // documentação
  ["203.0.113.0", 24], // documentação
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reservado + broadcast
];

function v4Blocked(value: number): boolean {
  return BLOCKED_V4.some(([base, bits]) => {
    const size = 2 ** (32 - bits);
    const start = Math.floor(ipv4ToNumber(base) / size) * size;
    return value >= start && value < start + size;
  });
}

// ---------- IPv6 ----------

/** Converte qualquer grafia válida de IPv6 (com "::" e IPv4 no fim) em 128 bits. */
export function parseIpv6(raw: string): bigint | null {
  let ip = raw.toLowerCase();
  if (ip.includes("%")) return null; // zona (fe80::1%eth0): nunca é destino público
  if (isIP(ip) !== 6) return null;
  const v4 = ip.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4?.[1]) {
    const value = ipv4ToNumber(v4[1]);
    ip = `${ip.slice(0, -v4[1].length)}${(value >>> 16).toString(16)}:${(value & 0xffff).toString(16)}`;
  }
  const [head = "", tail] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail === undefined ? [] : tail ? tail.split(":") : [];
  const missing = 8 - left.length - right.length;
  if (tail === undefined ? left.length !== 8 : missing < 1) return null;
  const groups = [...left, ...Array<string>(tail === undefined ? 0 : missing).fill("0"), ...right];
  return groups.reduce((acc, group) => (acc << BigInt(16)) + BigInt(Number.parseInt(group || "0", 16)), BigInt(0));
}

const v6 = (prefix: string, bits: number) => {
  const base = parseIpv6(prefix) ?? BigInt(0);
  return { base: (base >> BigInt(128 - bits)) << BigInt(128 - bits), bits };
};
const inV6 = (value: bigint, range: { base: bigint; bits: number }) =>
  value >> BigInt(128 - range.bits) === range.base >> BigInt(128 - range.bits);

/** Só 2000::/3 é unicast global; dentro dele, tira os blocos especiais. */
const GLOBAL_UNICAST = v6("2000::", 3);
const BLOCKED_V6 = [
  v6("2001::", 23), // atribuições IETF (Teredo, benchmark, ORCHID…)
  v6("2001:db8::", 32), // documentação
  v6("2002::", 16), // 6to4 (embute IPv4 arbitrário)
  v6("3fff::", 20), // documentação
];
const MAPPED_V4 = v6("::ffff:0:0", 96);
const NAT64 = v6("64:ff9b::", 96);

/** true = o endereço NÃO é um destino público permitido. Entrada que não é IP também é bloqueada. */
export function isPrivateIp(ip: string): boolean {
  const host = ip.replace(/^\[|\]$/g, "");
  const version = isIP(host);
  if (version === 4) return v4Blocked(ipv4ToNumber(host));
  if (version !== 6) return true;
  const value = parseIpv6(host);
  if (value === null) return true;
  // IPv4 dentro do IPv6: decide pelo IPv4 (mapeado) ou bloqueia (NAT64 e outros fora de 2000::/3).
  if (inV6(value, MAPPED_V4)) return v4Blocked(Number(value & BigInt(0xffffffff)));
  if (inV6(value, NAT64)) return true;
  if (!inV6(value, GLOBAL_UNICAST)) return true;
  return BLOCKED_V6.some((range) => inV6(value, range));
}

// ---------- validação de URL ----------

export interface ApprovedTarget {
  url: URL;
  /** Endereços resolvidos e aprovados; a conexão vai para eles. */
  addresses: Array<{ address: string; family: 4 | 6 }>;
}

function parseUrl(raw: string): URL {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) && !/^https?:\/\//i.test(raw)) {
    throw new ApiError(400, "Só links http ou https são aceitos.", "invalid_url");
  }
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new ApiError(400, "Link inválido.", "invalid_url");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ApiError(400, "Só links http ou https são aceitos.", "invalid_url");
  }
  if (url.username || url.password) {
    throw new ApiError(400, "Links com usuário e senha não são aceitos.", "invalid_url");
  }
  return url;
}

/** Resolve todos os A/AAAA e exige que todos sejam públicos. */
export async function resolvePublicHost(hostname: string): Promise<ApprovedTarget["addresses"]> {
  const host = hostname.replace(/^\[|\]$/g, "");
  const version = isIP(host);
  const found = version
    ? [{ address: host, family: version as 4 | 6 }]
    : (await lookup(host, { all: true, verbatim: true }).catch(() => [])).map((entry) => ({
        address: entry.address,
        family: entry.family as 4 | 6,
      }));
  if (found.length === 0) throw new ApiError(400, "Não encontrei esse site.", "dns_failed");
  if (found.some((entry) => isPrivateIp(entry.address))) {
    throw new ApiError(400, "Esse endereço não é permitido.", "blocked_host");
  }
  return found;
}

export async function resolvePublicUrl(raw: string): Promise<ApprovedTarget> {
  const url = parseUrl(raw);
  return { url, addresses: await resolvePublicHost(url.hostname) };
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  return (await resolvePublicUrl(raw)).url;
}

/** lookup que devolve só os endereços já aprovados (sem nova consulta DNS). */
function pinnedLookup(addresses: ApprovedTarget["addresses"]): LookupFunction {
  return (_hostname, options, callback) => {
    const all = typeof options === "object" && options?.all;
    if (all) {
      (callback as unknown as (error: null, list: typeof addresses) => void)(null, addresses);
      return;
    }
    const first = addresses[0];
    if (!first) {
      callback(new Error("sem endereço aprovado") as NodeJS.ErrnoException, "", 4);
      return;
    }
    callback(null, first.address, first.family);
  };
}

/**
 * lookup para clientes de saída (ex.: Web Push): resolve e recusa qualquer
 * endereço não público, então a conexão nunca chega à rede interna.
 */
export const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...(typeof options === "object" ? options : {}), all: true }, (error, list) => {
    if (error) {
      callback(error, "", 4);
      return;
    }
    const entries = (Array.isArray(list) ? list : []) as Array<{ address: string; family: number }>;
    if (entries.length === 0 || entries.some((entry) => isPrivateIp(entry.address))) {
      callback(Object.assign(new Error("Destino não permitido."), { code: "EBLOCKED" }), "", 4);
      return;
    }
    const all = typeof options === "object" && options?.all;
    if (all) {
      (callback as unknown as (error: null, list: typeof entries) => void)(null, entries);
      return;
    }
    const first = entries[0] as { address: string; family: number };
    callback(null, first.address, first.family);
  });
};

// ---------- busca ----------

function requestOnce(target: ApprovedTarget, signal: AbortSignal): Promise<IncomingMessage> {
  const { url, addresses } = target;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const client = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const request = client.request(
      {
        protocol: url.protocol,
        hostname: host,
        port: url.port || (url.protocol === "https:" ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method: "GET",
        lookup: pinnedLookup(addresses),
        ...(url.protocol === "https:" && !isIP(host) ? { servername: host } : {}),
        agent: false,
        signal,
        headers: {
          "user-agent": "Mozilla/5.0 (compatible; AnkiStudio/1.0; +https://github.com/pedrohper/Anki-Studio)",
          accept: "text/html,text/plain;q=0.9,*/*;q=0.5",
          "accept-encoding": "gzip, deflate, br",
        },
      },
      resolve,
    );
    request.on("error", reject);
    request.end();
  });
}

function decoded(response: IncomingMessage): Readable {
  const encoding = (response.headers["content-encoding"] ?? "").toString().trim().toLowerCase();
  if (encoding === "gzip" || encoding === "x-gzip") return response.pipe(zlib.createGunzip());
  if (encoding === "deflate") return response.pipe(zlib.createInflate());
  if (encoding === "br") return response.pipe(zlib.createBrotliDecompress());
  if (encoding && encoding !== "identity") {
    response.destroy();
    throw new ApiError(415, "O site respondeu num formato que não sei ler.", "unsupported_type");
  }
  return response;
}

/** Lê até maxBytes (depois de descomprimir); o excedente é descartado. */
async function readLimited(response: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const stream = decoded(response);
  if (stream !== response) response.on("error", (error) => stream.destroy(error));
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of stream as AsyncIterable<Buffer>) {
      const room = maxBytes - size;
      if (chunk.byteLength >= room) {
        chunks.push(chunk.subarray(0, room));
        size = maxBytes;
        break;
      }
      chunks.push(chunk);
      size += chunk.byteLength;
    }
  } finally {
    response.destroy();
    stream.destroy();
  }
  return Buffer.concat(chunks);
}

/** GET que fixa o IP aprovado, revalida cada redirecionamento e limita tamanho e tempo. */
export async function safeFetchText(raw: string, { maxBytes = 3_000_000, timeoutMs = 12_000, maxRedirects = 4 } = {}) {
  const signal = AbortSignal.timeout(timeoutMs);
  let target = await resolvePublicUrl(raw);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const response = await requestOnce(target, signal).catch(() => {
      throw new ApiError(502, "Não consegui acessar o link.", "fetch_failed");
    });
    const status = response.statusCode ?? 0;

    if (status >= 300 && status < 400) {
      const location = response.headers.location;
      response.destroy();
      if (!location) throw new ApiError(502, "O site redirecionou sem dizer para onde.", "fetch_failed");
      target = await resolvePublicUrl(new URL(location, target.url).toString());
      continue;
    }
    if (status < 200 || status >= 300) {
      response.destroy();
      throw new ApiError(502, `O site respondeu com erro ${status}.`, "fetch_failed");
    }

    const type = String(response.headers["content-type"] ?? "");
    if (!/text\/html|text\/plain|application\/xhtml/.test(type)) {
      response.destroy();
      throw new ApiError(
        415,
        "Esse link não é uma página de texto. Para PDF, baixe e anexe o arquivo.",
        "unsupported_type",
      );
    }

    const body = await readLimited(response, maxBytes).catch((error: unknown) => {
      if (error instanceof ApiError) throw error;
      throw new ApiError(502, "Não consegui ler o link.", "fetch_failed");
    });
    return { url: target.url, html: new TextDecoder().decode(body) };
  }
  throw new ApiError(502, "Redirecionamentos demais.", "too_many_redirects");
}
