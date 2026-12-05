import { expect, test } from "@playwright/test";
import { mockBackend } from "./mocks";

test.describe("navegador em inglês", () => {
  test.use({ locale: "en-US" });

  test("abre em inglês, com abas prontas em inglês, e troca de idioma nas configurações", async ({ page }) => {
    await mockBackend(page, { onboarding: true });
    await page.goto("/");

    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { name: "Your AI flashcard studio" })).toBeVisible();
    await page.getByRole("button", { name: "Skip setup" }).click();

    await expect(page.getByTestId("sample-review")).toBeVisible();
    await expect(page.getByRole("heading", { name: "General study" })).toBeVisible();
    await expect(page.getByRole("button", { name: /General study/ })).toBeVisible();

    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByTestId("language-select").click();
    await page.getByRole("option", { name: "Español" }).click();

    // A troca é ao vivo: o diálogo continua aberto, já traduzido, sem recarregar a página.
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    await expect(page.getByRole("heading", { name: "Ajustes" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Nueva pestaña" })).toBeVisible();

    // A preferência fica no cookie: depois de recarregar, o servidor já entrega em espanhol.
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    await expect(page.getByRole("button", { name: "Ajustes" })).toBeVisible();
  });
});
