import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as accessGet } from "@/app/api/access/route";
import { POST as tunnelConfig } from "@/app/api/access/tunnel/config/route";
import { savePin } from "@/lib/server/access-store";
import { AUTH_COOKIE } from "@/lib/server/auth";
import { createSession } from "@/lib/server/session-store";
import { ngrokErrorMessage, resumeTunnelIfEnabled, startTunnel, stopTunnel, tunnelSnapshot } from "@/lib/server/tunnel";
import { normalizeDomain, readTunnelConfig, writeTunnelConfig } from "@/lib/server/tunnel-config";

describe("link de fora de casa", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "anki-tunnel-"));
    vi.stubEnv("ANKI_STUDIO_DATA_DIR", dir);
    vi.stubEnv("ANKI_STUDIO_MODE", "private");
    vi.stubEnv("ANKI_STUDIO_ORIGIN", "https://studio.example");
    vi.stubEnv("VERCEL", undefined);
  });
  afterEach(async () => {
    await stopTunnel(false);
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  const post = (body: unknown, token: string) =>
    new Request("https://studio.example/api/access/tunnel/config", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://studio.example",
        cookie: `${AUTH_COOKIE}=${token}`,
      },
      body: JSON.stringify(body),
    });

  it("aceita o domínio do ngrok colado de qualquer jeito", () => {
    expect(normalizeDomain(" https://Meu-Anki.ngrok-free.app/ ")).toBe("meu-anki.ngrok-free.app");
  });

  it("guarda o token no PC e nunca devolve para o navegador", async () => {
    vi.stubEnv("ANKI_STUDIO_TUNNEL_ENABLED", "true");
    savePin("246864");
    const { token } = createSession();
    const saved = await tunnelConfig(
      post({ provider: "ngrok", ngrokToken: "tok_123", ngrokDomain: "https://x.ngrok-free.app" }, token),
    );
    expect(saved.status).toBe(200);
    expect(readTunnelConfig()).toMatchObject({
      provider: "ngrok",
      ngrokToken: "tok_123",
      ngrokDomain: "x.ngrok-free.app",
    });

    const status = accessGet(
      new Request("https://studio.example/api/access", { headers: { cookie: `${AUTH_COOKIE}=${token}` } }),
    );
    expect(status.status).toBe(200);
    const body = await status.json();
    expect(JSON.stringify(body)).not.toContain("tok_123");
    expect(body.config).toEqual({ provider: "ngrok", hasNgrokToken: true, ngrokDomain: "x.ngrok-free.app" });

    // mandar sem token mantém o que já estava salvo
    await tunnelConfig(post({ provider: "ngrok", ngrokDomain: "" }, token));
    expect(readTunnelConfig().ngrokToken).toBe("tok_123");
    expect((await tunnelConfig(post({ provider: "ngrok", ngrokDomain: "não é domínio" }, token))).status).toBe(400);
  });

  it("ngrok sem token vira erro de configuração (não fica tentando para sempre)", async () => {
    writeTunnelConfig({ provider: "ngrok" });
    await startTunnel(3000);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(tunnelSnapshot()).toMatchObject({ status: "error", provider: "ngrok" });
    expect(tunnelSnapshot().error).toMatch(/token/i);
    expect(readTunnelConfig().enabled).toBe(true);
  });

  it("ao abrir o app só religa se estava ligado e existe PIN", async () => {
    writeTunnelConfig({ provider: "ngrok", enabled: true });
    resumeTunnelIfEnabled("3000", false);
    expect(tunnelSnapshot().status).toBe("off");
    savePin("135792");
    resumeTunnelIfEnabled("3000", true);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(tunnelSnapshot().status).not.toBe("off");
  });

  it("traduz os erros do ngrok", () => {
    expect(ngrokErrorMessage(new Error("ERR_NGROK_105 authentication failed"))).toMatch(/Token do ngrok inválido/);
    expect(ngrokErrorMessage(new Error("ERR_NGROK_108 limited to 1 simultaneous session"))).toMatch(/outro lugar/);
  });
});
