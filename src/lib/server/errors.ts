import "server-only";
import { NextResponse } from "next/server";
import { ZodError, type ZodType, z } from "zod";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code = "error",
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return NextResponse.json({ error: { message: error.message, code: error.code } }, { status: error.status });
  }
  // Arquivo de acesso/sessões ilegível: fecha (503), nunca abre.
  if (error instanceof Error && (error.name === "AccessStoreError" || error.name === "SessionStoreError")) {
    return NextResponse.json(
      { error: { message: "Não consegui ler a configuração de acesso do servidor.", code: "access_unavailable" } },
      { status: 503 },
    );
  }
  if (error instanceof ZodError) {
    const first = error.issues[0];
    const message = first?.message ?? "Dados inválidos.";
    return NextResponse.json(
      { error: { message, code: "invalid_request", issues: z.treeifyError(error) } },
      { status: 400 },
    );
  }
  // Só o tipo do erro: a mensagem pode carregar conteúdo da pessoa ou chaves.
  console.error("[api] erro inesperado:", error instanceof Error ? error.name : typeof error);
  return NextResponse.json(
    { error: { message: "Erro inesperado no servidor. Tente de novo.", code: "internal" } },
    { status: 500 },
  );
}

/** Teto padrão do corpo JSON (as rotas com payload grande ou pequeno passam o seu). */
export const DEFAULT_MAX_JSON_BYTES = 4 * 1024 * 1024;

const tooLarge = () => new ApiError(413, "O pedido é grande demais.", "payload_too_large");

/** Lê os bytes do corpo, parando assim que passar de maxBytes (antes de qualquer parse). */
export async function readBodyBytes(request: Request, maxBytes: number): Promise<Uint8Array> {
  const declared = request.headers.get("content-length");
  if (declared && /^\d+$/.test(declared) && Number(declared) > maxBytes) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw tooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function readBodyText(request: Request, maxBytes: number): Promise<string> {
  return new TextDecoder().decode(await readBodyBytes(request, maxBytes));
}

/** Lê e valida o corpo JSON da requisição com um schema Zod, com teto de bytes. */
export async function readJson<T extends ZodType>(
  request: Request,
  schema: T,
  { maxBytes = DEFAULT_MAX_JSON_BYTES }: { maxBytes?: number } = {},
): Promise<z.output<T>> {
  const text = await readBodyText(request, maxBytes);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ApiError(400, "O corpo da requisição precisa ser um JSON válido.", "invalid_json");
  }
  return schema.parse(body);
}
