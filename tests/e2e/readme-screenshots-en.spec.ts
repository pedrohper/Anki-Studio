import { expect, type Page, test } from "@playwright/test";
import { mockBackend } from "./mocks";

/**
 * Imagens do README em inglês e do post de lançamento. Só roda com SCREENSHOTS=1:
 *   SCREENSHOTS=1 pnpm exec playwright test readme-screenshots-en
 * Os mocks padrão são em português; aqui o conteúdo simulado da IA e do Anki é em inglês.
 */
test.skip(!process.env.SCREENSHOTS, "só para atualizar as imagens do README");
test.use({ locale: "en-US" });

const OUT = "docs/screenshots/en";
const openTab = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Study tabs" }).getByRole("button", { name }).click();
const hideToasts = (page: Page) =>
  page.addStyleTag({ content: "[data-sonner-toaster],body>canvas{display:none!important}" });

const plan = {
  subject: "Cell biology · mitochondria",
  level: "intro university",
  deckName: "Biology::Cells",
  suggestedDeckName: "",
  routingReason: "The material is about cell organelles.",
  confidence: 0.94,
  studyNote: "Mitochondria turn nutrients into ATP through cellular respiration; structure explains function.",
  coverageSummary: "Structure, ATP production, own DNA and endosymbiotic theory.",
  tags: ["mitochondria"],
  warnings: [],
  parts: 1,
  cards: [
    {
      id: "c1",
      type: "basic",
      front: "Why is the inner mitochondrial membrane folded into cristae?",
      back: "Folding <b>increases surface area</b> for the electron transport chain, so more ATP can be made.",
    },
    {
      id: "c2",
      type: "cloze",
      front: "Most of the cell's ATP is produced by {{c1::oxidative phosphorylation}}.",
      back: "",
    },
    {
      id: "c3",
      type: "basic",
      front: "What evidence supports the endosymbiotic origin of mitochondria?",
      back: "They have their own circular DNA, 70S ribosomes and a double membrane, like bacteria.",
    },
  ],
};

async function mockEnglish(page: Page) {
  await page.route("**/api/generate", (route) =>
    route.fulfill({
      json: plan,
      headers: {
        "x-llm-usage": JSON.stringify([
          { provider: "deepseek", model: "deepseek-flash", input: 12_000, output: 3_000 },
        ]),
      },
    }),
  );
  await page.route("**/api/review", (route) =>
    route.fulfill({
      json: {
        reviewer: "Groq · openai/gpt-oss-120b",
        summary: "Solid cards; one cloze hid too much and one answer wasn't in the material.",
        reviews: [
          { id: "c1", verdict: "ok", issues: [], suggestion: null },
          {
            id: "c2",
            verdict: "fix",
            issues: ["The blank hides a whole process name; ask about the key idea instead."],
            suggestion: {
              front: "Oxidative phosphorylation makes ATP using a {{c1::proton gradient}} across the inner membrane.",
              back: "",
            },
          },
          { id: "c3", verdict: "remove", issues: ["The 70S ribosome detail isn't in the material."], suggestion: null },
        ],
      },
    }),
  );
  await page.route("**/api/weak-spots", (route) =>
    route.fulfill({
      json: {
        summary: "You mix up false friends in Spanish and the steps of cellular respiration.",
        themes: [
          {
            title: "Spanish false friends",
            why: "Words that look like English trick you when you answer fast.",
            tips: ["Read the whole sentence before answering", "Tie each word to a vivid example"],
            cardIds: ["11", "12"],
            deckName: "Spanish",
          },
        ],
        words: ["embarazada", "éxito"],
      },
    }),
  );
  await page.route("**/api/anki", async (route) => {
    const { action } = route.request().postDataJSON() as { action: string };
    const overrides: Record<string, unknown> = {
      deckNames: ["Default", "Biology::Cells", "Spanish"],
      getDeckStats: {
        1: { deck_id: 1, name: "Biology", new_count: 8, learn_count: 3, review_count: 24, total_in_deck: 640 },
        2: { deck_id: 2, name: "Spanish", new_count: 10, learn_count: 2, review_count: 15, total_in_deck: 1200 },
      },
      cardsInfo: [
        {
          cardId: 11,
          deckName: "Spanish",
          lapses: 6,
          reps: 20,
          factor: 1800,
          fields: {
            Front: { value: "Estoy <b>embarazada</b>", order: 0 },
            Back: { value: "I'm pregnant", order: 1 },
          },
        },
        {
          cardId: 12,
          deckName: "Spanish",
          lapses: 4,
          reps: 15,
          factor: 2100,
          fields: { Front: { value: "Fue un gran <b>éxito</b>", order: 0 }, Back: { value: "success", order: 1 } },
        },
      ],
    };
    if (action in overrides) await route.fulfill({ json: { result: overrides[action], error: null } });
    else await route.fallback();
  });
}

async function generate(page: Page) {
  await openTab(page, "General study");
  await hideToasts(page);
  await page.getByLabel("Study material").fill("Mitochondria: cristae, ATP synthase, endosymbiosis.");
  await page.getByTestId("generate").click();
  await expect(page.getByTestId("card-item")).toHaveCount(3);
}

test("en: home", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await mockBackend(page, { settings: { userName: "Alex" } });
  await mockEnglish(page);
  await page.goto("/");
  await hideToasts(page);
  await expect(page.getByRole("img", { name: "Reviews per day" })).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/home.png` });
});

test("en: review with a second model", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1300 });
  await mockBackend(page, {
    settings: { reviewer: { provider: "groq", model: "" }, rememberKey: true, providerKeys: { groq: "gsk-test" } },
  });
  await mockEnglish(page);
  await page.goto("/");
  await generate(page);
  await expect(page.getByTestId("reviewer-panel")).toContainText("Reviewed by");
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/reviewer.png` });
});

for (const theme of ["light", "dark"] as const) {
  test(`en: review (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width: 1280, height: 1180 });
    await mockBackend(page);
    await mockEnglish(page);
    await page.goto("/");
    await generate(page);
    await page.getByTestId("card-item").nth(1).getByLabel("Show answers").click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/review-${theme}.png` });
  });
}

test("en: weak spots", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1100 });
  await mockBackend(page);
  await mockEnglish(page);
  await page.goto("/");
  await hideToasts(page);
  await page.getByRole("button", { name: "Weak spots" }).first().click();
  await page.getByTestId("analyze-weak-spots").click();
  await expect(page.getByTestId("weak-theme")).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/weak-spots.png` });
});

test("en: onboarding", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1250 });
  await mockBackend(page, { onboarding: true, serverKey: false });
  await mockEnglish(page);
  await page.goto("/");
  await hideToasts(page);
  await expect(page.getByRole("heading", { name: "Your AI flashcard studio" })).toBeVisible();
  await page.screenshot({ path: `${OUT}/onboarding-welcome.png`, animations: "disabled" });
  await page.getByRole("button", { name: "Skip setup" }).click();
  await expect(page.getByTestId("sample-review")).toBeVisible();
  await page.getByRole("button", { name: "Generate with my material" }).click();
  await page.getByLabel("Study material").fill("Mitochondria turn nutrients into ATP through cellular respiration.");
  await page.getByTestId("generate").click();
  const key = page.getByTestId("inline-key-card");
  await expect(key).toBeVisible();
  await key.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/onboarding-ai.png`, animations: "disabled" });
});

test("en: Anki setup guide", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1600 });
  await mockBackend(page, { anki: false });
  await mockEnglish(page);
  await page.route("**/api/anki", (route) =>
    route.fulfill({ status: 502, json: { error: { message: "Anki closed", code: "anki_unreachable" } } }),
  );
  await page.goto("/");
  await generate(page);
  await page.getByTestId("send-to-anki").click();
  const sheet = page.getByTestId("anki-send-sheet");
  await sheet.getByRole("button", { name: "Connect Anki (2 min)" }).click();
  await expect(sheet.getByTestId("local-network-callout")).toBeVisible();
  await page.screenshot({ path: `${OUT}/anki-setup.png`, animations: "disabled" });
});

test("en: new tab", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockBackend(page);
  await page.goto("/");
  await openTab(page, "General study");
  await page.getByRole("button", { name: "New tab" }).click();
  await page.getByLabel("Icon").fill("🧬");
  await page.getByLabel("Name").fill("Organic Chemistry");
  await page
    .getByLabel("Goal")
    .fill("Tell apart SN1/SN2 and E1/E2 mechanisms and predict products for my sophomore exam.");
  await page.getByLabel("Default Anki deck").fill("Chem::Organic");
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/new-tab.png` });
});

test("en: mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 1400 });
  await mockBackend(page);
  await mockEnglish(page);
  await page.goto("/");
  await generate(page);
  await page.screenshot({ path: `${OUT}/mobile.png` });
});
