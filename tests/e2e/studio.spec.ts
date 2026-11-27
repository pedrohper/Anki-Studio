import { expect, test } from "@playwright/test";
import { mockBackend, mockReviewer, openTab } from "./mocks";

test("gera, revisa e envia cards ao Anki", async ({ page }) => {
  const { added } = await mockBackend(page);
  await page.goto("/");
  await openTab(page, "Estudo geral");

  await expect(page.getByRole("heading", { name: "Estudo geral" })).toBeVisible();
  await expect(page.getByTestId("anki-status")).toContainText("Anki conectado");

  await page
    .getByLabel("Material de estudo")
    .fill("Derivadas parciais: fx trata y como constante. Clairaut: fxy = fyx.");
  await page.getByTestId("generate").click();

  const review = page.getByTestId("plan-review");
  await expect(review).toContainText("Cálculo II · derivadas parciais");
  await expect(page.getByTestId("card-item")).toHaveCount(3);
  await expect(page.getByLabel("Baralho de destino")).toHaveValue("Faculdade::Cálculo II");

  // descarta o 3º card e edita o 1º
  await page.getByLabel("Incluir card 3").click();
  await page.getByTestId("card-item").first().getByLabel("Editar card").click();
  await page.getByLabel("Verso do card").fill("y fica <b>fixo</b>.");
  await page.getByLabel("Concluir edição").click();
  await expect(page.getByTestId("card-item").first()).toContainText("Editado");

  await page.getByTestId("send-to-anki").click();
  await expect(page.getByText("2 enviados para Faculdade::Cálculo II")).toBeVisible();
  // depois de enviar, o Anki do PC sincroniza com o AnkiWeb (cards aparecem no celular)
  await expect(page.getByText("Sincronizado: os cards já aparecem no celular.")).toBeVisible();
  expect(added).toHaveLength(2);
  expect(JSON.stringify(added[0])).toContain("y fica <b>fixo</b>.");
  expect(JSON.stringify(added[1])).toContain("Omissão de Palavras");
});

test("cria uma aba nova com prompt escrito pela IA", async ({ page }) => {
  await mockBackend(page);
  await page.goto("/");
  await openTab(page, "Estudo geral");

  await page.getByRole("button", { name: "Nova aba" }).click();
  await page.getByLabel("Nome").fill("Direito Penal");
  await page
    .getByLabel("Objetivo")
    .fill("Diferenciar dolo eventual e culpa consciente e outros institutos que confundem na prova da OAB.");
  await page.getByLabel("Baralho padrão no Anki").fill("OAB::Penal");
  await page.getByRole("button", { name: "Criar prompt com IA" }).click();

  await expect(page.getByRole("textbox", { name: "Texto do prompt" })).toHaveValue(/Direito Penal/);
  await page.getByRole("button", { name: "Salvar aba" }).click();

  await expect(page.getByRole("heading", { name: "Direito Penal" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Abas de estudo" })).toContainText("Direito Penal");
});

test("não tem rolagem horizontal no celular", async ({ page }) => {
  await mockBackend(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await openTab(page, "Estudo geral");
  await page.getByLabel("Material de estudo").fill("Derivadas parciais: fx trata y como constante.");
  await page.getByTestId("generate").click();
  await expect(page.getByTestId("card-item")).toHaveCount(3);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("um segundo modelo revisa e a pessoa aplica a correção", async ({ page }) => {
  const { added } = await mockBackend(page, {
    settings: { reviewer: { provider: "groq", model: "" }, rememberKey: true, providerKeys: { groq: "gsk-teste" } },
  });
  await mockReviewer(page);
  await page.goto("/");
  await openTab(page, "Estudo geral");

  await page
    .getByLabel("Material de estudo")
    .fill("Derivadas parciais: fx trata y como constante. Clairaut: fxy = fyx.");
  await page.getByTestId("generate").click();

  const panel = page.getByTestId("reviewer-panel");
  await expect(panel).toContainText("Revisado por Groq · openai/gpt-oss-120b");
  await expect(panel).toContainText("1 card aprovado · 1 com sugestão de ajuste · 1 para descartar");

  const suggestions = page.getByTestId("review-suggestion");
  await expect(suggestions).toHaveCount(2);
  await suggestions.first().getByRole("button", { name: "Aplicar correção" }).click();
  await expect(page.getByTestId("card-item").nth(1)).toContainText("Corrigido pelo revisor");
  await page.getByTestId("review-suggestion").getByRole("button", { name: "Descartar" }).click();
  await expect(page.getByTestId("review-suggestion")).toHaveCount(0);

  await page.getByTestId("send-to-anki").click();
  await expect(page.getByText("2 enviados para Faculdade::Cálculo II")).toBeVisible();
  expect(JSON.stringify(added[1])).toContain("maior crescimento");
});

test("painel de custos soma o que a IA gastou", async ({ page }) => {
  await mockBackend(page);
  await page.goto("/");
  await openTab(page, "Estudo geral");
  await page.getByLabel("Material de estudo").fill("Derivadas parciais: a derivada em x trata y como constante.");
  await page.getByTestId("generate").click();
  await expect(page.getByTestId("plan-review")).toBeVisible();
  await page.getByRole("button", { name: "Configurações" }).click();
  await page.getByRole("tab", { name: "IA" }).click();
  const panel = page.getByTestId("usage-panel");
  await expect(panel).toContainText("DeepSeek");
  await expect(panel).toContainText(/US\$\s?0,0072/);
});

test("preserva a captura com falha e conta os tokens ao tentar de novo", async ({ page }) => {
  const { generateBodies } = await mockBackend(page);
  await page.route(
    "**/api/generate",
    (route) =>
      route.fulfill({
        status: 502,
        json: { error: { message: "Resposta inválida da IA.", code: "bad_llm_output" } },
        headers: {
          "x-llm-usage": JSON.stringify([{ provider: "deepseek", model: "deepseek-flash", input: 1_000, output: 0 }]),
        },
      }),
    { times: 1 },
  );
  await page.goto("/");
  const material = "Throughput e deadlock são conceitos de sistemas que estudei hoje.";
  await page.getByLabel("O que você aprendeu").fill(material);
  await page.getByTestId("quick-capture-send").click();
  const retry = page.getByRole("button", { name: "Tentar gerar novamente" });
  await expect(retry).toBeVisible();
  await openTab(page, "Estudo geral");
  await openTab(page, "Inglês i+1");
  await retry.click();
  await expect(page.getByTestId("plan-review")).toBeVisible();
  expect(generateBodies.map((body) => body.material)).toEqual([material]);

  await page.getByRole("button", { name: "Configurações" }).click();
  await page.getByRole("tab", { name: "IA" }).click();
  await expect(page.getByTestId("usage-panel")).toContainText(/US\$\s?0,0075/);
});

test("valida a edição, baixa o pacote com o Anki fechado e registra o lote uma vez", async ({ page }) => {
  await mockBackend(page, { anki: false });
  await page.goto("/");
  await openTab(page, "Estudo geral");
  await page.getByLabel("Material de estudo").fill("Derivadas parciais: a derivada em x trata y como constante.");
  await page.getByTestId("generate").click();
  const cloze = page.getByTestId("card-item").nth(1);
  const exportButton = page.getByRole("button", { name: "Baixar .apkg" });
  await cloze.getByLabel("Editar card").click();
  await cloze.getByLabel("Frente do card").fill("Card sem lacuna");
  await expect(cloze.getByText("Inclua uma lacuna válida", { exact: false })).toBeVisible();
  await expect(exportButton).toBeDisabled();
  await cloze.getByLabel("Frente do card").fill("O gradiente é {{c1::(fx, fy)}}.");
  await cloze.getByLabel("Concluir edição").click();
  await expect(page.getByTestId("send-to-anki")).toBeDisabled();

  for (let attempt = 0; attempt < 2; attempt++) {
    const [download] = await Promise.all([page.waitForEvent("download"), exportButton.click()]);
    expect(download.suggestedFilename()).toMatch(/\.apkg$/);
    expect(await download.failure()).toBeNull();
    await expect(exportButton).toBeEnabled();
  }
  await page.getByRole("button", { name: "Histórico" }).click();
  await expect(page.getByText("Últimos 3 cards enviados ou exportados neste navegador.")).toBeVisible();
});

test("entrega os cards mesmo quando o contexto e o histórico falham, com nova tentativa só do registro", async ({
  page,
}) => {
  const { added } = await mockBackend(page, { sharedData: true });
  const collections = new Map<string, unknown[]>();
  const historyAttempts: unknown[][] = [];
  await page.route("**/api/store", async (route) => {
    const { op, store, values } = route.request().postDataJSON();
    if (op === "put" && store === "contexts") return route.fulfill({ status: 503 });
    if (op === "mergeMany" && store === "history") {
      historyAttempts.push(values);
      if (historyAttempts.length === 1) return route.fulfill({ status: 503 });
    }
    if (op === "putMany" || op === "mergeMany") collections.set(store, values);
    const result = op === "getAll" ? (collections.get(store) ?? []) : null;
    return route.fulfill({ json: { result } });
  });

  await page.goto("/");
  await openTab(page, "Estudo geral");
  await expect(page.getByTestId("anki-status")).toContainText("Anki conectado");
  await page
    .getByLabel("Material de estudo")
    .fill(
      "Derivadas parciais medem taxas de variação com as demais variáveis fixas. O gradiente reúne essas derivadas.",
    );
  await page.getByTestId("generate").click();
  await expect(page.getByTestId("plan-review")).toBeVisible();
  await expect(page.getByText("Não consegui salvar o material na biblioteca.", { exact: false })).toBeVisible();
  await page.getByTestId("send-to-anki").click();
  await expect(page.getByText("3 enviados para Faculdade::Cálculo II")).toBeVisible();

  const retry = page.getByRole("button", { name: "Tentar salvar histórico" });
  await expect(retry).toBeEnabled();
  expect(added).toHaveLength(3);
  await retry.click();
  await expect(page.getByText("Histórico salvo.")).toBeVisible({ timeout: 15_000 });
  expect(added).toHaveLength(3);
  expect(historyAttempts).toHaveLength(2);
  expect(historyAttempts[1]).toEqual(historyAttempts[0]);
});
