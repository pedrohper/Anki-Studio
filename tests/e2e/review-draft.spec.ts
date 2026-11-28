import { expect, type Page, test } from "@playwright/test";
import { mockBackend, mockReviewer, openTab } from "./mocks";

const material = "Derivadas parciais: fx trata y como constante. Clairaut: fxy = fyx.";
const deliveryActions = ["createDeck", "canAddNotesWithErrorDetail", "storeMediaFile", "addNotes", "sync"];

async function generateReview(page: Page) {
  await page.goto("/");
  await openTab(page, "Estudo geral");
  await page.getByLabel("Material de estudo").fill(material);
  await page.getByTestId("generate").click();
  await expect(page.getByTestId("card-item")).toHaveCount(3);
}

test("recupera a edição incompleta na aba certa e permite descartar o rascunho", async ({ page }) => {
  const { generateBodies, actions } = await mockBackend(page);
  await generateReview(page);

  const destination = "Faculdade::Rascunho";
  const partialBack = "  resposta em edição  ";
  const first = page.getByTestId("card-item").first();
  await page.getByLabel("Baralho de destino").fill(destination);
  await page.getByLabel("Incluir card 3").click();
  await first.getByLabel("Editar card").click();
  await first.getByLabel("Frente do card").fill("");
  await first.getByLabel("Verso do card").fill(partialBack);
  await expect(page.getByText("Rascunho salvo", { exact: true })).toBeVisible();

  await openTab(page, "Inglês i+1");
  await expect(page.getByRole("heading", { name: "Inglês i+1" })).toBeVisible();
  const resume = page.getByRole("button", { name: "Continuar revisão" });
  const review = page.getByTestId("plan-review");
  await expect(resume).toHaveCount(0);
  await expect(review).toHaveCount(0);
  await openTab(page, "Estudo geral");
  await expect(resume.or(review)).toBeVisible();
  if (await resume.isVisible()) await resume.click();
  await expect(page.getByLabel("Baralho de destino")).toHaveValue(destination);
  await expect(first.getByText("Preencha a frente do card.")).toBeVisible();

  await openTab(page, "Inglês i+1");
  await page.reload();
  await openTab(page, "Estudo geral");
  await resume.click();

  await expect(page.getByLabel("Baralho de destino")).toHaveValue(destination);
  await expect(page.getByLabel("Incluir card 3")).not.toBeChecked();
  await expect(first.getByText("Preencha a frente do card.")).toBeVisible();
  await expect(page.getByTestId("send-to-anki")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Baixar .apkg" })).toBeDisabled();
  await first.getByLabel("Editar card").click();
  await expect(first.getByLabel("Frente do card")).toHaveValue("");
  await expect(first.getByLabel("Verso do card")).toHaveValue(partialBack);

  await page.reload();
  const discard = page.getByRole("button", { name: "Descartar rascunho" });
  await discard.click();
  await expect(discard).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Material de estudo")).toBeVisible();
  await expect(resume).toHaveCount(0);
  await expect(review).toHaveCount(0);
  expect(generateBodies.map((body) => body.material)).toEqual([material]);
  expect(actions.filter((action) => deliveryActions.includes(action))).toEqual([]);
});

test("permite tentar novamente quando salvar o rascunho falha", async ({ page }) => {
  const { generateBodies } = await mockBackend(page);
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    let failNextDraft = true;
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      if (this.name === "reviewDrafts" && failNextDraft) {
        failNextDraft = false;
        throw new DOMException("O armazenamento está cheio.", "QuotaExceededError");
      }
      return key === undefined ? put.call(this, value) : put.call(this, value, key);
    };
  });

  await generateReview(page);
  await expect(page.getByText("Não consegui salvar o rascunho", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Tentar salvar rascunho" }).click();
  await expect(page.getByText("Rascunho salvo", { exact: true })).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Continuar revisão" }).click();
  await expect(page.getByTestId("card-item")).toHaveCount(3);
  expect(generateBodies).toHaveLength(1);
});

test("recupera o revisor interrompido e só roda a IA após nova tentativa explícita", async ({ page }) => {
  const { generateBodies, actions } = await mockBackend(page, {
    settings: { reviewer: { provider: "groq", model: "" }, rememberKey: true, providerKeys: { groq: "gsk-teste" } },
  });
  await mockReviewer(page);
  const release = Promise.withResolvers<void>();
  // Mantém a primeira revisão pendente até o navegador abandonar a página.
  await page.route(
    "**/api/review",
    async (route) => {
      await release.promise;
      await route.abort().catch(() => undefined);
    },
    { times: 1 },
  );
  const reviewCalls: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/review") reviewCalls.push(request.method());
  });

  try {
    await generateReview(page);
    const reviewer = page.getByTestId("reviewer-panel");
    await expect(reviewer).toContainText("Revisando com Groq");
    await expect.poll(() => reviewCalls.length).toBe(1);
    await expect(page.getByText("Rascunho salvo", { exact: true })).toBeVisible();
    await page.reload();
    await page.getByRole("button", { name: "Continuar revisão" }).click();

    await expect(reviewer).toContainText(/interromp/i);
    const retry = reviewer.getByRole("button", { name: "Tentar de novo" });
    await expect(retry).toBeEnabled();
    expect(reviewCalls).toEqual(["POST"]);
    await retry.click();
    await expect(reviewer).toContainText("Revisado por Groq");
    expect(reviewCalls).toEqual(["POST", "POST"]);
    expect(generateBodies).toHaveLength(1);
    expect(actions.filter((action) => deliveryActions.includes(action))).toEqual([]);
  } finally {
    release.resolve();
  }
});

test("recupera a entrega com histórico pendente e repete apenas o registro compartilhado", async ({ page }) => {
  const { added, actions, generateBodies } = await mockBackend(page, { sharedData: true });
  const collections = new Map<string, Map<string, unknown>>();
  const historyAttempts: unknown[][] = [];
  await page.route("**/api/store", async (route) => {
    const { op, store, key, value, values } = route.request().postDataJSON();
    if (op === "mergeMany" && store === "history") {
      historyAttempts.push(values);
      if (historyAttempts.length === 1) return route.fulfill({ status: 503 });
    }
    const records = collections.get(store) ?? new Map<string, unknown>();
    collections.set(store, records);
    if (op === "put") records.set(key ?? value.id, value);
    if (op === "putMany" || op === "mergeMany") {
      for (const record of values) {
        if (op === "putMany" || !records.has(record.id)) records.set(record.id, record);
      }
    }
    if (op === "delete") records.delete(key);
    const result = op === "getAll" ? [...records.values()] : op === "get" ? (records.get(key) ?? null) : null;
    return route.fulfill({ json: { result } });
  });

  await generateReview(page);
  await expect(page.getByTestId("anki-status")).toContainText("Anki conectado");
  await page.getByTestId("send-to-anki").click();
  const retry = page.getByRole("button", { name: "Tentar salvar histórico" });
  await expect(retry).toBeEnabled();
  await expect(page.getByText("Rascunho salvo", { exact: true })).toBeVisible();
  expect(added).toHaveLength(3);
  expect(historyAttempts).toHaveLength(1);
  await expect.poll(() => actions.filter((action) => action === "sync")).toEqual(["sync"]);
  const originalDelivery = actions.filter((action) => deliveryActions.includes(action));

  await page.reload();
  await page.getByRole("button", { name: "Continuar revisão" }).click();
  await expect(page.getByTestId("card-item").getByText("Enviado", { exact: true })).toHaveCount(3);
  await expect(retry).toBeEnabled();
  expect(historyAttempts).toHaveLength(1);
  await retry.click();
  await expect(page.getByText("Histórico salvo.")).toBeVisible();
  await expect(retry).toHaveCount(0);
  expect(historyAttempts).toEqual([historyAttempts[0], historyAttempts[0]]);
  expect(generateBodies).toHaveLength(1);
  expect(added).toHaveLength(3);
  expect(actions.filter((action) => deliveryActions.includes(action))).toEqual(originalDelivery);
});
