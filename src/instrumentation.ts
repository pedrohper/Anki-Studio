/**
 * Roda uma vez quando o servidor do Next liga.
 *
 * - Confere a configuração de implantação e avisa no log (sem segredos) quando
 *   ela está inválida: nesse caso o proxy responde 503 a tudo.
 * - Só no modo private fora da Vercel: se o acesso fora de casa estava ligado,
 *   ele volta sozinho, e começa a checagem do lembrete diário. Na Vercel só a
 *   conferência da configuração roda (não há túnel nem processo contínuo lá).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { deploymentHealth, isTunnelEnabled } = await import("./lib/server/deployment");
  const health = deploymentHealth();
  if (!health.ok) {
    console.error(`[anki-studio] configuração inválida (${health.reason}): o servidor vai responder 503.`);
    return;
  }
  if (health.mode !== "private" || process.env.VERCEL) return;

  const [{ accessState }, { resumeTunnelIfEnabled }, { startReminderScheduler }] = await Promise.all([
    import("./lib/server/access-store"),
    import("./lib/server/tunnel"),
    import("./lib/server/reminder"),
  ]);
  const access = accessState().status;
  if (access === "missing") {
    console.warn("[anki-studio] modo private sem PIN: rode node scripts/configurar-pin.mjs no host.");
  } else if (access === "error") {
    console.error("[anki-studio] não consegui ler data/acesso.json: rotas protegidas vão responder 503.");
  }
  if (access !== "ok") return;
  if (isTunnelEnabled()) resumeTunnelIfEnabled(process.env.PORT ?? "3000", true);
  // Lembrete diário no celular: confere o horário a cada minuto.
  startReminderScheduler();
}
