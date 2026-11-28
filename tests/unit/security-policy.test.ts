import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as rotatePin } from "@/app/api/access/pin/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { savePin } from "@/lib/server/access-store";
import { AUTH_COOKIE } from "@/lib/server/auth";
import { resetPinGuard } from "@/lib/server/pin-guard";
import { createSession, SESSION_IDLE_MS, SESSION_TTL_MS, validateSession } from "@/lib/server/session-store";

const origin = "https://anki.example.test";
let dataDir: string;

function mutation(route: string, token: string, body?: object) {
  return new Request(`${origin}${route}`, {
    method: "POST",
    headers: { origin, cookie: `${AUTH_COOKIE}=${token}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("ciclo de vida das sessões privadas", () => {
  beforeEach(() => {
    dataDir = mkdtempSync(path.join(tmpdir(), "anki-studio-sessions-"));
    vi.stubEnv("ANKI_STUDIO_MODE", "private");
    vi.stubEnv("ANKI_STUDIO_ORIGIN", origin);
    vi.stubEnv("ANKI_STUDIO_DATA_DIR", dataDir);
    vi.stubEnv("VERCEL", undefined);
    savePin("154206");
  });

  afterEach(() => {
    resetPinGuard();
    vi.unstubAllEnvs();
    rmSync(dataDir, { recursive: true, force: true });
  });

  it("revoga apenas a sessão deste aparelho no logout", () => {
    const phone = createSession();
    const computer = createSession();
    const response = logout(mutation("/api/auth/logout", phone.token));

    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(validateSession(phone.token)).toBe(false);
    expect(validateSession(computer.token)).toBe(true);
  });

  it("revoga as sessões da geração anterior quando o PIN é trocado", async () => {
    const phone = createSession();
    const computer = createSession();
    const response = await rotatePin(
      mutation("/api/access/pin", computer.token, { currentPin: "154206", pin: "962014" }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("Secure");
    expect(validateSession(phone.token)).toBe(false);
    expect(validateSession(computer.token)).toBe(false);
  });

  it("expira uma sessão por inatividade e impõe um prazo absoluto", () => {
    const now = Date.now();
    const idle = createSession(now);
    const active = createSession(now);

    expect(validateSession(idle.token, now + SESSION_IDLE_MS)).toBe(false);
    for (let days = 7; days <= 28; days += 7) {
      expect(validateSession(active.token, now + days * 24 * 60 * 60_000)).toBe(true);
    }
    expect(validateSession(active.token, now + SESSION_TTL_MS)).toBe(false);
  });
});
