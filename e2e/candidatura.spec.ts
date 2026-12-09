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
