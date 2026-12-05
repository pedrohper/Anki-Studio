import "server-only";

export const API_KEY_HEADER = "x-llm-key";
/** Header antigo aceito para DeepSeek. */
export const LEGACY_KEY_HEADER = "x-deepseek-key";

/** A chave do visitante mantém a execução BYOK no modo hosted. */
export function hasVisitorKey(request: Request): boolean {
  return Boolean(request.headers.get(API_KEY_HEADER)?.trim() || request.headers.get(LEGACY_KEY_HEADER)?.trim());
}
