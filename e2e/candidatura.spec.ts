import { expect, test } from "@playwright/test";
import { adminClient, createAccount, print, signIn } from "./support/account";

/** Pendência criada na candidatura aparece no painel e some quando é concluída. */
test("pendências: criar na candidatura, ver no painel e concluir", async ({ page }) => {
  const admin = adminClient();
  const account = await createAccount(admin);
  const application = await admin
    .from("applications")
    .insert({ user_id: account.id, company: "Nuvem Pay", role_title: "Estágio em Dados", stage: "enviada" })
    .select("id")
    .single();
  expect(application.error).toBeNull();

  await signIn(page, account);
  await page.goto(`/candidaturas/${application.data!.id}`);

  const card = page.locator("#pendencias");
  await card.getByRole("button", { name: "Dar consentimento LGPD" }).click();
  await expect(card.getByLabel("Nova pendência")).toHaveValue("Dar consentimento LGPD");
  await card.getByLabel("Nova pendência").press("Enter");
  await expect(page.getByText("Pendência adicionada.")).toBeVisible();
  await expect(card.getByRole("listitem").filter({ hasText: "Dar consentimento LGPD" })).toBeVisible();
  await print(page, "candidatura-pendencias");

  await page.goto("/painel");
  const list = page.getByRole("list", { name: "Pendências" });
  await expect(list.getByText("Dar consentimento LGPD")).toBeVisible();
  await expect(list.getByText("sem prazo")).toBeVisible();
  await print(page, "painel-pendencias");

  await list.getByRole("checkbox", { name: "Concluir: Dar consentimento LGPD" }).click();
  await expect(page.getByText("Concluída: Dar consentimento LGPD")).toBeVisible();
  await expect(list).toHaveCount(0);
});

/** A resposta guardada é copiada pela candidatura com a empresa e o cargo no lugar. */
test("respostas prontas: guardar, editar e copiar pela candidatura", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const admin = adminClient();
  const account = await createAccount(admin);
  const application = await admin
    .from("applications")
    .insert({ user_id: account.id, company: "Nuvem Pay", role_title: "Estágio em Dados", stage: "enviada" })
    .select("id")
    .single();
  expect(application.error).toBeNull();

  await signIn(page, account);
  await page.goto("/respostas");
  await page.getByRole("button", { name: "Por que essa vaga?" }).click();

  // CPF não entra no banco de respostas.
  await page.getByLabel("Resposta", { exact: true }).fill("Meu CPF é 529.982.247-25");
  await page.getByRole("button", { name: "Salvar resposta" }).click();
  await expect(page.getByText(/Parece haver um número de CPF aqui/)).toBeVisible();

  await page.getByLabel("Resposta", { exact: true }).fill("Quero a vaga de {cargo}.");
  await page.getByRole("button", { name: "Salvar resposta" }).click();
  const answers = page.getByRole("list", { name: "Suas respostas" });
  await expect(answers.getByText("Quero a vaga de {cargo}.")).toBeVisible();

  await answers.getByRole("button", { name: "Editar: Por que essa vaga?" }).click();
  await page.getByLabel("Resposta", { exact: true }).fill("Quero a vaga de {cargo} na {empresa}.");
  await page.getByRole("button", { name: "Salvar resposta" }).click();
  await expect(answers.getByText("Quero a vaga de {cargo} na {empresa}.")).toBeVisible();
  await print(page, "respostas-prontas");

  await page.goto(`/candidaturas/${application.data!.id}`);
  const card = page.locator("#respostas");
  await card.getByRole("button", { name: "Copiar resposta: Por que essa vaga?" }).click();
  await expect(page.getByText("Resposta copiada.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Quero a vaga de Estágio em Dados na Nuvem Pay.");
  await card.scrollIntoViewIfNeeded();
  await print(page, "candidatura-respostas");
});
