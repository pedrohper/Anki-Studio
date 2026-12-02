import { expect, test } from "@playwright/test";
import { mockBackend, openTab } from "./mocks";

test("a revisão de exemplo funciona antes da chave e o primeiro Gerar pede a chave na aba", async ({ page }) => {
  const { generateBodies } = await mockBackend(page, { onboarding: true, serverKey: false, anki: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  const onboarding = page.getByTestId("onboarding");
  await expect(onboarding.getByRole("heading", { name: "Seu estúdio de flashcards com IA" })).toBeFocused();
  await page.getByLabel("Como você quer ser chamado?").fill("Pedro");
  await page.getByTestId("onboarding-next").click();
  await onboarding.getByRole("radio", { name: /Inglês i\+1/ }).click();
  await page.getByTestId("onboarding-next").click();

  await expect(onboarding).toBeHidden();
  const sample = page.getByTestId("sample-review");
  await expect(sample).toBeVisible();
  const apply = sample.getByRole("button", { name: "Aplicar correção" }).first();
  await apply.click();
  await expect(apply).toBeHidden();
  const include = sample.getByRole("checkbox", { name: "Incluir card 1" });
  await include.click();
  await expect(include).not.toBeChecked();
  await expect(page.getByTestId("inline-key-card")).toBeHidden();
  await expect(page.getByTestId("send-to-anki")).toBeHidden();
  expect(generateBodies).toHaveLength(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await page.getByRole("button", { name: "Gerar com o meu material" }).click();
  await page.getByRole("button", { name: "Texto", exact: true }).click();
  const material = "Quero aprender as palavras actually, eventually e pretend em contexto.";
  await page.getByLabel("Material de estudo").fill(material);
  await page.getByTestId("generate").click();
  const keyCard = page.getByTestId("inline-key-card");
  await expect(keyCard.getByLabel("Chave de DeepSeek")).toBeFocused();
  await expect(keyCard.getByRole("checkbox", { name: "Lembrar neste dispositivo" })).toBeChecked();
  await expect(keyCard.getByTestId("deepseek-guide").getByRole("link")).toHaveCount(3);
  await expect(keyCard.getByText("Quer testar sem pagar? Gemini e Groq têm plano gratuito.")).toBeVisible();
  await expect(keyCard.getByRole("button", { name: "OpenRouter" })).toBeHidden();
  await keyCard.getByText("Escolher outro provedor").click();
  await keyCard.getByRole("button", { name: "OpenRouter" }).click();
  await keyCard.getByLabel("Chave de OpenRouter").fill("sk-or-teste");
  await keyCard.getByRole("checkbox", { name: "Lembrar neste dispositivo" }).click();
  await keyCard.getByRole("button", { name: "Testar" }).click();

  await expect(sample).toBeHidden();
  await expect(page.getByTestId("plan-review")).toBeVisible();
  expect(generateBodies).toHaveLength(1);
  expect(generateBodies[0]).toMatchObject({ material, llm: { provider: "openrouter" } });
  expect(await page.evaluate(() => localStorage.getItem("anki-studio:settings"))).not.toContain("sk-or-teste");

  // Simula uma nova sessão no mesmo navegador.
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(page.getByTestId("inline-key-card")).toContainText("Cole sua chave da OpenRouter para continuar");
  await page.getByRole("button", { name: "Início", exact: true }).click();
  await expect(page.getByTestId("greeting")).toContainText("Pedro");
});

test("pular leva ao exemplo e o guia completo continua nas Configurações", async ({ page }) => {
  await mockBackend(page, { onboarding: true, serverKey: false });
  await page.goto("/");
  await page.getByRole("button", { name: "Pular configuração" }).click();
  await expect(page.getByTestId("sample-review")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Estudo geral" })).toBeVisible();
  await expect(page.getByTestId("onboarding")).toBeHidden();

  await page.getByRole("button", { name: "Configurações" }).click();
  await page.getByRole("button", { name: "Abrir o guia de configuração" }).click();
  const guide = page.getByTestId("onboarding");
  await guide.getByTestId("onboarding-next").click();
  await expect(guide.getByRole("heading", { name: "Escolha a sua IA" })).toBeFocused();
  await expect(guide.getByLabel("Revisa com")).toHaveValue("groq");
  const facts = guide.getByTestId("provider-facts").first();
  await expect(facts.getByRole("link", { name: "Ver preços oficiais" })).toBeHidden();
  await facts.getByText("Detalhes de preço").click();
  await expect(facts.getByRole("link", { name: "Ver preços oficiais" })).toBeVisible();
  await expect(guide.getByRole("radio", { name: /Groq/ })).toBeHidden();
  await guide.getByText("Escolher outro provedor").click();
  await expect(guide.getByRole("radio", { name: /Groq/ })).toContainText("US$ 0,25 / 100 materiais");
});

test("a chave do servidor permite gerar direto do exemplo", async ({ page }) => {
  await mockBackend(page, { onboarding: true, serverKey: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Pular configuração" }).click();
  await expect(page.getByTestId("sample-review")).toBeVisible();
  await page.getByRole("button", { name: "Gerar com o meu material" }).click();
  await page.getByLabel("Material de estudo").fill("A concentração de solutos altera a passagem de água por osmose.");
  await page.getByTestId("generate").click();
  await expect(page.getByTestId("sample-review")).toBeHidden();
  await expect(page.getByTestId("plan-review")).toBeVisible();
  await expect(page.getByTestId("inline-key-card")).toBeHidden();
});

test("enviar sem Anki oferece conectar e baixar, e a verificação começa após o aviso", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let checks = 0;
  await mockBackend(page, { anki: false, settings: { ankiMode: "direct" } });
  await page.route("http://127.0.0.1:8765/", (route) => {
    checks += 1;
    return route.fulfill({ json: { result: null, error: "Anki fechado" } });
  });
  await page.goto("/");
  await openTab(page, "Estudo geral");
  await page.getByLabel("Material de estudo").fill("A concentração de solutos altera a passagem de água por osmose.");
  await page.getByTestId("generate").click();
  await page.getByTestId("send-to-anki").click();
  const sheet = page.getByTestId("anki-send-sheet");
  await expect(sheet.getByRole("button", { name: "Baixar .apkg" })).toBeVisible();
  await sheet.getByRole("button", { name: "Conectar o Anki (2 min)" }).click();
  await expect(sheet.getByTestId("local-network-callout")).toContainText("Clique em Permitir");
  await expect(sheet.getByRole("heading")).toBeFocused();
  expect(await sheet.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(sheet.getByTestId("anki-live-check")).not.toContainText("Esperando o Anki");
  const previousChecks = checks;
  await sheet.getByRole("button", { name: "Já instalei, verificar agora" }).click();
  await expect(sheet.getByTestId("anki-live-check")).toContainText("Esperando o Anki");
  await expect.poll(() => checks).toBeGreaterThan(previousChecks);
  await sheet.getByRole("button", { name: "Voltar" }).click();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    sheet.getByRole("button", { name: "Baixar .apkg" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.apkg$/);
  expect(await download.failure()).toBeNull();
});
