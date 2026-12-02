import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { isHostedMode } from "./deployment";
import { ApiError } from "./errors";
import { hasVisitorKey } from "./llm-key";

/**
 * Prazo da requisição em plataformas serverless (Vercel).
 *
 * Na Vercel a função é encerrada quando passa do `maxDuration` da rota e o
 * navegador recebe um 504 genérico (FUNCTION_INVOCATION_TIMEOUT), sem JSON.
 * Para a pessoa ver uma mensagem clara, cada rota de IA roda com um prazo um
 * pouco menor que o `maxDuration`: quando ele vence, as chamadas à IA em
 * andamento são abortadas e a rota responde 504 "llm_timeout" em JSON.
 *
 * Não existe estado parcial a desfazer: as rotas de IA não gravam nada no
 * servidor (o plano só volta ao navegador quando todas as partes terminam).
 *
 * A execução com créditos também tem prazo fora da Vercel, para limitar reservas e custo.
 *
 * Limites de duração na Vercel com fluid compute (docs de nov/2026):
 * Hobby 300s (padrão e máximo); Pro/Enterprise 300s por padrão, até 800s.
 * Sem fluid compute o Hobby fica em 60s, por isso o vercel.json liga
 * `"fluid": true`: as rotas longas (generate, review) usam 300s, que cabe em
 * qualquer plano. Ao passar do limite a Vercel devolve 504 FUNCTION_INVOCATION_TIMEOUT.
 */

const storage = new AsyncLocalStorage<AbortSignal>();

/** Folga antes do limite da plataforma: 10% do total, no mínimo 3s. */
export function deadlineBudgetMs(maxDurationSeconds: number): number {
  const total = maxDurationSeconds * 1000;
  return Math.max(1_000, total - Math.max(3_000, Math.round(total * 0.1)));
}

/** A plataforma corta a função no maxDuration? (hoje: só na Vercel). */
export function hasPlatformDeadline(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.VERCEL);
}

/** Sinal que aborta quando o prazo da requisição atual vence (undefined sem prazo). */
export function deadlineSignal(): AbortSignal | undefined {
  return storage.getStore();
}

/** O prazo da requisição atual já venceu? */
export function deadlineExpired(): boolean {
  return storage.getStore()?.aborted ?? false;
}

export function deadlineError(): ApiError {
  return new ApiError(
    504,
    "A IA não terminou dentro do tempo limite do servidor. Tente um material menor ou divida em partes.",
    "llm_timeout",
  );
}

/**
 * Envolve uma rota com o prazo derivado do seu `maxDuration` (em segundos).
 * O valor de `maxDuration` continua exportado como literal na rota, porque o
 * Next lê esse export estaticamente no build.
 */
export function withDeadline(
  maxDurationSeconds: number,
  handler: (request: Request) => Promise<Response>,
  env: NodeJS.ProcessEnv = process.env,
) {
  return (request: Request) => {
    const withCredits = isHostedMode(env) && !hasVisitorKey(request);
    if (!hasPlatformDeadline(env) && !withCredits) return handler(request);
    return storage.run(AbortSignal.timeout(deadlineBudgetMs(maxDurationSeconds)), () => handler(request));
  };
}
