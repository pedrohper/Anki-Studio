import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3200);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw new Error("E2E_PORT inválida");
const baseURL = `http://127.0.0.1:${PORT}`;
const dataDir = path.join(tmpdir(), `anki-studio-e2e-${randomUUID()}`);
process.once("exit", () => rmSync(dataDir, { recursive: true, force: true }));

/**
 * Testes ponta a ponta do fluxo principal. A IA e o AnkiConnect são simulados
 * com `page.route`, então os testes não gastam crédito nem precisam do Anki.
 * Rode `pnpm build` antes (o CI já faz isso).
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    locale: "pt-BR",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // node direto (sem o pnpm no meio) para o Playwright conseguir encerrar o servidor
    command: `node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port ${PORT}`,
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    env: {
      ANKI_STUDIO_MODE: "public",
      ANKI_STUDIO_DATA_DIR: dataDir,
      ALLOW_SERVER_KEY: "false",
      ANKI_PROXY_ENABLED: "false",
      OLLAMA_ENABLED: "false",
      DEEPSEEK_API_KEY: "",
      OPENAI_API_KEY: "",
      GEMINI_API_KEY: "",
      OPENROUTER_API_KEY: "",
      GROQ_API_KEY: "",
      MISTRAL_API_KEY: "",
    },
    timeout: 60_000,
  },
});
