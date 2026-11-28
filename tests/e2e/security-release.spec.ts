import { expect, test } from "@playwright/test";
import { load } from "cheerio";

test("deploy público reporta saúde sem disponibilizar recursos do host", async ({ request }) => {
  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  expect(await health.json()).toMatchObject({ status: "ok" });
  expect(health.headers()["cache-control"]).toContain("no-store");

  const config = await request.get("/api/config");
  expect(config.status()).toBe(200);
  expect(await config.json()).toMatchObject({
    serverKeyAvailable: false,
    lanAccess: false,
    sharedData: false,
    ankiProxyEnabled: false,
  });
});

test("rotas de recursos do host ficam desabilitadas no modo público", async ({ request }) => {
  const responses = await Promise.all([
    request.get("/api/access"),
    request.post("/api/anki", { data: { action: "version", version: 6 } }),
    request.get("/api/network"),
    request.get("/api/reminder"),
    request.post("/api/store", { data: { op: "getAll", store: "tabs" } }),
  ]);
  expect(responses.map((response) => response.status())).toEqual([404, 404, 404, 404, 404]);
});

test("a página pública aplica CSP com nonce por resposta e bloqueia emolduramento", async ({ request }) => {
  const nonces: string[] = [];
  for (let i = 0; i < 2; i++) {
    const response = await request.get("/");
    expect(response.status()).toBe(200);
    const directives = (response.headers()["content-security-policy"] ?? "").split(";").map((value) => value.trim());
    expect(directives).toContain("frame-ancestors 'none'");
    const scriptSrc = directives.find((value) => value.startsWith("script-src "));
    const nonce = scriptSrc?.match(/(?:^| )'nonce-([^']+)'(?: |$)/)?.[1] ?? "";
    expect(nonce).not.toBe("");
    expect(scriptSrc?.split(/\s+/)).not.toContain("'unsafe-inline'");

    const html = load(await response.text());
    const scripts = html("script[src^='/_next/']").toArray();
    expect(scripts.length).toBeGreaterThan(0);
    expect(scripts.map((script) => html(script).attr("nonce"))).toContain(nonce);
    nonces.push(nonce);
  }
  expect(nonces[0]).not.toBe(nonces[1]);
});

test("compartilhar por POST redireciona sem incluir a anotação na URL", async ({ request, baseURL }) => {
  const title = "Aula de revisão";
  const note = "Resumo da aula de biologia";
  const link = "https://example.com/aula";
  const response = await request.post("/compartilhar", {
    multipart: { title, text: note, url: link },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(303);
  const location = response.headers().location;
  expect(location).toBeTruthy();
  const destination = new URL(location, baseURL);
  expect(destination.origin).toBe(baseURL);
  const values = [decodeURIComponent(destination.pathname), decodeURIComponent(destination.hash)];
  for (const [name, value] of destination.searchParams) values.push(name, value);
  for (const value of values) {
    expect(value).not.toContain(title);
    expect(value).not.toContain(note);
    expect(value).not.toContain(link);
  }
});

test("exportação pública aceita um baralho pequeno", async ({ request }) => {
  const response = await request.post("/api/apkg", {
    data: { deckName: "Aula", cards: [{ type: "basic", front: "Quanto é 2 + 2?", back: "4" }] },
  });
  expect(response.status()).toBe(200);
  expect(response.headers()["content-disposition"]).toContain('attachment; filename="Aula.apkg"');
  expect((await response.body()).subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
});
