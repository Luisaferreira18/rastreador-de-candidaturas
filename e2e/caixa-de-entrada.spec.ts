import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import { adminClient, createAccount, print, signIn } from "./support/account";

/**
 * Caixa de entrada com uma conta comum: convite que não sabe qual candidatura
 * (pede para escolher), ignorar em lote e o aviso de script parado.
 */
test("caixa de entrada: escolher a candidatura, ignorar em lote e script parado", async ({ page }) => {
  const admin = adminClient();
  const account = await createAccount(admin);
  const userId = account.id;
  const now = Date.now();

  const apps = await admin.from("applications").insert([
    { user_id: userId, company: "Fcamara", role_title: "Engenheiro de dados", stage: "enviada" },
    { user_id: userId, company: "Fcamara", role_title: "Desenvolvedor Python", stage: "enviada" },
  ]);
  expect(apps.error).toBeNull();

  // O script rodou pela última vez há 3 horas e a última rodada deu erro.
  const settings = await admin.from("user_settings").upsert({
    user_id: userId,
    inbox_token_hash: createHash("sha256").update(`token-${userId}`).digest("hex"),
    inbox_token_created_at: new Date(now - 5 * 86_400_000).toISOString(),
    // Sem a aplicação automática: o teste confere as sugestões na tela.
    auto_apply: false,
  });
  expect(settings.error).toBeNull();
  const heartbeat = await admin
    .from("user_settings")
    // Colunas que só o script grava (pela função do banco): aqui o cliente administrativo simula a rodada.
    .update({ inbox_last_contact_at: new Date(now - 3 * 3_600_000).toISOString(), inbox_script_version: 3 } as never)
    .eq("user_id", userId);
  expect(heartbeat.error).toBeNull();

  const received = new Date(now - 3_600_000).toISOString();
  const items = await admin.from("inbox_items").insert([
    {
      user_id: userId,
      source: "email",
      external_id: "convite-fcamara",
      sender: "Grupo FCamara <convites@fcinterview.fcamara.com.br>",
      subject: "Convite para entrevista — Analista de dados (Grupo FCamara)",
      received_at: received,
      snippet: "Você foi convidada para uma entrevista técnica por vídeo.",
      kind: "entrevista_tecnica",
      suggested_stage: "entrevista_tecnica",
      confidence: "media",
      company: "Grupo FCamara",
      role_title: "Analista de dados",
      platform: "site_empresa",
      task_title: "Entrevista técnica",
    },
    ...[1, 2, 3].map((n) => ({
      user_id: userId,
      source: "email" as const,
      external_id: `catho-${n}`,
      sender: "Catho <sugestaovagas@catho.com.br>",
      subject: `Oportunidade de emprego ${n}`,
      received_at: received,
      snippet: "Processo seletivo na sua região.",
      kind: "outro" as const,
      confidence: "baixa" as const,
    })),
  ]);
  expect(items.error).toBeNull();

  await signIn(page, account);
  await page.goto("/caixa-de-entrada");

  // O script parou: a caixa de entrada avisa.
  await expect(page.getByText("O script do Gmail parou")).toBeVisible();

  // O convite não sabe entre as duas da FCamara: o campo começa vazio e o Aplicar fica desligado.
  const invite = page.locator("[data-slot=card]").filter({ hasText: "Convite para entrevista" });
  await expect(invite.getByText("Escolha a candidatura", { exact: true })).toBeVisible();
  await expect(invite.getByText(/Fcamara tem 2 candidaturas, mas nenhuma com o cargo/)).toBeVisible();
  await expect(invite.getByRole("button", { name: "Aplicar" })).toBeDisabled();
  await print(page, "caixa-escolher-candidatura");

  // Ignorar em lote as três da Catho.
  const catho = page.locator("[data-slot=card]").filter({ hasText: "Oportunidade de emprego 1" });
  await catho.getByRole("button", { name: "Ignorar" }).click();
  await print(page, "caixa-ignorar-em-lote");
  await page.getByRole("menuitem", { name: /Ignorar as 3 de sugestaovagas@catho\.com\.br/ }).click();
  await expect(page.getByText("3 sugestões ignoradas.")).toBeVisible();
  // Saem das sugestões e ficam em "Já resolvidas".
  await expect(page.locator("[data-slot=card]").filter({ hasText: "Oportunidade de emprego" })).toHaveCount(0);
  await expect(page.getByRole("listitem").filter({ hasText: "Oportunidade de emprego" })).toHaveCount(3);

  // Conexões mostra o motivo e o que fazer.
  await page.goto("/conexoes");
  await expect(page.getByText(/O script parou: a última rodada foi em/)).toBeVisible();
  await print(page, "conexoes-script-parado");
});
