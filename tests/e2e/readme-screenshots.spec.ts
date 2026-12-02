import { expect, type Page, test } from "@playwright/test";
import { mockBackend, mockReviewer, openTab } from "./mocks";

const hideToasts = (page: Page) => page.addStyleTag({ content: "[data-sonner-toaster]{display:none!important}" });

/**
 * Gera as imagens do README. Só roda com SCREENSHOTS=1:
 *   SCREENSHOTS=1 pnpm exec playwright test readme-screenshots
 */
test.skip(!process.env.SCREENSHOTS, "só para atualizar as imagens do README");

for (const theme of ["light", "dark"] as const) {
  test(`captura da revisão (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width: 1280, height: 1180 });
    await mockBackend(page);
    await page.goto("/");
    await openTab(page, "Estudo geral");
    await hideToasts(page);
    await page.getByLabel("Material de estudo").fill("Derivadas parciais: fx trata y como constante.");
    await page.getByTestId("generate").click();
    await expect(page.getByTestId("card-item")).toHaveCount(3);
    await page.getByTestId("card-item").nth(1).getByLabel("Mostrar respostas").click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `docs/screenshots/revisao-${theme}.png` });
  });
}

test("captura da criação de aba", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockBackend(page);
  await page.goto("/");
  await openTab(page, "Estudo geral");
  await page.getByRole("button", { name: "Nova aba" }).click();
  await page.getByLabel("Ícone").fill("⚖️");
  await page.getByLabel("Nome").fill("Direito Penal");
  await page
    .getByLabel("Objetivo")
    .fill("Diferenciar dolo eventual e culpa consciente e outros institutos que confundem na prova da OAB.");
  await page.getByLabel("Baralho padrão no Anki").fill("OAB::Penal");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "docs/screenshots/nova-aba.png" });
});

test("captura mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 1400 });
  await mockBackend(page);
  await page.goto("/");
  await openTab(page, "Estudo geral");
  await hideToasts(page);
  await page.getByLabel("Material de estudo").fill("Derivadas parciais: fx trata y como constante.");
  await page.getByTestId("generate").click();
  await expect(page.getByTestId("card-item")).toHaveCount(3);
  await page.screenshot({ path: "docs/screenshots/mobile.png" });
});

test("captura do onboarding", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1250 });
  await mockBackend(page, { onboarding: true, serverKey: false });
  await page.goto("/");
  await hideToasts(page);
  await page.getByTestId("onboarding-next").click();
  await page.getByRole("radio", { name: /Estudo geral/ }).click();
  await page.getByTestId("onboarding-next").click();
  await expect(page.getByTestId("sample-review")).toBeVisible();
  await page.getByRole("button", { name: "Gerar com o meu material" }).click();
  await page.getByLabel("Material de estudo").fill("A concentração de solutos altera a passagem de água por osmose.");
  await page.getByTestId("generate").click();
  const key = page.getByTestId("inline-key-card");
  await expect(key).toBeVisible();
  await key.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "docs/screenshots/onboarding-chave.png", animations: "disabled" });

  await page.getByRole("button", { name: "Configurações" }).click();
  await page.getByRole("button", { name: "Abrir o guia de configuração" }).click();
  for (let step = 0; step < 2; step++) await page.getByTestId("onboarding-next").click();
  await expect(page.getByTestId("onboarding-anki-status")).toContainText("Anki conectado");
  await page.screenshot({ path: "docs/screenshots/onboarding-anki.png", animations: "disabled" });
});

test("captura do onboarding sem Anki", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await mockBackend(page, { anki: false });
  await page.goto("/");
  await openTab(page, "Estudo geral");
  await page.getByLabel("Material de estudo").fill("A concentração de solutos altera a passagem de água por osmose.");
  await page.getByTestId("generate").click();
  await page.getByTestId("send-to-anki").click();
  const sheet = page.getByTestId("anki-send-sheet");
  await sheet.getByRole("button", { name: "Conectar o Anki (2 min)" }).click();
  await expect(sheet.getByTestId("local-network-callout")).toBeVisible();
  await page.screenshot({ path: "docs/screenshots/onboarding-anki-guia.png", animations: "disabled" });
});

test("captura da revisão com segundo modelo", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1300 });
  await mockBackend(page, {
    settings: { reviewer: { provider: "groq", model: "" }, rememberKey: true, providerKeys: { groq: "gsk-teste" } },
  });
  await mockReviewer(page);
  await page.goto("/");
  await openTab(page, "Estudo geral");
  await hideToasts(page);
  await page.getByLabel("Material de estudo").fill("Derivadas parciais: fx trata y como constante.");
  await page.getByTestId("generate").click();
  await expect(page.getByTestId("reviewer-panel")).toContainText("Revisado por");
  await page.waitForTimeout(500);
  await page.screenshot({ path: "docs/screenshots/revisor.png" });
});

test("captura do Início", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await mockBackend(page, { settings: { userName: "Pedro" } });
  await page.goto("/");
  await hideToasts(page);
  await expect(page.getByRole("img", { name: "Revisões por dia" })).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: "docs/screenshots/inicio.png" });
});

test("captura dos pontos fracos", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1100 });
  await mockBackend(page);
  await page.goto("/");
  await hideToasts(page);
  await page.getByRole("button", { name: "Pontos fracos" }).first().click();
  await page.getByTestId("analyze-weak-spots").click();
  await expect(page.getByTestId("weak-theme")).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "docs/screenshots/pontos-fracos.png" });
});
