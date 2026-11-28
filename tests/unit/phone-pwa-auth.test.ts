import { scryptSync } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { NetworkInterfaceInfo } from "node:os";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as login } from "@/app/api/auth/login/route";
import manifest from "@/app/manifest";
import { pinIsSet, savePin, verifyPin } from "@/lib/server/access-store";
import { AUTH_COOKIE, isPublicPath, safeReturnPath } from "@/lib/server/auth";
import { pickLanAddresses, portFromRequest } from "@/lib/server/network";
import { resetPinGuard } from "@/lib/server/pin-guard";
import { resetRateLimit } from "@/lib/server/rate-limit";
import { cloudflaredDownloadUrl } from "@/lib/server/tunnel";
import { composeSharedText } from "@/lib/shared/share";
import { proxy } from "@/proxy";

const nic = (address: string, extra: Partial<NetworkInterfaceInfo> = {}) =>
  ({
    address,
    family: "IPv4",
    internal: false,
    netmask: "255.255.255.0",
    mac: "",
    cidr: null,
    ...extra,
  }) as NetworkInterfaceInfo;

describe("endereço para o celular", () => {
  it("prefere o Wi-Fi e ignora loopback, IPv6, link-local e adaptadores virtuais", () => {
    const addresses = pickLanAddresses(
      {
        "vEthernet (WSL)": [nic("172.20.0.1")],
        "Loopback Pseudo-Interface 1": [nic("127.0.0.1", { internal: true })],
        Ethernet: [nic("10.0.0.5"), nic("169.254.3.4")],
        "Wi-Fi": [nic("192.168.100.10"), { ...nic("fe80::1"), family: "IPv6" } as NetworkInterfaceInfo],
      },
      3000,
    );
    expect(addresses.map((item) => item.url)).toEqual(["http://192.168.100.10:3000", "http://10.0.0.5:3000"]);
  });

  it("descobre a porta pelo Host local e usa o padrão atrás do túnel", () => {
    const at = (host: string) => new Request("http://x/api/network", { headers: { host } });
    expect(portFromRequest(at("localhost:4000"), "3000")).toBe("4000");
    expect(portFromRequest(at("192.168.0.2:3100"), "3000")).toBe("3100");
    expect(portFromRequest(at("abc.trycloudflare.com"), "3000")).toBe("3000");
  });
});

describe("compartilhar do celular", () => {
  it("junta título, texto e link sem repetir", () => {
    expect(composeSharedText({ title: "Artigo", text: "", url: "https://ex.com/a" })).toBe("https://ex.com/a");
    expect(composeSharedText({ text: "Olha isso https://ex.com/a", url: "https://ex.com/a" })).toBe(
      "Olha isso https://ex.com/a",
    );
    expect(composeSharedText({ title: "Notas", text: "Mitocôndria produz ATP." })).toBe(
      "Notas\n\nMitocôndria produz ATP.",
    );
  });

  it("o manifesto declara o app instalável e o destino de compartilhamento", () => {
    const data = manifest();
    expect(data.display).toBe("standalone");
    expect(data.icons?.some((icon) => icon.purpose === "maskable")).toBe(true);
    expect(data.share_target).toMatchObject({
      action: "/compartilhar",
      method: "POST",
      enctype: "multipart/form-data",
    });
  });
});

describe("PIN no modo privado", () => {
  const origin = "https://studio.example";
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "anki-pin-"));
    vi.stubEnv("ANKI_STUDIO_DATA_DIR", dir);
    vi.stubEnv("ANKI_STUDIO_MODE", "private");
    vi.stubEnv("ANKI_STUDIO_ORIGIN", origin);
    resetRateLimit();
    resetPinGuard();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  const json = (url: string, body: unknown, method = "POST", headers: Record<string, string> = {}) =>
    new Request(`${origin}${url}`, {
      method,
      headers: { "content-type": "application/json", origin, "x-forwarded-for": "1.2.3.4", ...headers },
      body: JSON.stringify(body),
    });

  it("guarda só o hash do PIN e cada troca gera um segredo novo", () => {
    expect(pinIsSet()).toBe(false);
    const first = savePin("1234");
    expect(pinIsSet()).toBe(true);
    expect(verifyPin("1234")).toBe(true);
    expect(verifyPin("4321")).toBe(false);
    expect(readFileSync(path.join(dir, "acesso.json"), "utf8")).not.toContain("1234");
    expect(savePin("98765")).not.toBe(first);
    expect(() => savePin("12a4")).toThrow();
    expect(() => savePin("123")).toThrow();
  });

  it("libera só a tela de entrar e os arquivos do ícone/PWA", () => {
    for (const p of [
      "/entrar",
      "/api/auth/login",
      "/api/health",
      "/manifest.webmanifest",
      "/sw.js",
      "/pwa/icon-192.png",
      "/icon.svg",
    ]) {
      expect(isPublicPath(p), p).toBe(true);
    }
    for (const p of [
      "/",
      "/api/generate",
      "/api/anki",
      "/compartilhar",
      "/api/network",
      "/api/access",
      "/api/access/tunnel",
    ]) {
      expect(isPublicPath(p), p).toBe(false);
    }
  });

  it("não deixa o 'voltar' levar para outro site", () => {
    expect(safeReturnPath("/?x=1")).toBe("/?x=1");
    expect(safeReturnPath("//evil.com")).toBe("/");
    expect(safeReturnPath("https://evil.com")).toBe("/");
    expect(safeReturnPath(null)).toBe("/");
  });

  it.each(["ausente", "inacessível"])("mantém health público e retorna 503 com PIN %s", async (fileState) => {
    if (fileState === "inacessível") mkdirSync(path.join(dir, "acesso.json"));
    const health = await proxy(new NextRequest(`${origin}/api/health`));
    expect(health.headers.get("x-middleware-next")).toBe("1");
    const api = await proxy(new NextRequest(`${origin}/api/generate`, { method: "POST", headers: { origin } }));
    expect(api.status).toBe(503);
  });

  it("reaproveita o PIN provisionado no host e exige login para acessar o estúdio", async () => {
    const pin = "2468";
    const salt = Buffer.alloc(16, 1);
    const legacyAccess = {
      version: 1,
      salt: salt.toString("base64url"),
      hash: scryptSync(pin, salt, 32).toString("base64url"),
      secret: Buffer.alloc(32, 2).toString("base64url"),
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    writeFileSync(path.join(dir, "acesso.json"), JSON.stringify(legacyAccess), { mode: 0o600 });
    const api = await proxy(new NextRequest(`${origin}/api/generate`, { method: "POST", headers: { origin } }));
    expect(api.status).toBe(401);

    const page = await proxy(new NextRequest(`${origin}/?aba=1`));
    expect(page.status).toBe(307);
    expect(page.headers.get("location")).toBe(`${origin}/entrar?voltar=${encodeURIComponent("/?aba=1")}`);

    const session = await login(json("/api/auth/login", { pin }));
    expect(session.status).toBe(200);
    const cookie = session.headers.get("set-cookie")?.split(";")[0] ?? "";
    expect(cookie).toMatch(new RegExp(`^${AUTH_COOKIE}=.+`));
    const ok = await proxy(new NextRequest(`${origin}/api/generate`, { method: "POST", headers: { cookie, origin } }));
    expect(ok.headers.get("x-middleware-next")).toBe("1");
  });

  it("cada login bem-sucedido emite uma sessão exclusiva", async () => {
    savePin("2468");
    const first = await login(json("/api/auth/login", { pin: "2468" }));
    const second = await login(json("/api/auth/login", { pin: "2468" }));
    expect([first.status, second.status]).toEqual([200, 200]);
    const cookies = [first, second].map((response) => response.headers.get("set-cookie")?.split(";")[0] ?? "");
    for (const cookie of cookies) expect(cookie).toMatch(new RegExp(`^${AUTH_COOKIE}=.+`));
    expect(new Set(cookies).size).toBe(2);
  });

  it("login: PIN certo grava o cookie, errado dá 401", async () => {
    savePin("1234");
    const good = await login(json("/api/auth/login", { pin: "1234" }));
    expect(good.status).toBe(200);
    const attributes = (good.headers.get("set-cookie") ?? "").toLowerCase().split(/; */).slice(1);
    expect(attributes).toEqual(expect.arrayContaining(["httponly", "secure"]));
    expect((await login(json("/api/auth/login", { pin: "9999" }))).status).toBe(401);
  });

  it("10 erros seguidos travam o login, mesmo trocando de IP", async () => {
    savePin("1234");
    for (let i = 0; i < 10; i++) {
      await login(json("/api/auth/login", { pin: "0000" }, "POST", { "x-forwarded-for": `9.9.9.${i}` }));
    }
    const locked = await login(json("/api/auth/login", { pin: "1234" }, "POST", { "x-forwarded-for": "8.8.8.8" }));
    expect(locked.status).toBe(429);
  });

  it("o cloudflared é baixado do GitHub oficial da Cloudflare", () => {
    expect(cloudflaredDownloadUrl("win32", "x64")).toMatch(
      /^https:\/\/github\.com\/cloudflare\/cloudflared\/releases\/latest\/download\/cloudflared-windows-amd64\.exe$/,
    );
    expect(cloudflaredDownloadUrl("darwin", "arm64")).toBeNull();
  });
});
